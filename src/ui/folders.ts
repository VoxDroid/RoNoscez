import { fill, h } from '../core/dom.ts';
import { t } from '../core/i18n.ts';
import { type Folder, LONGEST_NAME, MOST_FOLDERS } from '../core/vault.ts';
import { button, onceButton, select } from './controls.ts';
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

/** Brings a removed folder back to its place. Who went into another folder since then stays there. */
export const restoreFolder =
  ({ name, ids, closed }: Folder, at: number): FolderChange =>
  (folders) => {
    const others = folders.filter((folder) => folder.name !== name);
    if (others.length >= MOST_FOLDERS) return folders;
    // One of the same name may have been made again in the meantime. It keeps what it has.
    const again = folders.find((folder) => folder.name === name)?.ids ?? [];
    const back = ids.filter((id) => !folders.some((folder) => folder.ids.includes(id)));
    return others.toSpliced(at, 0, { name, ids: [...again, ...back], closed });
  };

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
  /** Says when the folders were changed from outside of this window, such as in another tab, until the signal ends. */
  watch: (changed: () => void, signal: AbortSignal) => void;
  signal: AbortSignal;
}

/** Makes and removes folders, and says what goes where. */
export function editFolders({ words, all, picture, now, change, watch, signal }: EditOptions): void {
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
  const choices = () => [{ value: '', label: words.none }, ...now().map(({ name }) => ({ value: name, label: name }))];
  const mine = (id: number) => now().find((folder) => folder.ids.includes(id))?.name ?? '';
  const row = (member: Member) =>
    h(
      'article',
      { class: 'rn-row', 'data-id': member.id },
      picture(member.id),
      h(
        'div',
        { class: 'rn-row-text' },
        h('strong', { title: member.name }, member.name),
        member.about && h('p', {}, member.about),
      ),
      select(words.of(member.name), choices(), mine(member.id), (name) => {
        change(moveTo(member.id, name));
        drawFolders();
      }),
    );
  const remove = (name: string) => {
    const at = now().findIndex((folder) => folder.name === name);
    const removed = now()[at] as Folder;
    change(removeFolder(name));
    draw();
    input.focus();
    // One press loses who was in it, so there is a way back.
    toast(
      t('removed', name),
      'check',
      () => {
        change(restoreFolder(removed, at));
        draw();
        input.focus();
      },
      words.people ? 'person' : undefined,
    );
  };
  const list = h('ul', { class: 'rn-rows' });
  /** The folders as they are on the screen. */
  let drawn = '';
  const drawFolders = () => {
    drawn = JSON.stringify(now());
    fill(
      list,
      now().map(({ name, ids }) =>
        h(
          'li',
          { class: 'rn-row' },
          h('div', { class: 'rn-row-text' }, h('strong', { title: name }, name), h('p', {}, words.count(ids.length))),
          onceButton({
            label: t('removeFolder', name),
            icon: 'close',
            kind: 'quiet',
            size: 'small',
            iconOnly: true,
            onClick: () => remove(name),
          }),
        ),
      ),
    );
    // The hint of a cross would say the name that streamer mode covers beside it. Screen readers still get it.
    if (words.people) for (const cross of list.querySelectorAll('button')) cross.removeAttribute('title');
  };
  const draw = () => {
    drawFolders();
    fill(body, list, now().length > 0 && [h('h3', {}, words.members), moreList(all, row, 50, 'rn-rows')]);
  };
  /** Brings the window up to date without emptying the box that somebody types in, or taking the focus. */
  const follow = () => {
    if (JSON.stringify(now()) === drawn) return;
    const held = document.activeElement as HTMLElement;
    const label = held.getAttribute('aria-label');
    const members = body.querySelectorAll<HTMLElement>('article');
    // With the first folder, and without the last one, everything below them comes or goes.
    if (members.length === 0 || now().length === 0) draw();
    else {
      drawFolders();
      // The lists themselves stay, and only get the folders that there are now.
      for (const member of members) {
        const chosen = member.querySelector('select') as HTMLSelectElement;
        fill(
          chosen,
          choices().map(({ value, label }) => h('option', { value }, label)),
        );
        chosen.value = mine(Number(member.dataset['id']));
      }
    }
    if (!held.isConnected)
      ([...list.querySelectorAll('button')].find((other) => other.getAttribute('aria-label') === label) ?? input).focus();
  };
  draw();
  const dialog = openDialog(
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
  const open = new AbortController();
  dialog.addEventListener('close', () => open.abort());
  watch(follow, AbortSignal.any([signal, open.signal]));
}
