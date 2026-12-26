import { describe, expect, it, vi } from 'vitest';
import { type Friend, sortFriends } from '../../../../src/features/profiles/friends.ts';
import type { FakeStorage } from '../../../support/chrome.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/users/friends';
const INSIGHTS = 'apis /profile-insights-api/v1/multiProfileInsights';
const seconds = (date: string) => ({ seconds: Date.parse(date) / 1000 });
const since = (date: string) => ({ friendshipAgeInsight: { friendsSinceDateTime: seconds(date) } });
const made = (date: string) => ({ accountCreationDateInsight: { accountCreatedDateTime: seconds(date) } });
const mutual = { mutualFriendInsight: { mutualFriends: { 5: { username: 'x', displayName: 'X' } } } };
const HTML = '<div id="friends-web-app"><div class="container-header"><h1 class="friends-title">Friends</h1></div></div>';
const ROUTES = {
  'friends /v1/users/7/friends/find': { PageItems: [1, 2, 3, 4].map((id) => ({ id })) },
  'friends /v1/users/7/friends/online': {
    data: [{ id: 2, userPresence: { lastLocation: 'Tower', rootPlaceId: 50 } }, { id: 3 }],
  },
  'users /v1/users': {
    data: [
      { id: 1, name: 'dora', displayName: 'Dora' },
      { id: 2, name: 'carl', displayName: 'Carl' },
      { id: 3, name: 'bob', displayName: 'Bob' },
      { id: 4, name: 'ann', displayName: 'Ann' },
    ],
  },
  [INSIGHTS]: {
    userInsights: [
      { targetUser: 1, profileInsights: [since('2020-01-02T12:00:00Z'), made('2019-01-02T12:00:00Z'), mutual] },
      { targetUser: 2, profileInsights: [since('2024-01-02T12:00:00Z'), made('2023-01-02T12:00:00Z')] },
      { targetUser: 3, profileInsights: [since('2022-01-02T12:00:00Z'), made('2008-01-02T12:00:00Z')] },
    ],
  },
};

async function open(where = WHERE, routes = {}, me = 7, also: Parameters<typeof run>[4] = []) {
  if (me) signIn(me);
  page(HTML);
  return run('friendList', where, { ...ROUTES, ...routes }, {}, also);
}
/** A record of Last online that was just written, so that nobody looks again while a test runs. */
const record = (people: Record<string, Record<string, unknown>>, at = Date.now()) =>
  chrome.storage.local.set({ seen: { userId: 7, at, asked: Date.now(), people } });
const PRESENCES = 'presence /v1/presence/users';
const playing = (userId: number, lastLocation: string, userPresenceType = 2) => ({
  userId,
  userPresenceType,
  lastLocation,
  rootPlaceId: userPresenceType === 2 ? 60 : null,
});
const list = async () => {
  await vi.waitFor(() => byName('All friends').click());
  await vi.waitFor(() => expect($$('dialog .rn-row-text a').length).toBeGreaterThan(0));
};
const sides = () =>
  Object.fromEntries($$('dialog .rn-person').map((row) => [textOf($('a', row)), textOf($('.rn-row-side', row))]));
