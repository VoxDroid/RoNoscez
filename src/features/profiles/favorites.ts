import type { Api } from '../../api/index.ts';
import { currentUser, type Person } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import type { Folder, Vault } from '../../core/vault.ts';
import { button } from '../../ui/controls.ts';
import { editFolders, type FolderWords } from '../../ui/folders.ts';
import { icon } from '../../ui/icons.ts';
import { picture } from '../../ui/picture.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** How many colors the style sheet has for labels. After the last one it starts over. */
const COLORS = 6;

const words = (): FolderWords => ({
  title: t('labels'),
  about: t('labelsAbout'),
  members: t('friendsLabel'),
  count: (count) => plural('friendCount', count),
  name: t('labelName'),
  none: t('noLabel'),
  of: (name) => t('labelOf', name),
});

/** Makes labels for friends and says who has which. */
export function editLabels(api: Api, vault: Vault, friends: readonly Person[], signal: AbortSignal): void {
  void vault.labels.get().then((labels) => {
    let now = labels;
    editFolders({
      words: words(),
      all: friends.map(({ id, name, displayName }) => ({ id, name: displayName, about: `@${name}` })),
      picture: (id) => picture(api.thumbnails.get('AvatarHeadShot', id), 'round'),
      now: () => now,
      change: (change) => {
        now = change(now);
        void vault.labels.update(change);
      },
      signal,
    });
  });
}

/** The label of a friend, or nothing. */
export function labelOf(labels: readonly Folder[], id: number): HTMLElement | null {
  const index = labels.findIndex((label) => label.ids.includes(id));
  const label = labels[index];
  return label ? h('span', { class: 'rn-label', 'data-color': String(index % COLORS) }, label.name) : null;
}

export function flipFavorite(vault: Vault, id: number): Promise<number[]> {
  return vault.favorites.update((saved) => (saved.includes(id) ? saved.filter((other) => other !== id) : [id, ...saved]));
}

/** The star of a friend. It draws itself anew when it is pressed, here or in another tab. */
export function star(vault: Vault, id: number, name: string, signal: AbortSignal, iconOnly: boolean): HTMLElement {
  const slot = h('span', { class: 'rn-slot' });
  const draw = (favorites: readonly number[]) => {
    const on = favorites.includes(id);
    const focused = slot.contains(document.activeElement);
    const control = button({
      label: iconOnly ? t('favoriteOf', name) : t('favorite'),
      icon: on ? 'starred' : 'star',
      kind: 'quiet',
      size: 'small',
      iconOnly,
      onClick: () => void flipFavorite(vault, id),
    });
    control.classList.add('rn-star');
    control.setAttribute('aria-pressed', String(on));
    fill(slot, control);
    if (focused) control.focus();
  };
  void vault.favorites.get().then(draw);
  vault.favorites.onChange(draw, signal);
  return slot;
}

