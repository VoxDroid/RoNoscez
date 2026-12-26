import type { Api } from '../../api/index.ts';
import { currentUser, type Person } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import type { Circle, Folder, Vault } from '../../core/vault.ts';
import { button } from '../../ui/controls.ts';
import { editFolders, type FolderWords, moveTo } from '../../ui/folders.ts';
import { icon } from '../../ui/icons.ts';
import { openMenu } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** The row of friends on Home. Roblox names it differently while there is room left in it. */
const ROW = ':is(.friends-carousel-list-container, .friends-carousel-list-container-not-full)';

/** How many colors the style sheet has for labels. After the last one it starts over. */
const COLORS = 6;

const NOBODY: Circle = { favorites: [], labels: [] };

/** The favorites and labels of one account. Another one that uses this browser has its own. */
export const circleOf = (vault: Vault, me: number) => ({
  get: async () => (await vault.circles.get())[me] ?? NOBODY,
  update: async (change: (circle: Circle) => Partial<Circle>) => {
    const all = await vault.circles.update((all) => {
      const now = all[me] ?? NOBODY;
      return { ...all, [me]: { ...now, ...change(now) } };
    });
    return all[me] as Circle;
  },
  onChange: (changed: (circle: Circle) => void, signal: AbortSignal) =>
    vault.circles.onChange((all) => changed(all[me] ?? NOBODY), signal),
});
export type MyCircle = ReturnType<typeof circleOf>;

const words = (): FolderWords => ({
  title: t('labels'),
  about: t('labelsAbout'),
  members: t('friendsLabel'),
  count: (count) => plural('friendCount', count),
  name: t('labelName'),
  none: t('noLabel'),
  people: true,
  of: (name) => t('labelOf', name),
});

/** Makes labels for friends and says who has which. */
export function editLabels(api: Api, mine: MyCircle, friends: readonly Person[], signal: AbortSignal): void {
  void mine.get().then(({ labels }) => {
    let now = labels;
    /** Changes made here that are not saved yet. */
    let saving = 0;
    editFolders({
      words: words(),
      all: friends.map(({ id, name, displayName }) => ({ id, name: displayName, about: `@${name}` })),
      picture: (id) => picture(api.thumbnails.get('AvatarHeadShot', id), 'round'),
      now: () => now,
      change: (change) => {
        now = change(now);
        saving++;
        void mine.update((circle) => ({ labels: change(circle.labels) })).finally(() => saving--);
      },
      watch: (changed, open) =>
        mine.onChange((circle) => {
          if (saving > 0) return;
          now = circle.labels;
          changed();
        }, open),
      signal,
    });
  });
}

/** The label of a friend, or nothing. */
export function labelOf(labels: readonly Folder[], id: number): HTMLElement | null {
  const index = labels.findIndex((label) => label.ids.includes(id));
  const label = labels[index];
  // A long one is cut off.
  return label ? h('span', { class: 'rn-label', 'data-color': String(index % COLORS), title: label.name }, label.name) : null;
}

/** The label of a friend on their profile. A press on it gives them another one. */
function labelButton(mine: MyCircle, id: number, labels: readonly Folder[], signal: AbortSignal): HTMLElement {
  const current = labels.find((label) => label.ids.includes(id))?.name ?? '';
  const control = button({
    label: t('labels'),
    icon: 'folder',
    size: 'small',
    onClick: () =>
      openMenu(
        control,
        [...labels.map(({ name }) => name), ''].map((name) => ({
          label: name || t('noLabel'),
          ...(name && { about: 'person' as const }),
          ...(name === current && { icon: 'check' as const }),
          onSelect: () => void mine.update((circle) => ({ labels: moveTo(id, name)(circle.labels) })),
        })),
        signal,
      ),
  });
  control.setAttribute('aria-haspopup', 'menu');
  control.setAttribute('aria-expanded', 'false');
  if (current) {
    // Only the label is shown, so what the button is has to be said.
    control.setAttribute('aria-label', `${t('labels')}: ${current}`);
    control.classList.add('rn-label-button');
    fill(control, labelOf(labels, id));
  }
  return control;
}

const flipFavorite = (mine: MyCircle, id: number) =>
  mine.update(({ favorites }) => ({
    favorites: favorites.includes(id) ? favorites.filter((other) => other !== id) : [id, ...favorites],
  }));

/** The star of a friend. It draws itself anew when it is pressed, here or in another tab. */
export function star(mine: MyCircle, id: number, name: string, signal: AbortSignal, iconOnly: boolean): HTMLElement {
  const slot = h('span', { class: 'rn-slot' });
  const draw = ({ favorites }: Circle) => {
    const on = favorites.includes(id);
    const focused = slot.contains(document.activeElement);
    const control = button({
      label: iconOnly ? t('favoriteOf', name) : t('favorite'),
      icon: on ? 'starred' : 'star',
      // With its word it is a button like the ones beside it.
      kind: iconOnly ? 'quiet' : 'standard',
      size: 'small',
      iconOnly,
      onClick: () => void flipFavorite(mine, id),
    });
    // Pointing at a star is not pointing at a name, which streamer mode covers. Screen readers still get the name.
    if (iconOnly) control.title = t('favorite');
    control.classList.add('rn-star');
    control.setAttribute('aria-pressed', String(on));
    fill(slot, control);
    if (focused) control.focus();
  };
  void mine.get().then(draw);
  mine.onChange(draw, signal);
  return slot;
}

