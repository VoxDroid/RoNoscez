import { describe, expect, it, vi } from 'vitest';
import type { Folder } from '../../../src/core/vault.ts';
import { addFolder, editFolders, moveTo, putBack, removeFolder, turn } from '../../../src/ui/folders.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../support/feature.ts';

const folder = (name: string, ids: number[] = [], closed = false): Folder => ({ name, ids, closed });

describe('changes to folders', () => {
  it('adds a folder once, and not without a name', () => {
    expect(addFolder('A')([])).toEqual([folder('A')]);
    const one = [folder('A')];
    expect(addFolder('A')(one)).toBe(one);
    expect(addFolder('')(one)).toBe(one);
  });

  it('has room for fifty', () => {
    const many = Array.from({ length: 50 }, (_, index) => folder(String(index)));
    expect(addFolder('one more')(many)).toBe(many);
  });

  it('keeps a community in one folder at most', () => {
    const two = [folder('A', [1, 2]), folder('B')];
    expect(moveTo(1, 'B')(two)).toEqual([folder('A', [2]), folder('B', [1])]);
    expect(moveTo(1, 'A')(two)).toEqual([folder('A', [2, 1]), folder('B')]);
    expect(moveTo(1, '')(two)).toEqual([folder('A', [2]), folder('B')]);
  });

  it('brings a removed folder back to its place, without what was put elsewhere since', () => {
    const left = [folder('A'), folder('C', [2])];
    expect(putBack(folder('B', [1, 2], true), 1)(left)).toEqual([folder('A'), folder('B', [1], true), folder('C', [2])]);
  });

  it('brings none back over one of the same name, or beyond the room there is', () => {
    const named = [folder('A', [3])];
    expect(putBack(folder('A', [1]), 0)(named)).toBe(named);
    const many = Array.from({ length: 50 }, (_, index) => folder(String(index)));
    expect(putBack(folder('one more'), 0)(many)).toBe(many);
  });

  it('removes and closes only the one that is meant', () => {
    const two = [folder('A'), folder('B')];
    expect(removeFolder('A')(two)).toEqual([folder('B')]);
    expect(turn('B')(two)).toEqual([folder('A'), folder('B', [], true)]);
  });
});

const group = (id: number, memberCount: number) => ({
  group: { id, name: `C${id}`, memberCount },
  role: { name: 'Fan', rank: 1 },
});
const link = (id: number) =>
  `<a class="groups-list-item" id="c${id}" href="/communities/${id}/x"><div class="group-list-item-info"><span>C${id}</span></div></a>`;
const HTML = `<div class="groups-list-search"></div>
  <div class="groups-list-items-container"><div class="mine">${link(1)}</div><div class="list">${[2, 3, 4].map(link).join('')}</div></div>`;

async function open(options = {}) {
  signIn(7);
  page(HTML);
  const running = await run(
    'communityList',
    'https://www.roblox.com/communities',
    { 'groups /v1/users/7/groups/roles': { data: [group(1, 5), group(2, 10), group(3, 500), group(4, 90)] } },
    options,
  );
  await vi.waitFor(() => byName('Sort'));
  await vi.waitFor(() => expect($$('.rn-role')).toHaveLength(4));
  return running;
}
/** What is in a list from top to bottom, with a line for each folder. */
const seen = (list = '.list') =>
  ([...$(list).children] as HTMLElement[])
    .filter((child) => !child.classList.contains('rn-row-off'))
    .sort((a, b) => Number(a.style.order) - Number(b.style.order))
    .map((child) => (child.matches('.rn-folder') ? `[${textOf(child)}]` : child.id));

