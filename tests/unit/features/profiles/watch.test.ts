import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moment } from '../../../../src/core/format.ts';
import { compare, type Snapshot } from '../../../../src/features/profiles/watch.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const FRIENDS_PAGE = 'https://www.roblox.com/users/friends';
const HOME = 'https://www.roblox.com/home';
const LIST = 'friends /v1/users/7/friends/find';
const NAMES = 'users /v1/users';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const HTML = '<div id="friends-web-app"><div class="container-header"><h1 class="friends-title">Friends</h1></div></div>';

const find = (...ids: number[]) => ({ PageItems: ids.map((id) => ({ id })), NextCursor: null });
const names = ({ body }: { body: { userIds: number[] } }) => ({
  data: body.userIds.map((id) => ({ id, name: `user${id}` })),
});
const snapshot = (ids: number[], changes: Snapshot['changes'] = [], userId = 7): Snapshot => ({
  userId,
  at: NOW - 3_600_000,
  named: true,
  friends: ids.map((id) => ({ id, name: `old${id}` })),
  changes,
});

const rows = () =>
  $$('.rn-friend-changes article').map((row) => [
    textOf($('a', row)),
    textOf(row.querySelector('.rn-pill')),
    textOf($('p', row)),
  ]);
const empty = () => textOf(document.querySelector('.rn-friend-changes .rn-empty'));
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

async function open(ids: unknown, before: Snapshot | null = null, where = FRIENDS_PAGE, routes = {}) {
  signIn();
  if (before) await chrome.storage.local.set({ friends: [before] });
  page(HTML);
  return run('friendWatch', where, { [LIST]: ids, [NAMES]: names, ...routes });
}

const panelShown = () => vi.waitFor(() => expect($$('.rn-friend-changes')).toHaveLength(1));

describe('compare', () => {
  const known = new Map([
    [1, 'one'],
    [3, 'three'],
  ]);

  it('has nothing to report at the first look', () => {
    expect(compare(null, 7, [1, 2], known, 100)).toEqual({
      userId: 7,
      at: 100,
      named: true,
      friends: [
        { id: 1, name: 'one' },
        { id: 2, name: '2' },
      ],
      changes: [],
    });
  });

  it('notes who is gone and who is new, ahead of older changes', () => {
    const older = { id: 9, name: 'nine', gone: false, at: 1 };
    expect(compare(snapshot([1, 2], [older]), 7, [2, 3, 4], known, 100)).toEqual({
      userId: 7,
      at: 100,
      named: true,
      friends: [
        { id: 2, name: 'old2' },
        { id: 3, name: 'three' },
        { id: 4, name: '4' },
      ],
      changes: [
        { id: 1, name: 'old1', gone: true, at: 100 },
        { id: 3, name: 'three', gone: false, at: 100 },
        { id: 4, name: '4', gone: false, at: 100 },
        older,
      ],
    });
  });

  it('notes who took another name', () => {
    const now = new Map([
      [1, 'fresh'],
      [2, 'old2'],
      [3, 'three'],
    ]);
    const before = snapshot([1, 2]);
    expect(compare(before, 7, [1, 2], now, 100).changes).toEqual([{ id: 1, name: 'fresh', was: 'old1', gone: false, at: 100 }]);
  });

  it('takes no number for a name that somebody had', () => {
    const before = { ...snapshot([]), friends: [{ id: 1, name: '1' }] };
    const after = compare(before, 7, [1], known, 100);
    expect(after.changes).toEqual([]);
    expect(after.friends).toEqual([{ id: 1, name: 'one' }]);
  });

  it('keeps the 200 newest changes', () => {
    const old = Array.from({ length: 200 }, (_, index) => ({ id: index + 100, name: 'x', gone: true, at: 1 }));
    const { changes } = compare(snapshot([], old), 7, [1], known, 100);
    expect(changes).toHaveLength(200);
    expect([changes[0]?.id, changes[1]?.id, changes.at(-1)?.id]).toEqual([1, 100, 298]);
  });
});

it('does not take names from before 0.3.0, which were never looked up again, for new ones', () => {
  const before = { ...snapshot([1, 2]), named: false };
  const after = compare(before, 7, [1, 2], new Map([[1, 'fresh']]), 100);
  expect([after.changes, after.friends[0]?.name, after.named]).toEqual([[], 'fresh', true]);
});