const search = async (value: string) => {
  const input = byName<HTMLInputElement>('Search friends');
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 150));
};
const names = () => $$('dialog .rn-row-text a').map(textOf);
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('all friends', () => {
  it('shows who is there, when the others last were, and since when you are friends', async () => {
    await record({ '7:1': { at: Date.now() - 3 * 3_600_000 } });
    const { roblox, errors } = await open(WHERE, {}, 7, ['lastOnline']);
    await vi.waitFor(() => byName('All friends'));
    expect(roblox.calls).toHaveLength(0);
    byName('All friends').click();
    await vi.waitFor(() => expect(names()).toEqual(['Bob', 'Carl', 'Dora', 'Ann']));
    expect($$('dialog .rn-row-side').map(textOf)).toEqual([
      'Online nowFriends since Jan 2, 2022',
      'TowerFriends since Jan 2, 2024',
      'Last online 3 hours agoFriends since Jan 2, 2020',
      '',
    ]);
    expect(errors).toEqual([]);
  });

  it('searches, filters and sorts', async () => {
    await open();
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    choose('Sort', 'newest');
    expect(names()).toEqual(['Carl', 'Bob', 'Dora', 'Ann']);
    choose('Filter', 'online');
    expect(names()).toEqual(['Carl', 'Bob']);
    choose('Filter', 'playing');
    expect(names()).toEqual(['Carl']);
    choose('Filter', 'mutual');
    expect(names()).toEqual(['Dora']);
    choose('Filter', 'all');
    const input = byName<HTMLInputElement>('Search friends');
    input.value = 'BO';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(names()).toEqual(['Bob']));
    input.value = 'nobody';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing matches your search.'));
  });

  it('says when an account was made while it sorts by that', async () => {
    await open();
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    choose('Sort', 'account');
    expect(names()).toEqual(['Carl', 'Dora', 'Bob', 'Ann']);
    expect($$('dialog .rn-row-side').map(textOf)).toEqual([
      'TowerJoined Jan 2, 2023',
      'Joined Jan 2, 2019',
      'Online nowJoined Jan 2, 2008',
      '',
    ]);
  });

  it.each([
    ['is busy', status(429)],
    ['fails', status(500)],
    ['refuses', status(403)],
  ])('still opens when who is online %s', async (_, answer) => {
    const { errors } = await open(WHERE, { 'friends /v1/users/7/friends/online': answer });
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toEqual(['Ann', 'Bob', 'Carl', 'Dora']));
    expect($$('dialog [role=alert]')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('finds somebody by the name after the @, also with it', async () => {
    await open();
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    const input = byName<HTMLInputElement>('Search friends');
    input.value = '@Car';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(names()).toEqual(['Carl']));
  });

  it('works without the dates', async () => {
    await open(WHERE, { [INSIGHTS]: undefined });
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toEqual(['Bob', 'Carl', 'Ann', 'Dora']));
    choose('Filter', 'mutual');
    expect(names()).toEqual([]);
  });

  it('stops asking when it is closed', async () => {
    const { roblox } = await open();
    await vi.waitFor(() => byName('All friends').click());
    byName('Close', $('dialog')).click();
    await settle();
    expect(roblox.to('users /v1/users')).toHaveLength(0);
  });

  it.each([
    ['signed out', WHERE, 0],
    ['on the list of somebody else', 'https://www.roblox.com/users/8/friends', 7],
  ])('is not there %s', async (_, where, me) => {
    await open(where, {}, me);
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });

  it('is there on your own list by number', async () => {
    await open('https://www.roblox.com/users/7/friends');
    await vi.waitFor(() => byName('All friends'));
  });
});

