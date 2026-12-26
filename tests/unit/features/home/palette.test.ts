import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { matches, pages } from '../../../../src/features/home/palette.ts';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { follows, saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const GAMES = 'apis /search-api/omni-search';
const USERS = 'users /v1/usernames/users';
const GROUPS = 'groups /v1/groups/search/lookup';

const found = (...names: string[]) => ({
  searchResults: [
    { contents: names.map((name, index) => ({ universeId: index + 1, rootPlaceId: index + 100, name, playerCount: index })) },
  ],
});
const ITEMS = 'catalog /v1/search/items/details';
const nothing = {
  [GAMES]: { searchResults: [] },
  [USERS]: { data: [] },
  [GROUPS]: { data: [] },
  [ITEMS]: { data: [] },
};

const SIGNED_OUT = ['Home', 'Charts', 'Marketplace', 'Communities', 'RoNoscez settings'];

function press(key: string, more: KeyboardEventInit = { ctrlKey: true }, on: EventTarget = document): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
  on.dispatchEvent(event);
  return event;
}

const input = () => $<HTMLInputElement>('.rn-palette input');
const options = () => $$<HTMLAnchorElement>('.rn-palette [role=option]');
const titles = () => options().map((option) => textOf($(':scope > span:not(.rn-picture)', option)));
const details = () => options().map((option) => textOf($('small', option)));
const groups = () => $$('.rn-palette [role=group]').map((group) => group.getAttribute('aria-label'));
const note = () => textOf(document.querySelector('.rn-palette-note'));
const selected = () => options().findIndex((option) => option.getAttribute('aria-selected') === 'true');

function type(text: string): void {
  input().value = text;
  input().dispatchEvent(new Event('input'));
}

/** Starts the feature and opens the quick search. */
async function open(routes: Record<string, unknown> = nothing) {
  const running = await run('palette', HOME, routes, {}, ['pins', 'recentItems']);
  press('k');
  await vi.waitFor(() => expect(options().length).toBeGreaterThan(0));
  return running;
}

it.each([
  ['leaves out', ['hiddenExperiences' as const], []],
  ['finds', [], ['Adopt Me!', 'Kitten']],
])('%s hidden experiences when hiding is %j', async (_, also, expected) => {
  const game = (id: number, name: string) => ({ universeId: id, rootPlaceId: id * 10, name, playerCount: 1 });
  await chrome.storage.local.set({
    hidden: [{ universeId: 2, placeId: 20, name: 'Kitten' }],
    rules: { words: ['adopt'], makers: [] },
  });
  const { roblox } = await run(
    'palette',
    HOME,
    { ...nothing, [GAMES]: { searchResults: [{ contents: [game(1, 'Adopt Me!'), game(2, 'Kitten')] }] } },
    {},
    also,
  );
  press('k');
  type('zz');
  // An empty list is also what there is before anything was found.
  await vi.waitFor(() => expect(roblox.to(GAMES)).toHaveLength(1));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(titles()).toEqual(expected);
  expect(note()).toBe(expected.length > 0 ? '' : 'Nothing found for “zz”.');
});

describe('pages', () => {
  it('offers only public pages and the settings when signed out', () => {
    expect(pages(null).map((page) => [page.title, page.href, page.icon])).toEqual([
      ['Home', '/home', 'home'],
      ['Charts', '/charts', 'signal'],
      ['Marketplace', '/catalog', 'bag'],
      ['Communities', '/communities', 'users'],
      ['RoNoscez settings', '#', 'mark'],
    ]);
  });

  it('adds the personal pages when signed in', () => {
    expect(pages(7).map((page) => [page.title, page.href])).toEqual([
      ['Home', '/home'],
      ['Charts', '/charts'],
      ['Marketplace', '/catalog'],
      ['Communities', '/communities'],
      ['Your profile', '/users/7/profile'],
      ['Friends', '/users/friends'],
      ['Avatar', '/my/avatar'],
      ['Inventory', '/users/7/inventory'],
      ['Trades', '/trades'],
      ['Transactions', '/transactions'],
      ['Messages', '/my/messages'],
      ['Account settings', '/my/account'],
      ['RoNoscez settings', '#'],
    ]);
    expect(pages(7).every((page) => page.detail === '')).toBe(true);
  });

  it('opens the RoNoscez settings through the background script', () => {
    const send = vi.spyOn(chrome.runtime, 'sendMessage');
    pages(null).at(-1)?.run?.();
    expect(send).toHaveBeenCalledExactlyOnceWith('ronoscez:settings');
  });
});

