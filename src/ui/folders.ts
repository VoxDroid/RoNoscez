import { fill, h } from '../core/dom.ts';
import { t } from '../core/i18n.ts';
import { type Folder, LONGEST_NAME, MOST_FOLDERS } from '../core/vault.ts';
import { button, select } from './controls.ts';
import { moreList } from './layout.ts';
import { openDialog, toast } from './overlays.ts';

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

/** Brings back a folder that was removed. What has been put somewhere else since then stays there. */
export const putBack =
  (folder: Folder, at: number): FolderChange =>
  (folders) =>
    folders.length >= MOST_FOLDERS || folders.some(({ name }) => name === folder.name)
      ? folders
      : folders.toSpliced(at, 0, { ...folder, ids: folder.ids.filter((id) => folders.every(({ ids }) => !ids.includes(id))) });

/** Puts something in one folder and takes it out of all others. No name means no folder. */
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

/** Something that can be in a folder: a community, an experience or a friend. */
export interface Member {
  id: number;
  name: string;
  /** What stands below the name. */
  about?: string;
}

/** The words for it, which are different for folders of communities, of experiences and labels of friends. */
export interface FolderWords {
  title: string;
  about: string;
  /** The heading above everything that can be put in one. */
  members: string;
  count: (count: number) => string;
  name: string;
  none: string;
  /** Whether it is about people, whose names streamer mode covers. */
  people?: boolean;
  of: (name: string) => string;
}

interface EditOptions {
  words: FolderWords;
  all: readonly Member[];
  picture: (id: number) => HTMLElement;
  now: () => Folder[];
  change: (change: FolderChange) => void;
  signal: AbortSignal;
}

/** Makes and removes folders, and says what goes where. */
export function editFolders({ words, all, picture, now, change, signal }: EditOptions): void {
  const body = h('div', { class: words.people ? 'rn-people' : 'rn-folders' });
  const input = h('input', {
    type: 'text',
    placeholder: words.name,
    'aria-label': words.name,
    maxlength: LONGEST_NAME,
    autocomplete: 'off',
    onKeydown: (event: KeyboardEvent) => event.key === 'Enter' && add(),
  });
  const add = () => {
    const before = now();
    change(addFolder(input.value.trim()));
    // One that is there already, or one too many, is not made. What was typed stays.
    if (now().length > before.length) input.value = '';
    else input.select();
    draw();
    input.focus();
  };
  const row = (member: Member) => {
    const folders = now();
    const mine = folders.find((folder) => folder.ids.includes(member.id))?.name ?? '';
    const choices = [{ value: '', label: words.none }, ...folders.map(({ name }) => ({ value: name, label: name }))];
    return h(
      'article',
      { class: 'rn-row' },
      picture(member.id),
      h('div', { class: 'rn-row-text' }, h('strong', {}, member.name), member.about && h('p', {}, member.about)),
      select(words.of(member.name), choices, mine, (name) => {
        change(moveTo(member.id, name));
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
          h('div', { class: 'rn-row-text' }, h('strong', {}, name), h('p', {}, words.count(ids.length))),
          button({
            label: t('removeFolder', name),
            icon: 'close',
            kind: 'quiet',
            size: 'small',
            iconOnly: true,
            onClick: () => {
              const folders = now();
              const at = folders.findIndex((folder) => folder.name === name);
              const removed = folders[at] as Folder;
              change(removeFolder(name));
              draw();
              input.focus();
              const undo = () => {
                change(putBack(removed, at));
                draw();
                input.focus();
              };
              toast(t('folderRemoved', name), 'check', undo, words.people ? 'person' : undefined);
            },
          }),
        ),
      ),
    );
  const draw = () => {
    drawFolders();
    fill(body, list, now().length > 0 && [h('h3', {}, words.members), moreList(all, row, 50, 'rn-rows')]);
  };
  draw();
  openDialog(
    words.title,
    [
      h('p', { class: 'rn-note' }, words.about),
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