describe('friend watch', () => {
  it('saves the list at the first visit and says that nothing has changed', async () => {
    const { vault, errors } = await open(find(1, 2));
    await panelShown();
    expect(empty()).toBe('Nothing has changed yet. From now on, changes show up here when you visit.');
    expect(textOf($('.rn-friend-changes h2'))).toBe('Changes in your friends list');
    // After the title, in the column that the button of All friends shares.
    expect($('h1').nextElementSibling).toBe($('.rn-friend-changes').parentElement);
    expect($('.rn-friend-changes').parentElement?.className).toContain('rn-friends-top');
    expect($('.rn-friend-changes').style.order).toBe('2');
    expect((await vault.friends.get())[0]).toEqual({
      userId: 7,
      at: NOW,
      named: true,
      friends: [
        { id: 1, name: 'user1' },
        { id: 2, name: 'user2' },
      ],
      changes: [],
    });
    expect(errors).toEqual([]);
  });

  it('shows who left and who joined, and asks for all names', async () => {
    const earlier = { id: 9, name: 'nine', gone: false, at: NOW - 86_400_000 };
    const { vault, roblox } = await open(find(2, 3), snapshot([1, 2], [earlier]), FRIENDS_PAGE, {
      // Whoever Roblox leaves out keeps the name that is known.
      [NAMES]: ({ body }: { body: { userIds: number[] } }) => ({ data: names({ body }).data.filter(({ id }) => id !== 2) }),
    });
    await panelShown();
    expect(rows()).toEqual([
      ['@old1', 'No longer friends', 'just now'],
      ['@user3', 'New friend', 'just now'],
      ['@nine', 'New friend', 'yesterday'],
    ]);
    expect($('.rn-friend-changes a').getAttribute('href')).toBe('/users/1/profile');
    expect($('.rn-friend-changes p').title).toBe(moment(NOW));
    expect(roblox.to(NAMES)[0]?.body).toEqual({ userIds: [2, 3], excludeBannedUsers: false });
    expect((await vault.friends.get())[0]?.friends).toEqual([
      { id: 2, name: 'old2' },
      { id: 3, name: 'user3' },
    ]);
  });

  it('shows who has another name now, also in what was saved', async () => {
    const earlier = { id: 3, name: 'newer', was: 'older', gone: false, at: NOW - 86_400_000 };
    const { vault } = await open(find(2, 3), {
      userId: 7,
      at: 1,
      named: true,
      friends: [
        { id: 2, name: 'before' },
        { id: 3, name: 'user3' },
      ],
      changes: [earlier],
    });
    await panelShown();
    expect(rows()).toEqual([
      ['@before is now @user2', '', 'just now'],
      ['@older is now @newer', '', 'yesterday'],
    ]);
    expect($('.rn-friend-changes a').className).toBe('rn-renamed');
    expect($('.rn-friend-changes a').getAttribute('href')).toBe('/users/2/profile');
    expect((await vault.friends.get())[0]).toMatchObject({
      friends: [
        { id: 2, name: 'user2' },
        { id: 3, name: 'user3' },
      ],
      changes: [{ id: 2, name: 'user2', was: 'before', gone: false, at: NOW }, earlier],
    });
  });

  it('shows six changes at first and keeps hostile names as text', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    const changes = Array.from({ length: 7 }, (_, index) => ({ id: index + 1, name: hostile, gone: true, at: NOW }));
    await open(find(50), { userId: 7, at: 1, named: true, friends: [{ id: 50, name: 'user50' }], changes });
    await panelShown();
    expect(rows()).toHaveLength(6);
    expect(rows()[0]?.[0]).toBe(`@${hostile}`);
    // Only the pictures of the people, none from a name.
    expect($$('.rn-friend-changes article img[src="x"]')).toHaveLength(0);
    expect($$('.rn-friend-changes .rn-picture-round')).toHaveLength(6);
    byName('Show more').click();
    expect(rows()).toHaveLength(7);
  });

  it('follows the list over several pages', async () => {
    const { vault, roblox } = await open(({ url }: { url: URL }) =>
      url.searchParams.get('cursor') ? find(2) : { PageItems: [{ id: 1 }], NextCursor: 'more' },
    );
    await panelShown();
    expect(roblox.to(LIST)).toHaveLength(2);
    expect((await vault.friends.get())[0]?.friends.map((friend) => friend.id)).toEqual([1, 2]);
  });

  it('only keeps the list up to date on the home page', async () => {
    const { vault } = await open(find(2), snapshot([1]), HOME);
    await vi.waitFor(async () => expect((await vault.friends.get())[0]?.changes).toHaveLength(2));
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });

  it('takes an empty list after a full one for an outage', async () => {
    const before = snapshot([1, 2]);
    const { vault, roblox, errors } = await open(find(), before);
    await vi.waitFor(() => expect(roblox.to(LIST)).toHaveLength(1));
    await settle();
    expect(await vault.friends.get()).toEqual([before]);
    expect(roblox.to(NAMES)).toHaveLength(0);
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('believes that the only friend left', async () => {
    const { vault } = await open(find(), snapshot([1]));
    await panelShown();
    expect(rows()).toEqual([['@old1', 'No longer friends', 'just now']]);
    expect((await vault.friends.get())[0]?.friends).toEqual([]);
  });

  it('keeps a list for each account that is used in this browser', async () => {
    const theirs = snapshot([1, 2], [{ id: 3, name: 'x', gone: true, at: 1 }], 8);
    const { vault } = await open(find(), theirs);
    await panelShown();
    expect(rows()).toEqual([]);
    expect(await vault.friends.get()).toEqual([{ userId: 7, at: NOW, named: true, friends: [], changes: [] }, theirs]);
  });

  it('does not read the list again on every visit to Home', async () => {
    const recent = { ...snapshot([1]), at: NOW - 60_000 };
    const { vault, roblox } = await open(find(2), recent, HOME);
    await settle();
    expect(roblox.calls).toHaveLength(0);
    expect(await vault.friends.get()).toEqual([recent]);
  });

  it('always reads it on the friends page', async () => {
    await open(find(2), { ...snapshot([1]), at: NOW - 60_000 }, 'https://www.roblox.com/users/7/friends');
    await panelShown();
    expect(rows()).toHaveLength(2);
  });

  it('shows nothing of yours on the friends page of someone else', async () => {
    const { roblox } = await open(find(2), snapshot([1]), 'https://www.roblox.com/users/8/friends');
    await settle();
    expect(roblox.calls).toHaveLength(0);
    expect($$('.rn')).toHaveLength(0);
  });

  it('asks nothing for a visitor who is signed out', async () => {
    page(HTML);
    const { roblox } = await run('friendWatch', FRIENDS_PAGE, { [LIST]: find(1) });
    await settle();
    expect(roblox.calls).toHaveLength(0);
    expect($$('.rn')).toHaveLength(0);
  });

  it.each([
    ['one friend cannot be read', { PageItems: [{ id: 1 }, { id: 'x' }], NextCursor: null }, 'shape'],
    ['Roblox fails', status(500), 'server'],
    ['the session ran out', status(401), 'signedOut'],
  ])('changes nothing when %s', async (_, answer, kind) => {
    const before = snapshot([1, 2]);
    const { vault, errors } = await open(answer, before);
    await vi.waitFor(() => expect(errors).toMatchObject([{ kind }]));
    expect(await vault.friends.get()).toEqual([before]);
    expect($$('.rn')).toHaveLength(0);
  });

  it('changes nothing when the new names cannot be read', async () => {
    const before = snapshot([1]);
    const { vault, errors } = await open(find(1, 2), before, FRIENDS_PAGE, { [NAMES]: status(500) });
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(await vault.friends.get()).toEqual([before]);
  });

  it('saves nothing when the page is left during the request', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { vault, roblox, stop, errors } = await open(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    await vi.waitFor(() => expect(roblox.to(LIST)).toHaveLength(1));
    stop();
    answer(find(1));
    await settle();
    expect(await vault.friends.get()).toEqual([]);
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('shows what changed also when it cannot be saved', async () => {
    await chrome.storage.local.set({ friends: [snapshot([1, 2])] });
    const write = chrome.storage.local.set.bind(chrome.storage.local);
    vi.spyOn(chrome.storage.local, 'set').mockImplementation((values) =>
      'friends' in values ? Promise.reject(new Error('full')) : write(values),
    );
    const { errors } = await open(find(1, 3));
    await panelShown();
    expect(rows().map(([name, what]) => [name, what])).toEqual([
      ['@old2', 'No longer friends'],
      ['@user3', 'New friend'],
      ['@old1 is now @user1', ''],
    ]);
    expect(errors).toEqual([]);
  });

  it('takes the panel away when turned off', async () => {
    const { vault } = await open(find(1));
    await panelShown();
    await vault.settings.update((saved) => ({ ...saved, friendWatch: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
  });
});