/** Your favorite friends come first on Home, and labels say who is who. */
export const favoriteFriends: Run<'favoriteFriends'> = async ({ api, vault, page, signal, each, follow, place, first }) => {
  await first('body');
  const me = currentUser();
  if (!me) return;
  const mine = circleOf(vault, me);
  let { favorites, labels } = await mine.get();
  if (signal.aborted) return;
  const drawings = new Set<() => void>();
  mine.onChange((next) => {
    ({ favorites, labels } = next);
    for (const draw of drawings) draw();
  }, signal);

  if (page.kind === 'profile') {
    const { id } = page;
    if (id === me) return;
    const header = await first('.user-profile-header');
    if (!(await api.users.isFriend(me, id, signal).catch(() => false))) return;
    const slot = h('span', { class: 'rn-slot' });
    const draw = () => {
      const focused = slot.contains(document.activeElement);
      // With no label made yet, there is nothing to choose.
      fill(slot, labels.length > 0 && labelButton(mine, id as number, labels, signal));
      if (focused) slot.querySelector('button')?.focus();
    };
    drawings.add(draw);
    draw();
    // It is pressed like the star, so it stands with the buttons and not with the facts.
    shelf(place, header, at('favorite', slot), at('favorite', star(mine, id, '', signal, false)));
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
  /** Roblox's tiles by who they are about, and ours for favorites who are not among them. */
  const tiles = new Map<HTMLElement, number>();
  const ours = new Map<number, { tile: HTMLElement; remove: () => void }>();
  /** The favorites who are friends. Somebody who is no friend any more is not shown. */
  const people = new Map<number, Person>();
  /** Before everybody else, in the order in which they were chosen. */
  const orderOf = (id: number) => String(favorites.indexOf(id) - favorites.length);
  let waiting = false;
  const soon = () => {
    if (waiting) return;
    waiting = true;
    queueMicrotask(() => {
      waiting = false;
      if (!signal.aborted) arrange();
    });
  };
  const arrange = () => {
    // Roblox may have drawn the whole row anew.
    const list = document.querySelector(ROW);
    if (!list) return;
    // Only of this row, should there be another one.
    const here = [...tiles].filter(([tile]) => list.contains(tile));
    const shown = new Set(here.map(([, id]) => id));
    // There can be more favorites than room. Those that were chosen last are the ones that are shown.
    const room = [...shown].filter((id) => !favorites.includes(id)).length;
    const missing = favorites.filter((id) => people.has(id) && !shown.has(id)).slice(0, room);
    for (const [id, { tile, remove }] of ours) {
      if (missing.includes(id) && list.contains(tile)) continue;
      remove();
      ours.delete(id);
    }
    for (const id of missing) {
      if (ours.has(id)) continue;
      const tile = ourTile(api, people.get(id) as Person);
      tile.style.order = orderOf(id);
      ours.set(id, { tile, remove: place(tile, 'append', list) });
    }
    // The way to new friends stays in front of the favorites.
    const add = list.querySelector('.add-friends-icon-container');
    const way = add && ([...list.children] as HTMLElement[]).find((child) => child.contains(add));
    if (way) way.style.order = favorites.length > 0 ? '-2000' : '';
    const others: HTMLElement[] = [];
    for (const [tile, id] of here) {
      const favorite = favorites.includes(id);
      tile.style.order = favorite ? orderOf(id) : '';
      // It may have made room for another one before.
      if (favorite) tile.classList.remove('rn-row-off');
      else others.push(tile);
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
  // In a window that gets narrower, Roblox takes tiles out of the row.
  const row = new MutationObserver(soon);
  signal.addEventListener('abort', () => row.disconnect());
  each(ROW, (list) => row.observe(list, { childList: true }));
  each(`${ROW} .friends-carousel-tile:not(.rn)`, (card) => {
    // Roblox puts most of them in one more element, and that is what stands in the row.
    const tile = [...(card.closest(ROW) as Element).children].find((child) => child.contains(card)) as HTMLElement;
    follow(card, (id, here) => {
      tiles.set(tile, id);
      here.addEventListener('abort', () => tiles.delete(tile));
      soon();
    });
  });
  signal.addEventListener('abort', () => {
    for (const first of document.querySelectorAll<HTMLElement>(`:is(${ROW}) > [style*="-2000"]`)) first.style.order = '';
    for (const tile of tiles.keys()) {
      tile.style.order = '';
      tile.classList.remove('rn-row-off');
    }
  });
  await learn();
};

/** Built like the ones of Roblox, so that everything that is said about a friend there is said here too. */
const ourTile = (api: Api, { id, displayName }: Person) => {
  const href = `/users/${id}/profile`;
  return h(
    'div',
    { class: 'rn friends-carousel-tile rn-friend-tile' },
    h('a', { href, tabindex: -1, 'aria-hidden': 'true' }, picture(api.thumbnails.get('AvatarHeadShot', id), 'round')),
    h('a', { href, 'data-testid': 'friends-carousel-tile-labels' }, h('span', {}, displayName)),
  );
};