describe('adding a folder in the window', () => {
  it('empties the box once a folder was made, and keeps what was typed when none was', async () => {
    await open();
    byName('Folders').click();
    const input = byName<HTMLInputElement>('Name of a new folder');
    const add = (value: string) => {
      input.value = value;
      byName('Add').click();
      return input.value;
    };
    expect(add('Games')).toBe('');
    // There is one of that name already. What was typed is selected, so that it can be typed over.
    const select = vi.spyOn(input, 'select');
    expect(add('Games')).toBe('Games');
    expect(select).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(input);
    expect($$('dialog li.rn-row')).toHaveLength(1);
    // Communities are not people, so streamer mode leaves their names.
    expect($$('dialog .rn-people')).toEqual([]);
  });
});

describe('folders in the list of your communities', () => {
  it('puts communities in a folder, which opens and closes', async () => {
    const { vault, errors } = await open();
    expect(seen()).toEqual(['c2', 'c3', 'c4']);
    byName('Folders').click();
    expect($$('dialog select')).toHaveLength(0);
    byName<HTMLInputElement>('Name of a new folder').value = ' Games ';
    byName('Add').click();
    choose('Folder of C3', 'Games');
    choose('Folder of C1', 'Games');
    expect(textOf($('dialog .rn-row'))).toBe('Games2 communities');
    expect(seen()).toEqual(['[Games1]', 'c3', 'c2', 'c4']);
    expect(seen('.mine')).toEqual(['[Games1]', 'c1']);
    byName('Close', $('dialog')).click();
    byName('Folders').click();
    expect(byName<HTMLSelectElement>('Folder of C3').value).toBe('Games');
    byName('Close', $('dialog')).click();

    $('.list .rn-folder').click();
    expect(seen()).toEqual(['[Games1]', 'c2', 'c4']);
    expect($('.list .rn-folder').getAttribute('aria-expanded')).toBe('false');
    expect((document.activeElement as HTMLElement).dataset['name']).toBe('Games');
    await vi.waitFor(async () => expect(await vault.folders.get()).toEqual([folder('Games', [3, 1], true)]));
    expect(errors).toEqual([]);
  });

  it('sorts inside of folders too', async () => {
    await chrome.storage.local.set({ folders: [folder('Empty'), folder('A', [2, 3])] });
    await open();
    await vi.waitFor(() => expect(seen()).toEqual(['[A2]', 'c2', 'c3', 'c4']));
    choose('Sort', 'members');
    expect(seen()).toEqual(['[A2]', 'c3', 'c2', 'c4']);
  });

  it('adds with the Enter key and removes again', async () => {
    await open();
    byName('Folders').click();
    const input = byName<HTMLInputElement>('Name of a new folder');
    input.value = 'A';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    expect($$('dialog select')).toHaveLength(0);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect($$('dialog select')).toHaveLength(4);
    choose('Folder of C2', 'A');
    byName('Remove the folder A').click();
    expect($$('dialog select')).toHaveLength(0);
    expect(seen()).toEqual(['c2', 'c3', 'c4']);
  });

  it('does not go back to what quick changes looked like on the way', async () => {
    const { vault } = await open();
    byName('Folders').click();
    byName<HTMLInputElement>('Name of a new folder').value = 'A';
    byName('Add').click();
    const looks = new Set<string>();
    vault.folders.onChange(() => looks.add(seen().join()), new AbortController().signal);
    choose('Folder of C2', 'A');
    choose('Folder of C3', 'A');
    choose('Folder of C4', 'A');
    await vi.waitFor(async () => expect((await vault.folders.get())[0]?.ids).toEqual([2, 3, 4]));
    expect([...looks]).toEqual(['[A3],c2,c3,c4']);
  });

  it('follows changes in another tab', async () => {
    const { vault } = await open();
    await vault.folders.set([folder('A', [4])]);
    expect(seen()).toEqual(['[A1]', 'c4', 'c2', 'c3']);
  });

  it('can be turned off alone', async () => {
    await chrome.storage.local.set({ folders: [folder('A', [2])] });
    await open({ folders: false });
    expect(seen()).toEqual(['c2', 'c3', 'c4']);
    expect($$('button')).toHaveLength(0);
  });

  it('leaves nothing behind', async () => {
    await chrome.storage.local.set({ folders: [folder('A', [2], true)] });
    const { stop } = await open();
    await vi.waitFor(() => expect($$('.rn-row-off')).toHaveLength(1));
    stop();
    expect($$('.rn, .rn-row-off, .rn-in-folder, .rn-column')).toHaveLength(0);
    expect(seen()).toEqual(['c2', 'c3', 'c4']);
  });

  it('draws nothing when it ends before the first look', async () => {
    const { stop } = await open();
    $('.list').insertAdjacentHTML('beforeend', link(9));
    await Promise.resolve();
    stop();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect($('#c9').style.order).toBe('');
  });
});

