import { fill, h } from '../../core/dom.ts';
import { ago, full, moment, short } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import type { Folder, Vault } from '../../core/vault.ts';
import { button } from '../../ui/controls.ts';
import { editFolders, type FolderWords, moveTo } from '../../ui/folders.ts';
import { icon } from '../../ui/icons.ts';
import { moreList, panel } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { rated, rating } from '../experiences/facts.ts';

/** For how long an update counts as news. */
const NEWS = 3 * 24 * 60 * 60_000;

const words = (): FolderWords => ({
  title: t('folders'),
  about: t('pinFoldersAbout'),
  members: t('pinnedExperiences'),
  count: (count) => plural('experienceCount', count),
  name: t('folderName'),
  none: t('noFolder'),
  of: (name) => t('folderOf', name),
});

type Pin = { universeId: number; placeId: number; name: string };

/**
 * For the message after pinning: while a folder is open above the row, what was just pinned is not in it and so not
 * to be seen. This offers to put it there.
 */
export async function offerFolder(vault: Vault, universeId: number) {
  const [{ shelf }, folders, list, settings] = await Promise.all([
    vault.view.get(),
    vault.shelves.get(),
    vault.pins.get(),
    vault.settings.get(),
  ]);
  const ids = folders.find(({ name }) => name === shelf)?.ids;
  // As the row has it: a folder without anything pinned in it is not open.
  const open = settings['pins']?.['folders'] !== false && list.some((pin) => ids?.includes(pin.universeId));
  if (!open || ids?.includes(universeId)) return null;
  return { label: t('putInFolder', shelf), onClick: () => void vault.shelves.update(moveTo(universeId, shelf)) };
}

/** A row of pinned experiences at the top of Home and Charts. */
export const pins: Run<'pins'> = async ({ api, vault, options, page, signal, place, first }) => {
  const { root, body, actions } = panel(t('pinnedExperiences'), 'pins');

  const tile = (pin: Pin) => {
    const numbers = h('span', { class: 'rn-tile-numbers' });
    void Promise.all([api.experiences.get(pin.universeId), api.experiences.votes(pin.universeId)])
      .then(([details, votes]) => {
        // Before 0.4.0, a card without a name could be pinned. The list is drawn again once it has one.
        if (!pin.name && details?.name) {
          const named = (saved: Pin[]) =>
            saved.map((other) => (other.universeId === pin.universeId ? { ...other, name: details.name } : other));
          void vault.pins.update(named).catch(() => undefined);
        }
        const share = rating(votes);
        fill(
          numbers,
          share !== null && h('span', { title: t('rating') }, icon('like', 14), rated(share)),
          details && h('span', { title: t('playing') }, icon('users', 14), short(details.playing)),
          details &&
            Date.now() - details.updated < NEWS &&
            h('span', { class: 'rn-news', title: moment(details.updated) }, t('updatedAgo', ago(details.updated))),
        );
      })
      // The tile still works as a link without its numbers.
      .catch(() => undefined);
    return h(
      'a',
      { class: 'rn-tile', href: `/games/${pin.placeId}/experience`, title: pin.name },
      picture(api.thumbnails.get('GameIcon', pin.universeId)),
      h('span', { class: 'rn-tile-name' }, pin.name),
      numbers,
    );
  };

  let [list, folders, { shelf: open }]: [readonly Pin[], Folder[], { shelf: string }] = await Promise.all([
    vault.pins.get(),
    options.folders ? vault.shelves.get() : [],
    vault.view.get(),
  ]);
  const chips = h('div', { class: 'rn-chips', role: 'group', 'aria-label': t('folders') });
  const rows = h('div');
  const chip = (name: string, label: string, count: number, on: boolean) =>
    h(
      'button',
      {
        type: 'button',
        class: 'rn-chip',
        'aria-pressed': String(on),
        'data-name': name,
        onClick: () => {
          open = name;
          void vault.view.update((view) => ({ ...view, shelf: name }));
          draw();
        },
      },
      h('span', { title: label }, label),
      h('small', {}, full(count)),
    );
  const draw = () => {
    root.hidden = list.length === 0;
    // A folder without anything in it is only in the window that makes them.
    const filled = folders
      .map(({ name, ids }) => ({ name, inside: list.filter(({ universeId }) => ids.includes(universeId)) }))
      .filter(({ inside }) => inside.length > 0);
    const shown = filled.find(({ name }) => name === open);
    // What was chosen stays chosen: the storage may still be telling about a moment when it was empty.
    const current = shown ? open : '';
    chips.hidden = filled.length === 0;
    const focused = chips.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset['name'] : undefined;
    fill(
      chips,
      chip('', t('allPins'), list.length, current === ''),
      filled.map(({ name, inside }) => chip(name, name, inside.length, name === current)),
    );
    // The chip that somebody is on is a new one now.
    if (focused !== undefined)
      [...chips.children].find((other): other is HTMLElement => (other as HTMLElement).dataset['name'] === focused)?.focus();
    fill(rows, moreList(shown?.inside ?? list, tile, 24, 'rn-tiles'));
  };
  fill(body, chips, rows);
  draw();
  vault.pins.onChange((next) => {
    list = next;
    draw();
  }, signal);
  if (options.folders) {
    /** How many changes of our own are on their way into the storage. */
    let saving = 0;
    const take = (next: Folder[]) => {
      // Until the last one is there, it tells about moments that are over.
      if (saving > 0) return;
      folders = next;
      draw();
    };
    vault.shelves.onChange(take, signal);
    actions.append(
      button({
        label: t('folders'),
        icon: 'folder',
        kind: 'quiet',
        size: 'small',
        onClick: () =>
          editFolders({
            words: words(),
            all: list.map(({ universeId, name }) => ({ id: universeId, name })),
            picture: (id) => picture(api.thumbnails.get('GameIcon', id)),
            now: () => folders,
            change: (change) => {
              folders = change(folders);
              draw();
              saving++;
              void vault.shelves.update(change).then(async () => {
                saving--;
                // Another tab may have changed something in the meantime.
                take(await vault.shelves.get());
              });
            },
            watch: (changed, open) => vault.shelves.onChange(changed, open),
            signal,
          }),
      }),
    );
  }
  if (page.kind !== 'home') {
    place(root, 'before', await first('.games-list-container'));
    return;
  }
  const home = await first('#HomeContainer');
  // Below the title of the page, if it has one.
  const title = '#HomeContainer > .section:has(h1)';
  // Asked for by its name, so that a new one is found when Roblox draws the page again.
  if (document.querySelector(title)) place(root, 'after', await first(title));
  else place(root, 'prepend', home);
};