describe('who is there, the same everywhere', () => {
  const HOUR = 3_600_000;
  const kept = async () => (await chrome.storage.local.get('seen'))['seen'] as { at: number; people: Record<string, unknown> };

  it('counts whom Roblox leaves out of its list of who is online while they play', async () => {
    const { roblox, errors } = await open(WHERE, { [PRESENCES]: { userPresences: [playing(1, 'Maze'), playing(4, '', 0)] } });
    await list();
    expect(sides()['Dora']).toBe('MazeFriends since Jan 2, 2020');
    expect(sides()['Ann']).toBe('');
    // Only those that the list does not have.
    expect(roblox.to(PRESENCES).map((call) => call.body)).toEqual([{ userIds: [1, 4] }]);
    choose('Filter', 'playing');
    expect(names()).toEqual(['Carl', 'Dora']);
    expect(errors).toEqual([]);
  });

  it('writes who is there into the record of Last online, which cards and tags go by', async () => {
    const at = Date.now() - 30_000;
    await record({ '7:1': { at: at - 9 * HOUR } }, at);
    await open(WHERE, { [PRESENCES]: { userPresences: [playing(4, 'Maze')] } }, 7, ['lastOnline']);
    await list();
    const { people, at: looked } = await kept();
    expect(looked).toBe(at);
    expect(people['7:2']).toEqual({ at, game: 'Tower', placeId: 50 });
    expect(people['7:3']).toEqual({ at, game: null, placeId: null });
    expect(people['7:4']).toEqual({ at, game: 'Maze', placeId: 60 });
  });

  it('counts whom the last look found, also when Roblox says nothing about them now', async () => {
    const at = Date.now() - 30_000;
    await record({ '7:1': { at, game: 'Maze', placeId: 60 }, '7:4': { at, game: null, placeId: null } }, at);
    await open(WHERE, {}, 7, ['lastOnline']);
    await list();
    expect(sides()['Dora']).toBe('MazeFriends since Jan 2, 2020');
    expect(sides()['Ann']).toBe('Online now');
    choose('Filter', 'playing');
    expect(names()).toEqual(['Carl', 'Dora']);
  });

  it('does not count somebody as there when Roblox now says that they are offline', async () => {
    const at = Date.now() - 90_000;
    await record({ '7:1': { at, game: 'Maze', placeId: 60 } }, at);
    await open(WHERE, { [PRESENCES]: { userPresences: [playing(1, 'Offline', 0)] } }, 7, ['lastOnline']);
    await list();
    expect(sides()['Dora']).toBe('Last online 2 minutes agoFriends since Jan 2, 2020');
    choose('Filter', 'playing');
    expect(names()).toEqual(['Carl']);
  });

  it.each([
    ['none has worked yet', 0],
    ['it is hours old', 5 * HOUR],
  ])('writes down who is there as seen now when %s', async (_, ago) => {
    const before = Date.now();
    await record({}, ago && before - ago);
    await open(WHERE, { [PRESENCES]: { userPresences: [playing(4, 'Maze')] } }, 7, ['lastOnline']);
    await list();
    const { people } = await kept();
    expect((people['7:4'] as { at: number }).at).toBeGreaterThanOrEqual(before);
  });

  it('says nothing from the record while Last online is off, and leaves it as it is', async () => {
    const at = Date.now() - 30_000;
    const old = { '7:1': { at, game: 'Maze', placeId: 60 }, '7:4': { at: at - 900 * HOUR, game: null, placeId: null } };
    await record(old, at);
    await open();
    await list();
    expect(sides()['Dora']).toBe('Friends since Jan 2, 2020');
    expect(sides()['Ann']).toBe('');
    // Those who are there, and everybody else by name: an old time decides nothing.
    expect(names()).toEqual(['Bob', 'Carl', 'Ann', 'Dora']);
    expect((await kept()).people).toEqual(old);
  });
});

describe('the list of all friends for the keyboard and screen readers', () => {
  it('puts the keyboard into the search field', async () => {
    await open();
    await list();
    expect(document.activeElement).toBe(byName('Search friends'));
  });

  it('says the new count in the same place, so that it is read out', async () => {
    await open();
    await list();
    const count = $('dialog [role=status].rn-note');
    expect(textOf(count)).toBe('4 of 4');
    await search('bo');
    expect(textOf(count)).toBe('1 of 4');
    expect($('dialog [role=status].rn-note')).toBe(count);
  });

  it('says that nobody is in the list of friends, and not that a search found nothing', async () => {
    await open(WHERE, { 'friends /v1/users/7/friends/find': { PageItems: [] } });
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nobody is in your friends list.'));
  });
});