describe('the window for folders', () => {
  const words = {
    title: 'Shelves',
    about: 'About shelves',
    members: 'Things',
    count: (count: number) => `${count} things`,
    name: 'Shelf name',
    none: 'No shelf',
    of: (name: string) => `Shelf of ${name}`,
  };

  function window(
    all = [
      { id: 1, name: 'Rope' },
      { id: 2, name: 'Lamp', about: 'By the door' },
    ],
    people = false,
  ) {
    let folders: Folder[] = [folder('Attic', [2])];
    editFolders({
      words: { ...words, people },
      all,
      picture: (id) => Object.assign(document.createElement('img'), { alt: `picture ${id}` }),
      now: () => folders,
      change: (change) => {
        folders = change(folders);
      },
      signal: new AbortController().signal,
    });
    return () => folders;
  }

  it('speaks the words that it is given, whatever it is about', () => {
    const folders = window();
    expect(textOf($('dialog h2'))).toBe('Shelves');
    expect(textOf($('dialog .rn-note'))).toBe('About shelves');
    expect(textOf($('dialog h3'))).toBe('Things');
    expect(textOf($('dialog li.rn-row'))).toBe('Attic1 things');
    expect(byName<HTMLInputElement>('Shelf name').placeholder).toBe('Shelf name');
    expect($$('option', byName('Shelf of Lamp')).map(textOf)).toEqual(['No shelf', 'Attic']);
    expect(byName<HTMLSelectElement>('Shelf of Lamp').value).toBe('Attic');
    choose('Shelf of Rope', 'Attic');
    expect(folders()).toEqual([folder('Attic', [2, 1])]);
    expect(textOf($('dialog li.rn-row'))).toBe('Attic2 things');
    choose('Shelf of Rope', '');
    expect(folders()).toEqual([folder('Attic', [2])]);
  });

  it('says that one was removed, with a way back that lies in the same window', () => {
    // Another window below this one, as the list of friends is below the labels.
    page('<dialog class="rn" open></dialog>');
    const folders = window();
    byName('Remove the folder Attic').click();
    expect(folders()).toEqual([]);
    const note = $('.rn-toast');
    expect(textOf($('span', note))).toBe('Removed Attic');
    expect(note.parentElement).toBe($$('dialog.rn')[1]);
    byName('Undo').click();
    expect(folders()).toEqual([folder('Attic', [2])]);
    expect($$('dialog li.rn-row')).toHaveLength(1);
    expect(document.activeElement).toBe(byName('Shelf name'));
  });

  it.each([
    ['covers', 'about people', true],
    ['does not cover', 'about anything else', false],
  ])('%s the name in that message when the folders are %s', (_, __, people) => {
    window([], people);
    byName('Remove the folder Attic').click();
    // Streamer mode covers what has this class.
    expect($('.rn-toast').classList.contains('rn-about-person')).toBe(people);
  });

  it('shows the picture of each, and something below the name only where there is something', () => {
    window();
    const [rope, lamp] = $$('dialog article');
    expect($('img', rope).getAttribute('alt')).toBe('picture 1');
    expect($$('p', rope)).toEqual([]);
    expect(textOf($('p', lamp))).toBe('By the door');
  });
});