describe('matches', () => {
  it.each([
    ['', 'Anything', true],
    ['  ', 'Anything', true],
    ['TOWER', 'Tower of Hell', true],
    ['hell tow', 'Tower of Hell', true],
    ['  of   hell ', 'Tower of Hell', true],
    ['tower heaven', 'Tower of Hell', false],
    ['towerof', 'Tower of Hell', false],
    ['a', '', false],
    ['.*', 'Tower', false],
  ])('matches %j against %j: %s', (text, title, expected) => {
    expect(matches(text, title)).toBe(expected);
  });

  const word = fc.stringMatching(/^[a-z0-9]{1,8}$/);

  it('finds any words of a title, in any order and in either case', async () => {
    await fc.assert(
      fc.property(
        fc.array(word, { minLength: 1, maxLength: 6 }).chain((words) => fc.tuple(fc.constant(words), fc.shuffledSubarray(words))),
        ([words, wanted]) => matches(wanted.join('  ').toUpperCase(), words.join(' ')),
      ),
    );
  });

  it('asks for every word', async () => {
    await fc.assert(fc.property(fc.array(word), (words) => !matches([...words, '!'].join(' '), words.join(' '))));
  });
});

describe('quick search', () => {
  it('opens on Ctrl+K with the pages and the cursor in the box', async () => {
    const { roblox } = await open();
    const dialog = $<HTMLDialogElement>('dialog.rn-palette');
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute('aria-label')).toBe('Quick search');
    expect(document.activeElement).toBe(input());
    expect(input().placeholder).toBe('Search Roblox or jump to a page');
    expect(input().getAttribute('role')).toBe('combobox');
    expect(input().getAttribute('aria-controls')).toBe($('[role=listbox]').id);
    expect(groups()).toEqual(['Pages']);
    expect(titles()).toEqual(SIGNED_OUT);
    expect(note()).toBe('');
    expect(roblox.calls).toHaveLength(0);
  });

  it('offers the personal pages when signed in', async () => {
    signIn(7);
    await open();
    expect(titles()).toHaveLength(13);
    expect(options()[4]?.getAttribute('href')).toBe('/users/7/profile');
    // A name that is cut off can be read in its hint.
    expect(options().map((option) => $(':scope > span:not(.rn-picture)', option).title)).toEqual(titles());
  });

  it.each([
    ['Ctrl+K with Caps Lock', 'K', { ctrlKey: true }],
    ['Command+K', 'k', { metaKey: true }],
  ])('opens on %s and keeps the browser from acting on it', async (_, key, more) => {
    await run('palette', HOME);
    expect(press(key, more).defaultPrevented).toBe(true);
    expect($$('dialog.rn-palette')).toHaveLength(1);
  });

  it.each([
    ['K alone', 'k', {}],
    ['Ctrl+Shift+K', 'k', { ctrlKey: true, shiftKey: true }],
    ['Ctrl+Alt+K', 'k', { ctrlKey: true, altKey: true }],
    ['Ctrl+J', 'j', { ctrlKey: true }],
  ])('leaves %s alone', async (_, key, more) => {
    await run('palette', HOME);
    expect(press(key, more).defaultPrevented).toBe(false);
    expect($$('dialog')).toHaveLength(0);
  });

  // The window shows pins and items. A script in the page could open it and read them.
  it('does not open for a script in the page', async () => {
    await run('palette', HOME, nothing);
    const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'isTrusted', { value: false });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect($$('.rn-palette')).toHaveLength(0);
  });

  it('leaves Enter to the keyboard while a word is being composed', async () => {
    await open();
    const seen = follows();
    press('Enter', { isComposing: true }, input());
    press('ArrowDown', { isComposing: true }, input());
    expect([seen, selected()]).toEqual([[], 0]);
  });

  it('copes with a key event that has no key', async () => {
    const thrown = vi.fn();
    addEventListener('error', thrown, { once: true });
    await run('palette', HOME);
    document.dispatchEvent(new Event('keydown', { bubbles: true }));
    expect(thrown).not.toHaveBeenCalled();
    expect($$('dialog')).toHaveLength(0);
  });

  it('closes on a second Ctrl+K and opens fresh the next time', async () => {
    await open();
    type('zzz');
    press('k');
    expect($$('dialog')).toHaveLength(0);
    press('k');
    await vi.waitFor(() => expect(titles()).toEqual(SIGNED_OUT));
    expect(input().value).toBe('');
  });

  it('closes on a press on the backdrop but not on one inside', async () => {
    await open();
    input().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect($$('dialog')).toHaveLength(1);
    $('dialog').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect($$('dialog')).toHaveLength(0);
  });

  it('closes when Roblox goes to another address without loading a page', async () => {
    vi.stubGlobal('navigation', undefined);
    await open();
    history.pushState(null, '', '/charts');
    dispatchEvent(new PopStateEvent('popstate'));
    await vi.waitFor(() => expect($$('.rn-palette')).toHaveLength(0));
    // It still opens there, and going on while it is closed does nothing.
    dispatchEvent(new PopStateEvent('popstate'));
    press('k');
    await vi.waitFor(() => expect(options().length).toBeGreaterThan(0));
  });

  it('closes and stops reacting when turned off', async () => {
    await open();
    await saveElsewhere({ settings: { palette: { on: false } } });
    expect($$('dialog')).toHaveLength(0);
    expect(press('k').defaultPrevented).toBe(false);
    expect($$('dialog')).toHaveLength(0);
  });

  it('moves the selection with the arrow keys and wraps around', async () => {
    await open();
    const at = () => {
      expect(input().getAttribute('aria-activedescendant')).toBe(options()[selected()]?.id);
      expect(options().filter((option) => option.getAttribute('aria-selected') === 'true')).toHaveLength(1);
      return selected();
    };
    expect(at()).toBe(0);
    expect(press('ArrowDown', {}, input()).defaultPrevented).toBe(true);
    expect(at()).toBe(1);
    press('ArrowUp', {}, input());
    press('ArrowUp', {}, input());
    expect(at()).toBe(4);
    press('ArrowDown', {}, input());
    expect(at()).toBe(0);
    expect(press('a', {}, input()).defaultPrevented).toBe(false);
    expect(at()).toBe(0);
  });

  it('follows the selected link on Enter', async () => {
    const followed = follows();
    await open();
    press('ArrowDown', {}, input());
    expect(press('Enter', {}, input()).defaultPrevented).toBe(true);
    expect(followed).toEqual(['/charts']);
    expect(options()[1]?.tabIndex).toBe(-1);
  });

  it('closes and asks for the settings when that entry is chosen', async () => {
    const send = vi.spyOn(chrome.runtime, 'sendMessage');
    const followed = follows();
    await open();
    press('ArrowUp', {}, input());
    press('Enter', {}, input());
    expect(send).toHaveBeenCalledExactlyOnceWith('ronoscez:settings');
    expect(followed).toEqual([]);
    expect($$('dialog')).toHaveLength(0);
  });

  it('does the same when that entry is pressed', async () => {
    const send = vi.spyOn(chrome.runtime, 'sendMessage');
    await open();
    options().at(-1)?.click();
    expect(send).toHaveBeenCalledOnce();
    expect($$('.rn-palette')).toHaveLength(0);
  });

  it('does nothing with the arrows and Enter when nothing is listed', async () => {
    const followed = follows();
    await open();
    type('q');
    await vi.waitFor(() => expect(options()).toHaveLength(0));
    press('ArrowDown', {}, input());
    press('Enter', {}, input());
    expect(followed).toEqual([]);
    expect(input().getAttribute('aria-activedescendant')).toBe('');
    expect(note()).toBe('');
  });

  it('lists five pinned experiences at once and recent items only when typing', async () => {
    const pins = [1, 2, 3, 4, 5, 6].map((id) => ({ universeId: id, placeId: id, name: `Castle ${id}` }));
    const items = [1, 2, 3, 4, 5, 6].map((id) => ({
      id,
      type: id === 2 ? 'Bundle' : 'Asset',
      name: `Castle hat ${id}`,
      at: id,
    }));
    await saveElsewhere({ pins, items });
    await open();
    expect(groups()).toEqual(['Pinned', 'Pages']);
    expect(titles().slice(0, 5)).toEqual(['Castle 1', 'Castle 2', 'Castle 3', 'Castle 4', 'Castle 5']);
    expect(options()[0]?.getAttribute('href')).toBe('/games/1/experience');
    type('castle hat');
    await vi.waitFor(() => expect(groups()).toEqual(['Recently viewed']));
    expect(titles()).toEqual([1, 2, 3, 4, 5].map((id) => `Castle hat ${id}`));
    expect(options()[0]?.getAttribute('href')).toBe('/catalog/1/item');
    expect(options()[1]?.getAttribute('href')).toBe('/bundles/2/item');
  });

  it('calls a pin that was saved without a name by its number, and finds it by that', async () => {
    await saveElsewhere({ pins: [{ universeId: 1, placeId: 1818, name: '' }] });
    await open();
    type('1818');
    await vi.waitFor(() => expect(titles()).toEqual(['Experience 1818']));
    expect(options()[0]?.getAttribute('href')).toBe('/games/1818/experience');
    expect($('span[title]', options()[0]).title).toBe('Experience 1818');
  });

  it('asks Roblox after a pause in typing, and not for a single letter', async () => {
    const { roblox } = await open();
    vi.useFakeTimers();
    type('c');
    await vi.advanceTimersByTimeAsync(1000);
    expect(roblox.calls).toHaveLength(0);
    type('  ch ');
    await vi.advanceTimersByTimeAsync(100);
    expect(note()).toBe('Searching…');
    expect($('.rn-palette-note').getAttribute('role')).toBe('status');
    expect(titles()).toEqual(['Charts']);
    type('cha');
    await vi.advanceTimersByTimeAsync(159);
    expect(roblox.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(roblox.to(GAMES).map((call) => call.url.searchParams.get('searchQuery'))).toEqual(['cha']);
    expect(roblox.to(GROUPS).map((call) => call.url.searchParams.get('groupName'))).toEqual(['cha']);
    expect(roblox.to(USERS).map((call) => call.body)).toEqual([{ usernames: ['cha'], excludeBannedUsers: false }]);
  });

  it.each(['ab', 'two words', 'a'.repeat(21), 'héllo'])('does not look for a user called %j', async (text) => {
    const { roblox } = await open();
    type(text);
    await vi.waitFor(() => expect(roblox.to(GAMES)).toHaveLength(1));
    expect(roblox.to(GROUPS)).toHaveLength(1);
    expect(roblox.to(USERS)).toHaveLength(0);
  });

  it('keeps one search session for the whole visit', async () => {
    const { roblox } = await open();
    type('one');
    await vi.waitFor(() => expect(roblox.to(GAMES)).toHaveLength(1));
    type('two');
    await vi.waitFor(() => expect(roblox.to(GAMES)).toHaveLength(2));
    const [first, second] = roblox.to(GAMES).map((call) => call.url.searchParams.get('sessionId'));
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
  });

  it('shows what Roblox finds under what is known here', async () => {
    await saveElsewhere({
      pins: [{ universeId: 1, placeId: 2, name: 'Home sweet' }],
      items: [{ id: 3, type: 'Asset', name: 'Home hat', at: 1 }],
    });
    await open({
      [GAMES]: found('Homestead', 'Home 2', 'Home 3', 'Home 4', 'Home 5', 'Home 6', 'Home 7'),
      [USERS]: { data: [{ id: 5, name: 'home', displayName: 'Homer' }] },
      [GROUPS]: { data: [1, 2, 3, 4, 5].map((id) => ({ id, name: `Homes ${id}`, memberCount: id })) },
    });
    type('home');
    await vi.waitFor(() =>
      expect(groups()).toEqual(['Pinned', 'Pages', 'Recently viewed', 'Experiences', 'People', 'Communities']),
    );
    expect(titles()).toEqual([
      'Home sweet',
      'Home',
      'Home hat',
      'Homestead',
      'Home 2',
      'Home 3',
      'Home 4',
      'Home 5',
      'Home 6',
      'Homer',
      'Homes 1',
      'Homes 2',
      'Homes 3',
      'Homes 4',
    ]);
    expect(details().slice(3, 5)).toEqual(['0 playing', '1 playing']);
    expect(details().slice(9, 12)).toEqual(['@home', '1 member', '2 members']);
    const hrefs = options().map((option) => option.getAttribute('href'));
    expect([hrefs[3], hrefs[9], hrefs[10]]).toEqual(['/games/100/experience', '/users/5/profile', '/communities/1/community']);
    expect(note()).toBe('');
  });

  it('gives every entry its own id', async () => {
    await open({ ...nothing, [GAMES]: found('Homestead') });
    type('home');
    await vi.waitFor(() => expect(options()).toHaveLength(2));
    expect(options().map((option) => option.id)).toEqual(['rn-option-0', 'rn-option-1']);
  });

  it('leaves out a part that fails and shows the others', async () => {
    const { errors } = await open({ [GAMES]: status(500), [USERS]: status(429), [GROUPS]: { data: [{ id: 1, name: 'Kite' }] } });
    type('kite');
    await vi.waitFor(() => expect(groups()).toEqual(['Communities']));
    expect(details()).toEqual(['0 members']);
    expect(note()).toBe('');
    expect(errors).toEqual([]);
  });

  it('finds items of the Marketplace, of both kinds', async () => {
    const data = [
      { id: 5, itemType: 'Asset', name: 'Fine Hat', creatorName: 'Maker' },
      { id: 6, itemType: 'Bundle', name: 'Hat Man' },
    ];
    await open({ ...nothing, [ITEMS]: { data } });
    type('hat');
    await vi.waitFor(() => expect(titles()).toEqual(['Fine Hat', 'Hat Man']));
    expect(groups()).toEqual(['Marketplace']);
    expect(details()).toEqual(['By Maker', '']);
    expect(options().map((option) => option.getAttribute('href'))).toEqual(['/catalog/5/item', '/bundles/6/item']);
  });

  describe('friends', () => {
    const FIND = 'friends /v1/users/7/friends/find';
    const PEOPLE = 'users /v1/users';
    const friends = {
      ...nothing,
      [FIND]: { PageItems: [{ id: 8 }, { id: 9 }], NextCursor: null },
      [PEOPLE]: {
        data: [
          { id: 8, name: 'kitefan', displayName: 'Bob' },
          { id: 9, name: 'ann_k', displayName: 'Annabel' },
        ],
      },
    };

    it('are found by any part of both names, and read only once', async () => {
      signIn(7);
      const { roblox } = await open(friends);
      expect(roblox.to(FIND)).toHaveLength(0);
      type('nabe');
      await vi.waitFor(() => expect(titles()).toEqual(['Annabel']));
      expect([groups(), details()]).toEqual([['Friends'], ['@ann_k']]);
      type('itef');
      await vi.waitFor(() => expect(titles()).toEqual(['Bob']));
      expect(roblox.to(FIND)).toHaveLength(1);
    });

    it('are not there a second time when the name is exactly theirs', async () => {
      signIn(7);
      await open({ ...friends, [USERS]: { data: [{ id: 8, name: 'kitefan', displayName: 'Bob' }] } });
      type('kitefan');
      await vi.waitFor(() => expect(titles()).toEqual(['Bob']));
      expect(groups()).toEqual(['Friends']);
    });

    it('are asked for again after Roblox was busy', async () => {
      signIn(7);
      let busy = true;
      await open({ ...friends, [FIND]: () => (busy ? status(400) : friends[FIND]) });
      type('anna');
      await vi.waitFor(() => expect(note()).toBe('Something went wrong. Try again in a moment.'));
      busy = false;
      type('annab');
      await vi.waitFor(() => expect(titles()).toEqual(['Annabel']));
    });
  });

  it('skips a broken entry in a good list', async () => {
    const broken = {
      searchResults: [{ contents: [{ name: 'No ids' }, ...(found('Kite').searchResults[0]?.contents ?? [])] }, {}],
    };
    await open({ ...nothing, [GAMES]: broken });
    type('kite');
    await vi.waitFor(() => expect(titles()).toEqual(['Kite']));
  });

  it.each([
    ['finds nothing', nothing, 'Nothing found for “qqq”.'],
    [
      'fails altogether',
      { [GAMES]: status(500), [USERS]: status(500), [GROUPS]: 'nonsense', [ITEMS]: status(500) },
      'Something went wrong. Try again in a moment.',
    ],
  ])('says so when the search %s', async (_, routes, message) => {
    await open(routes);
    type('qqq');
    await vi.waitFor(() => expect(note()).toBe(message));
    expect(options()).toHaveLength(0);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await saveElsewhere({ pins: [{ universeId: 1, placeId: 2, name }] });
    await open({
      [GAMES]: found(name),
      [USERS]: { data: [{ id: 5, name: 'img', displayName: name }] },
      [GROUPS]: { data: [{ id: 1, name, memberCount: 2 }] },
    });
    type('img');
    await vi.waitFor(() => expect(titles()).toEqual([name, name, name, name]));
    expect($$('.rn-palette img')).toHaveLength(0);
    type('"><b>');
    await vi.waitFor(() => expect(groups()).toContain('Experiences'));
    expect($$('.rn-palette b')).toHaveLength(0);
  });

  it('keeps the selected place when the answers arrive', async () => {
    await saveElsewhere({ pins: [1, 2, 3].map((id) => ({ universeId: id, placeId: id, name: `Chess ${id}` })) });
    await open({ ...nothing, [GAMES]: found('Chess online') });
    type('chess');
    await vi.waitFor(() => expect(note()).toBe('Searching…'));
    press('ArrowDown', {}, input());
    press('ArrowDown', {}, input());
    await vi.waitFor(() => expect(options()).toHaveLength(4));
    expect(selected()).toBe(2);
    expect(input().getAttribute('aria-activedescendant')).toBe('rn-option-2');
  });

  it('ignores an old answer that arrives after a newer one', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { roblox } = await open({
      ...nothing,
      [GAMES]: (call: { url: URL }) =>
        call.url.searchParams.get('searchQuery') === 'old' ? new Promise((resolve) => (late = resolve)) : found('New result'),
    });
    vi.useFakeTimers();
    type('old');
    await vi.advanceTimersByTimeAsync(160);
    type('new');
    await vi.advanceTimersByTimeAsync(160);
    expect(titles()).toEqual(['New result']);
    late(found('Old result'));
    await vi.advanceTimersByTimeAsync(50);
    expect(titles()).toEqual(['New result']);
    expect(roblox.to(GAMES)).toHaveLength(2);
  });

  it('drops a waiting search when the text becomes too short', async () => {
    const { roblox } = await open();
    vi.useFakeTimers();
    type('kite');
    await vi.advanceTimersByTimeAsync(100);
    type('k');
    await vi.advanceTimersByTimeAsync(1000);
    expect(roblox.calls).toHaveLength(0);
    expect(note()).toBe('');
  });

  it.each([
    ['before the pause is over', 100],
    ['while Roblox is answering', 200],
  ])('can be closed %s', async (_, wait) => {
    let answer: (value: unknown) => void = () => undefined;
    const { roblox, errors } = await open({ ...nothing, [GAMES]: () => new Promise((resolve) => (answer = resolve)) });
    vi.useFakeTimers();
    type('kite');
    await vi.advanceTimersByTimeAsync(wait);
    press('k');
    await vi.advanceTimersByTimeAsync(1000);
    answer(found('Kite'));
    await vi.advanceTimersByTimeAsync(50);
    expect($$('dialog')).toHaveLength(0);
    expect(roblox.to(GAMES)).toHaveLength(wait > 160 ? 1 : 0);
    expect(errors).toEqual([]);
  });
});