describe('the place of the button', () => {
  it('is after the title of the page, and above the changes of Friend changes, however they are switched', async () => {
    const { vault } = await open(WHERE, {}, 7, ['friendWatch']);
    const column = () => $$('.rn-friends-top > *').sort((a, b) => Number(a.style.order) - Number(b.style.order));
    const parts = () => column().map((part) => textOf(part.querySelector('h2') ?? part));
    const both = ['All friends', 'Changes in your friends list'];
    await vi.waitFor(() => expect(parts()).toEqual(both));
    expect($('h1').nextElementSibling?.className).toContain('rn-friends-top');
    const turn = (on: boolean) => vault.settings.update((saved) => ({ ...saved, friendList: { on } }));
    await turn(false);
    await turn(true);
    await vi.waitFor(() => expect(parts()).toEqual(both));
    expect($$('.rn-friends-top')).toHaveLength(1);
  });
});

describe('favorites and labels among all friends', () => {
  const PICTURES = {
    'thumbnails /v1/batch': (call: { body: unknown }) => ({
      data: (call.body as { requestId: string; targetId: number }[]).map(({ requestId, targetId }) => ({
        requestId,
        state: 'Completed',
        imageUrl: `https://tr.rbxcdn.com/${targetId}`,
      })),
    }),
  };
  const label = (name: string, ids: number[]) => ({ name, ids, closed: false });
  type Kept = { favorites?: number[]; labels?: ReturnType<typeof label>[] };
  const stored = async (me = 7) =>
    ((await chrome.storage.local.get('circles'))['circles'] as Record<string, Kept> | undefined)?.[me];
  /** Writes a part of what one account keeps, as another tab would. */
  const save = async (part: Kept, me = 7) => {
    const all = ((await chrome.storage.local.get('circles'))['circles'] ?? {}) as Record<string, Kept>;
    await chrome.storage.local.set({ circles: { ...all, [me]: { favorites: [], labels: [], ...all[me], ...part } } });
  };
  const rowOf = (name: string) =>
    $$('dialog.rn-wide-dialog .rn-person').find((row) => textOf($('.rn-row-text a', row)) === name) as HTMLElement;
  const labelOn = (name: string) => textOf(rowOf(name).querySelector('.rn-label'));
  const star = (name: string) => $<HTMLButtonElement>('.rn-star', rowOf(name));
  const starred = (name: string) => star(name).getAttribute('aria-pressed');
  const filters = () => $$('option', byName('Filter', $('dialog'))).map(textOf);
  const friendNames = () => $$('dialog.rn-wide-dialog .rn-row-text a').map(textOf);
  const front = () => $$('dialog').at(-1) as HTMLElement;

  async function openList() {
    signIn(7);
    page(HTML);
    const running = await run('friendList', WHERE, { ...ROUTES, ...PICTURES }, {}, ['favoriteFriends']);
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(friendNames()).toHaveLength(4));
    return running;
  }

  it('is all left out while favorite friends is off', async () => {
    await save({ favorites: [1], labels: [label('School', [1])] });
    await open();
    await vi.waitFor(() => byName('All friends').click());
    await vi.waitFor(() => expect(names()).toHaveLength(4));
    expect($$('dialog .rn-star, dialog .rn-label')).toEqual([]);
    expect(filters()).toEqual(['Everyone', 'Online', 'Playing', 'With mutual friends']);
    expect(() => byName('Labels')).toThrow();
  });

  it('shows the stars and labels that were saved, and filters by favorites', async () => {
    await save({ favorites: [1, 3], labels: [label('School', [1, 2])] });
    const { errors } = await openList();
    expect(filters()).toContain('Favorites');
    await vi.waitFor(() => expect(['Ann', 'Bob', 'Carl', 'Dora'].map(starred)).toEqual(['false', 'true', 'false', 'true']));
    expect(['Ann', 'Bob', 'Carl', 'Dora'].map(labelOn)).toEqual(['', '', 'School', 'School']);
    expect(star('Dora').getAttribute('aria-label')).toBe('Favorite: Dora');
    // The hint would write the name that streamer mode covers next to it.
    expect(star('Dora').title).toBe('Favorite');
    choose('Filter', 'favorites');
    expect(friendNames()).toEqual(['Bob', 'Dora']);
    expect(textOf($('dialog [role=status].rn-note'))).toBe('2 of 4');
    expect(errors).toEqual([]);
  });

  it('finds friends by their label too', async () => {
    await save({ labels: [label('School', [1, 2]), label('Clan', [3])] });
    await openList();
    await search('schoo');
    expect(friendNames()).toEqual(['Carl', 'Dora']);
    await search('clan');
    expect(friendNames()).toEqual(['Bob']);
    // A label that is given while the list is searched counts at once.
    await save({ labels: [label('Clan', [3, 4])] });
    await vi.waitFor(() => expect(friendNames()).toEqual(['Bob', 'Ann']));
  });

  it('does not search labels that are not shown', async () => {
    await save({ labels: [label('School', [1])] });
    await open();
    await list();
    await search('school');
    expect(names()).toEqual([]);
  });

  it('keeps a row whose star is taken away until something else is chosen, so that it can be put back', async () => {
    await save({ favorites: [3] });
    await openList();
    choose('Filter', 'favorites');
    await vi.waitFor(() => expect(starred('Bob')).toBe('true'));
    star('Bob').focus();
    star('Bob').click();
    await vi.waitFor(() => expect(starred('Bob')).toBe('false'));
    expect(friendNames()).toEqual(['Bob']);
    expect(document.activeElement).toBe(star('Bob'));
    expect((await stored())?.favorites).toEqual([]);
    choose('Sort', 'name');
    expect(friendNames()).toEqual([]);
    choose('Filter', 'all');
    await vi.waitFor(() => expect(starred('Bob')).toBe('false'));
  });

  it('follows the stars and labels of another tab', async () => {
    await openList();
    await save({ favorites: [4] });
    await vi.waitFor(() => expect(starred('Ann')).toBe('true'));
    await save({ labels: [label('Work', [4])] });
    expect(labelOn('Ann')).toBe('Work');
    choose('Filter', 'favorites');
    expect(friendNames()).toEqual(['Ann']);
  });

  it('opens a window in which labels are made and given', async () => {
    const { errors } = await openList();
    byName('Labels').click();
    await vi.waitFor(() => expect($$('dialog')).toHaveLength(2));
    const dialog = front();
    expect(textOf($('h2', dialog))).toBe('Labels');
    expect(textOf($('.rn-note', dialog))).toBe('Labels say who is who, on Home and in your friends list. Only you see them.');
    expect($$('select', dialog)).toHaveLength(0);
    const input = byName<HTMLInputElement>('Name of a new label', dialog);
    expect(document.activeElement).toBe(input);
    input.value = 'School';
    byName('Add', dialog).click();
    expect(textOf($('h3', dialog))).toBe('Friends');
    expect($$('.rn-row-text p', $$('article', dialog)[0]).map(textOf)).toEqual(['@dora']);
    await vi.waitFor(() =>
      expect($$('article img', dialog).map((img) => img.getAttribute('src'))).toContain('https://tr.rbxcdn.com/1'),
    );
    expect($$('option', byName('Label of Dora', dialog)).map(textOf)).toEqual(['No label', 'School']);
    choose('Label of Dora', 'School', dialog);
    expect(textOf($('li.rn-row', dialog))).toBe('School1 friend');
    choose('Label of Ann', 'School', dialog);
    expect(textOf($('li.rn-row', dialog))).toBe('School2 friends');
    await vi.waitFor(async () => expect((await stored())?.labels).toEqual([label('School', [1, 4])]));
    // Its names are those of people, which streamer mode covers.
    expect($$('.rn-people article', dialog)).toHaveLength(4);
    // The rows underneath say it at once.
    expect([labelOn('Dora'), labelOn('Ann'), labelOn('Bob')]).toEqual(['School', 'School', '']);
    byName('Remove the folder School', dialog).click();
    await vi.waitFor(async () => expect((await stored())?.labels).toEqual([]));
    expect([labelOn('Dora'), labelOn('Ann')]).toEqual(['', '']);
    expect(errors).toEqual([]);
  });

  it('keeps what another tab saved while the window is open', async () => {
    await save({ labels: [label('School', [1])] });
    await openList();
    byName('Labels').click();
    await vi.waitFor(() => expect($$('dialog')).toHaveLength(2));
    await save({ labels: [label('School', [1, 2])] });
    choose('Label of Ann', 'School', front());
    await vi.waitFor(async () => expect((await stored())?.labels).toEqual([label('School', [1, 2, 4])]));
  });

  it('keeps to the account that is signed in', async () => {
    await save({ favorites: [1, 2], labels: [label('School', [1])] }, 8);
    await openList();
    expect($$('dialog .rn-label')).toEqual([]);
    expect(['Ann', 'Bob', 'Carl', 'Dora'].map(starred)).toEqual(['false', 'false', 'false', 'false']);
    star('Ann').click();
    await vi.waitFor(async () => expect((await stored())?.favorites).toEqual([4]));
    expect((await stored(8))?.favorites).toEqual([1, 2]);
  });

  it('stops listening when the list is closed', async () => {
    const changes = (chrome.storage.local as unknown as FakeStorage).onChanged;
    signIn(7);
    page(HTML);
    await run('friendList', WHERE, { ...ROUTES, ...PICTURES }, {}, ['favoriteFriends']);
    await vi.waitFor(() => byName('All friends'));
    await settle();
    const before = changes.size;
    byName('All friends').click();
    await vi.waitFor(() => expect(friendNames()).toHaveLength(4));
    expect(changes.size).toBeGreaterThan(before);
    byName('Close', $('dialog')).click();
    await vi.waitFor(() => expect(changes.size).toBe(before));
  });

  it('shows the whole list also when the record of Last online cannot be written', async () => {
    await record({ '7:1': { at: Date.now() - 3 * 3_600_000 } });
    const save = chrome.storage.local.set.bind(chrome.storage.local);
    vi.spyOn(chrome.storage.local, 'set').mockImplementation((values) =>
      'seen' in values ? Promise.reject(new Error('full')) : save(values),
    );
    await open(WHERE, {}, 7, ['lastOnline']);
    await list();
    expect(names()).toEqual(['Bob', 'Carl', 'Dora', 'Ann']);
    // What was saved before still counts, and so does who is there now.
    expect(sides()['Dora']).toContain('Last online 3 hours ago');
    expect(sides()['Carl']).toContain('Tower');
  });

  it('does not pile up listeners while the list is searched', async () => {
    const changes = (chrome.storage.local as unknown as FakeStorage).onChanged;
    await openList();
    const before = changes.size;
    for (const value of ['online', 'all', 'online', 'all']) choose('Filter', value);
    expect(changes.size).toBe(before);
    // The stars that are there now still listen, once they have read what is saved.
    await settle();
    await save({ favorites: [4] });
    await vi.waitFor(() => expect(starred('Ann')).toBe('true'));
  });
});

describe('sorting friends', () => {
  const friend = (displayName: string, friendsSince: number | null, created = friendsSince): Friend => ({
    id: 1,
    name: displayName,
    displayName,
    now: null,
    seen: null,
    insight: friendsSince || created ? { friendsSince, created, mutual: [] } : null,
  });
  const list = [friend('D', null), friend('C', 30, 1), friend('B', 10, 3), friend('A', null), friend('E', 10, 2)];
  const sorted = (sort: Parameters<typeof sortFriends>[1]) =>
    sortFriends(list, sort)
      .map(({ name }) => name)
      .join('');

  it('puts those without a date last in both directions, and goes by name among equals', () => {
    expect(sorted('newest')).toBe('CBEAD');
    expect(sorted('oldest')).toBe('BECAD');
    expect(sorted('account')).toBe('BECAD');
    expect(sorted('name')).toBe('ABCDE');
    expect(sorted('online')).toBe('ABCDE');
  });
});
