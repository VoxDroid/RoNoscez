import type { Api } from '../../api/index.ts';
import type { Membership } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { plural, t } from '../../core/i18n.ts';
import { type Folder, LONGEST_NAME, MOST_FOLDERS } from '../../core/vault.ts';
import { button, select } from '../../ui/controls.ts';
import { moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';

export type FolderChange = (folders: Folder[]) => Folder[];

/** Adds an empty folder. A name that is taken or empty changes nothing. */
export const addFolder =
  (name: string): FolderChange =>
  (folders) =>
    !name || folders.length >= MOST_FOLDERS || folders.some((folder) => folder.name === name)
      ? folders
      : [...folders, { name, ids: [], closed: false }];

export const removeFolder =
  (name: string): FolderChange =>
  (folders) =>
    folders.filter((folder) => folder.name !== name);

/** Puts a community in one folder and takes it out of all others. No name means no folder. */
export const moveTo =
  (id: number, name: string): FolderChange =>
  (folders) =>
    folders.map((folder) => {
      const others = folder.ids.filter((other) => other !== id);
      return { ...folder, ids: folder.name === name ? [...others, id] : others };
    });

export const turn =
  (name: string): FolderChange =>
  (folders) =>
    folders.map((folder) => (folder.name === name ? { ...folder, closed: !folder.closed } : folder));

interface EditOptions {
  api: Pick<Api, 'thumbnails'>;
  all: readonly Membership[];
  now: () => Folder[];
  change: (change: FolderChange) => void;
  signal: AbortSignal;
}

/** Makes and removes folders, and says which community goes where. */
export function editFolders({ api, all, now, change, signal }: EditOptions): void {
  const body = h('div');
  const input = h('input', {
    type: 'text',
    placeholder: t('folderName'),
    'aria-label': t('folderName'),
    maxlength: LONGEST_NAME,
    autocomplete: 'off',
    onKeydown: (event: KeyboardEvent) => event.key === 'Enter' && add(),
  });
  const add = () => {
    change(addFolder(input.value.trim()));
    input.value = '';
    draw();
    input.focus();
  };
  const row = (community: Membership) => {
    const folders = now();
    const mine = folders.find((folder) => folder.ids.includes(community.id))?.name ?? '';
    const choices = [{ value: '', label: t('noFolder') }, ...folders.map(({ name }) => ({ value: name, label: name }))];
    return h(
      'article',
      { class: 'rn-row' },
      picture(api.thumbnails.get('GroupIcon', community.id)),
      h('div', { class: 'rn-row-text' }, h('strong', {}, community.name), h('p', {}, community.role)),
      select(t('folderOf', community.name), choices, mine, (name) => {
        change(moveTo(community.id, name));
        drawFolders();
      }),
    );
  };
  const list = h('ul', { class: 'rn-rows' });
  const drawFolders = () =>
    fill(
      list,
      now().map(({ name, ids }) =>
        h(
          'li',
          { class: 'rn-row' },
          h('div', { class: 'rn-row-text' }, h('strong', {}, name), h('p', {}, plural('communityCount', ids.length))),
          button({
            label: t('removeFolder', name),
            icon: 'close',
            kind: 'quiet',
            size: 'small',
            iconOnly: true,
            onClick: () => {
              change(removeFolder(name));
              draw();
              input.focus();
            },
          }),
        ),
      ),
    );
  const draw = () => {
    drawFolders();
    fill(body, list, now().length > 0 && [h('h3', {}, t('communitiesLabel')), moreList(all, row, 50, 'rn-rows')]);
  };
  draw();
  openDialog(
    t('folders'),
    [
      h('p', { class: 'rn-note' }, t('foldersAbout')),
      h(
        'div',
        { class: 'rn-toolbar' },
        h('label', { class: 'rn-search' }, input),
        button({ label: t('addFolder'), size: 'small', onClick: add }),
      ),
      body,
    ],
    signal,
  );
}