describe("the Tab key in Roblox's own search", () => {
  const header = '<a href="/home" id="before">Home</a><input id="navbar-search-input"><button id="after">Bell</button>';
  const search = () => $<HTMLInputElement>('#navbar-search-input');
  const tab = (more: KeyboardEventInit = {}, on: EventTarget = search()) => press('Tab', more, on);

  it('goes on to what comes after it, or back, while nothing is typed', async () => {
    page(header);
    await run('palette', HOME, nothing);
    search().focus();
    expect(tab().defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('after');
    search().focus();
    tab({ shiftKey: true });
    expect(document.activeElement?.id).toBe('before');
  });

  it('is left alone while something is typed, for other keys and in other fields', async () => {
    page(`${header}<input id="other">`);
    await run('palette', HOME, nothing);
    expect(tab({}, $('#other')).defaultPrevented).toBe(false);
    expect(tab({}, $('#after')).defaultPrevented).toBe(false);
    expect(press('a', {}, search()).defaultPrevented).toBe(false);
    search().value = 'x';
    expect(tab().defaultPrevented).toBe(false);
  });
});

describe('what is switched off, and what the keyboard is on', () => {
  const PINS = [{ universeId: 1, placeId: 10, name: 'Zebra pinned' }];
  const ITEMS_SEEN = [{ id: 2, type: 'Asset', name: 'Zebra item', at: 1 }];

  it.each([
    [
      ['pins', 'recentItems'],
      ['Pinned', 'Recently viewed'],
    ],
    [['pins'], ['Pinned']],
    [['recentItems'], ['Recently viewed']],
    [[], []],
  ] as const)('lists of the own things only those of features that are on: %j', async (also, expected) => {
    await saveElsewhere({ pins: PINS, items: ITEMS_SEEN });
    await run('palette', HOME, nothing, {}, also);
    press('k');
    await vi.waitFor(() => expect(options().length).toBeGreaterThan(0));
    type('zeb');
    await vi.waitFor(() => expect(groups()).toEqual(expected));
  });

  it('marks the list once the arrow keys chose, which is what streamer mode uncovers by', async () => {
    await open();
    const list = $('.rn-palette-list');
    expect(list.hasAttribute('data-arrowed')).toBe(false);
    press('ArrowDown', {}, input());
    expect([list.hasAttribute('data-arrowed'), selected()]).toEqual([true, 1]);
    type('h');
    await vi.waitFor(() => expect(list.hasAttribute('data-arrowed')).toBe(false));
    press('ArrowUp', {}, input());
    expect(list.hasAttribute('data-arrowed')).toBe(true);
  });
});