/** Your favorite friends come first on Home, and labels say who is who. */
export const favoriteFriends: Run<'favoriteFriends'> = async ({ api, vault, page, signal, each, follow, place, first }) => {
  await first('body');
  const me = currentUser();
  if (!me) return;
  let [favorites, labels] = await Promise.all([vault.favorites.get(), vault.labels.get()]);
  if (signal.aborted) return;
  const drawings = new Set<() => void>();
  const drawAll = () => {
    for (const draw of drawings) draw();
  };
  vault.favorites.onChange((next) => {
    favorites = next;
    drawAll();
  }, signal);
  vault.labels.onChange((next) => {
    labels = next;
    drawAll();
  }, signal);

  if (page.kind === 'profile') {
    const { id } = page;
    if (id === me) return;
    const header = await first('.user-profile-header');
    if (!(await api.users.isFriend(me, id, signal).catch(() => false))) return;
    const slot = h('span', { class: 'rn-slot' });
    const draw = () => fill(slot, labelOf(labels, id));
    drawings.add(draw);
    draw();
    shelf(place, header, at('label', slot), at('favorite', star(vault, id, '', signal, false)));
    return;
  }

  /** A mark on the card of a friend, for as long as the card is about that friend. */
  const mark = (card: Element, room: () => Element | null | undefined) =>
    follow(card, (id, here) => {
      const target = room();
      if (!target) return;
      const slot = h('span', { class: 'rn rn-friend-marks' });
      const remove = place(slot, 'append', target);
      const draw = () => fill(slot, favorites.includes(id) && icon('starred', 14), labelOf(labels, id));
      drawings.add(draw);
      here.addEventListener('abort', () => {
        drawings.delete(draw);
        remove();
      });
      draw();
    });
  each('li.avatar-card', (card) => mark(card, () => card.querySelector('.avatar-card-caption')));
  if (page.kind !== 'home') return;

  each('.friends-carousel-tile [data-testid="friends-carousel-tile-labels"]', (names) =>
    mark(names.closest('.friends-carousel-tile') as Element, () => names),
  );
  const list = await first('.friends-carousel-list-container');
  /** Roblox's tiles by who they are about, and ours for favorites who are not among them. */
  const tiles = new Map<HTMLElement, number>();
  const ours = new Map<number, () => void>();
  /** The favorites who are friends. Somebody who is no friend any more is not shown. */
  const people = new Map<number, Person>();
  const arrange = () => {
    const shown = new Set([...tiles].filter(([tile]) => tile.isConnected).map(([, id]) => id));
    const missing = favorites.filter((id) => people.has(id) && !shown.has(id));
    for (const [id, remove] of ours) {
      if (missing.includes(id)) continue;
      remove();
      ours.delete(id);
    }
    for (const id of missing) {
      const person = people.get(id) as Person;
      if (!ours.has(id)) ours.set(id, place(ourTile(api, person), 'append', list));
    }
    const others: HTMLElement[] = [];
    for (const [tile, id] of tiles) {
      const favorite = favorites.includes(id);
      tile.style.order = favorite ? '-1' : '';
      // It may have made room for another one before.
      if (favorite) tile.classList.remove('rn-row-off');
      else if (tile.isConnected) others.push(tile);
    }
    // Ours take the room of as many others, from the end.
    for (const [index, tile] of others.entries()) tile.classList.toggle('rn-row-off', index >= others.length - ours.size);
  };
  /** Looks up the favorites that nothing is known about yet. */
  const learn = async () => {
    const strangers = favorites.filter((id) => !people.has(id));
    if (strangers.length === 0) return;
    const friends = new Set(await api.users.friends(me, signal).catch(() => []));
    const found = await api.users
      .people(
        strangers.filter((id) => friends.has(id)),
        signal,
      )
      .catch(() => []);
    for (const person of found) people.set(person.id, person);
    if (!signal.aborted) arrange();
  };
  drawings.add(() => {
    arrange();
    void learn();
  });
  each('.friends-carousel-list-container .friends-carousel-tile', (card) => {
    // Roblox puts most of them in one more element, and that is what stands in the row.
    const tile = [...list.children].find((child) => child.contains(card)) as HTMLElement | undefined;
    if (!tile) return;
    follow(card, (id, here) => {
      tiles.set(tile, id);
      here.addEventListener('abort', () => tiles.delete(tile));
      queueMicrotask(arrange);
    });
  });
  signal.addEventListener('abort', () => {
    for (const tile of tiles.keys()) {
      tile.style.order = '';
      tile.classList.remove('rn-row-off');
    }
  });
  await learn();
};

const ourTile = (api: Api, { id, displayName }: Person) =>
  h(
    'a',
    { class: 'rn rn-friend-tile', href: `/users/${id}/profile`, style: 'order: -1' },
    picture(api.thumbnails.get('AvatarHeadShot', id), 'round'),
    h('span', {}, icon('starred', 14), displayName),
  );
