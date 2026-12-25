import { describe, expect, it, vi } from 'vitest';
import { createVault, type Folder } from '../../../../src/core/vault.ts';
import { AWAY } from '../../../../src/core/watch.ts';
import { flipFavorite, labelOf } from '../../../../src/features/profiles/favorites.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { friendTile } from '../../../support/friend.ts';
import { status } from '../../../support/roblox.ts';

const HOME = 'https://www.roblox.com/home';
const PROFILE = 'https://www.roblox.com/users/8/profile';
const FRIENDS = 'https://www.roblox.com/users/friends';
const FIND = 'friends /v1/users/7/friends/find';
const STATUSES = 'friends /v1/users/7/friends/statuses';
const PEOPLE = 'users /v1/users';

const NAMES: Record<number, string> = { 4: 'Eve', 5: 'Dee', 6: 'Cal', 8: 'Bob', 9: 'Ann' };
const label = (name: string, ids: number[]): Folder => ({ name, ids, closed: false });
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const save = (entries: Record<string, unknown>) => chrome.storage.local.set(entries);
const stored = async (key: string) => (await chrome.storage.local.get(key))[key];
/** Turns this one off, and leaves the others as off as they are. */
const turnOff = () =>
  createVault(chrome.storage.local).settings.update((saved) => ({ ...saved, favoriteFriends: { on: false } }));

const routes = (extra: Record<string, unknown> = {}) => ({
  [FIND]: { PageItems: [9, 8, 6, 5, 4].map((id) => ({ id })) },
  [PEOPLE]: (call: { body: unknown }) => ({
    data: (call.body as { userIds: number[] }).userIds.map((id) => ({
      id,
      name: `u${id}`,
      displayName: NAMES[id] ?? `User ${id}`,
    })),
  }),
  [STATUSES]: { data: [{ id: 8, status: 'Friends' }] },
  'thumbnails /v1/batch': (call: { body: unknown }) => ({
    data: (call.body as { requestId: string; targetId: number }[]).map(({ requestId, targetId }) => ({
      requestId,
      state: 'Completed',
      imageUrl: `https://tr.rbxcdn.com/${targetId}`,
    })),
  }),
  ...extra,
});

/** A friend on Home. Roblox puts most of them in one more element. */
const tile = (id: number) => `<div class="slot" id="slot${id}">${friendTile(id, NAMES[id] as string)}</div>`;
const home = (...ids: number[]) =>
  `<div class="friend-carousel-container"><div class="friends-carousel-list-container">${ids.map(tile).join('')}</div></div>`;

/** The friends in the row from left to right, without those that made room. */
const row = () =>
  ([...$('.friends-carousel-list-container').children] as HTMLElement[])
    .filter((child) => !child.classList.contains('rn-row-off'))
    .sort((a, b) => Number(a.style.order) - Number(b.style.order))
    .map((child) =>
      textOf(
        child.matches('.rn-friend-tile') ? child : child.querySelector('[data-testid="friends-carousel-tile-labels"] > div'),
      ),
    );
const ours = () => $$('.rn-friend-tile').map(textOf);
/** What stands on the card of a friend: whether there is a star, and the label. */
const marks = (selector: string) => {
  const slot = document.querySelector(`${selector} .rn-friend-marks`);
  return slot ? `${slot.querySelector('svg') ? '*' : ''}${textOf(slot)}` : null;
};

async function openHome(favorites: number[] = [], extra: Record<string, unknown> = {}, ids = [9, 8, 6, 5]) {
  signIn(7);
  if (favorites.length > 0) await save({ favorites });
  page(home(...ids));
  const running = await run('favoriteFriends', HOME, routes(extra));
  await settle();
  return running;
}

/**
 * A browser tells what listens to a signal before it ends the signals that follow
 * that one. The made-up browser does it the other way round.
 */
function signalsLikeABrowser(): void {
  vi.spyOn(AbortSignal, 'any').mockImplementation((signals) => {
    const following = new AbortController();
    for (const signal of signals) {
      if (signal.aborted) following.abort();
      else signal.addEventListener('abort', () => queueMicrotask(() => following.abort()));
    }
    return following.signal;
  });
}

describe('favorite friends on Home', () => {
  it('come first, also those that Roblox leaves out, and as many others make room', async () => {
    const { errors, roblox } = await openHome([6, 4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    expect(row()).toEqual(['Cal', 'Eve', 'Ann', 'Bob']);
    expect($('#slot5').classList.contains('rn-row-off')).toBe(true);
    expect($$('.slot').map((slot) => (slot as HTMLElement).style.order)).toEqual(['', '', '-1', '']);
    const added = $<HTMLAnchorElement>('.rn-friend-tile');
    expect(added.getAttribute('href')).toBe('/users/4/profile');
    expect(added.querySelector('svg')).not.toBeNull();
    await vi.waitFor(() => expect(added.querySelector('img')?.getAttribute('src')).toBe('https://tr.rbxcdn.com/4'));
    // Only those who are still friends are asked about.
    expect(roblox.to(PEOPLE).map((call) => call.body)).toEqual([{ userIds: [6, 4], excludeBannedUsers: false }]);
    expect(errors).toEqual([]);
  });

  it('hides nobody when every favorite is in the row already', async () => {
    await openHome([5, 8]);
    await vi.waitFor(() => expect(row()).toEqual(['Bob', 'Dee', 'Ann', 'Cal']));
    expect(ours()).toEqual([]);
    expect($$('.rn-row-off')).toEqual([]);
  });

  it('marks them with a star, and whoever has a label with that', async () => {
    await save({ labels: [label('School', [8, 6])] });
    await openHome([6]);
    await vi.waitFor(() => expect(marks('#slot6')).toBe('*School'));
    expect(marks('#slot8')).toBe('School');
    expect(marks('#slot9')).toBe('');
    expect($('#slot6 .rn-friend-marks').parentElement?.dataset['testid']).toBe('friends-carousel-tile-labels');
  });

  it('asks Roblox nothing while there are no favorites', async () => {
    await save({ labels: [label('School', [8])] });
    const { roblox, errors } = await openHome();
    expect(marks('#slot8')).toBe('School');
    expect(roblox.calls).toEqual([]);
    expect(row()).toEqual(['Ann', 'Bob', 'Cal', 'Dee']);
    expect(errors).toEqual([]);
  });

  it('leaves out somebody who is no friend any more', async () => {
    const { roblox } = await openHome([3, 4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    expect(roblox.to(PEOPLE).map((call) => call.body)).toEqual([{ userIds: [4], excludeBannedUsers: false }]);
  });

  it.each([
    ['the friends cannot be had', { [FIND]: status(500) }],
    ['the friends list is refused', { [FIND]: status(403) }],
    ['the names cannot be had', { [PEOPLE]: status(500) }],
    ['there are no friends', { [FIND]: { PageItems: [] } }],
  ])('adds nobody when %s, and still orders the row', async (_, extra) => {
    const { errors } = await openHome([4, 6], extra);
    await vi.waitFor(() => expect(row()).toEqual(['Cal', 'Ann', 'Bob', 'Dee']));
    await settle();
    expect(ours()).toEqual([]);
    expect($$('.rn-row-off')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('follows the stars and labels of another tab', async () => {
    await openHome([4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    await save({ favorites: [4, 8] });
    await vi.waitFor(() => expect(row()).toEqual(['Bob', 'Eve', 'Ann', 'Cal']));
    expect(marks('#slot8')).toBe('*');
    await save({ favorites: [8], labels: [label('Work', [9])] });
    await vi.waitFor(() => expect(row()).toEqual(['Bob', 'Ann', 'Cal', 'Dee']));
    expect(ours()).toEqual([]);
    expect($$('.rn-row-off')).toEqual([]);
    expect(marks('#slot9')).toBe('Work');
  });

  it('shows a friend who becomes a favorite after having made room', async () => {
    await openHome([4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    expect($('#slot5').classList.contains('rn-row-off')).toBe(true);
    await save({ favorites: [4, 5] });
    await vi.waitFor(() => expect(marks('#slot5')).toBe('*'));
    expect(row()).toContain('Dee');
  });

  it('looks up a favorite that is added later, also when there was none at the start', async () => {
    const { roblox, errors } = await openHome();
    expect(roblox.calls).toEqual([]);
    await save({ favorites: [4] });
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    expect(row()).toEqual(['Eve', 'Ann', 'Bob', 'Cal']);
    await save({ favorites: [3, 4] });
    await settle();
    // Somebody who is no friend is not asked about and not shown, and nobody is asked about twice.
    expect(ours()).toEqual(['Eve']);
    expect(roblox.to(PEOPLE).map((call) => call.body)).toEqual([{ userIds: [4], excludeBannedUsers: false }]);
    expect(errors).toEqual([]);
  });

  it('asks again at the next change when a favorite could not be looked up', async () => {
    const { roblox } = await openHome([4], { [PEOPLE]: status(400) });
    await vi.waitFor(() => expect(roblox.to(PEOPLE)).toHaveLength(1));
    await settle();
    expect(ours()).toEqual([]);
    roblox.routes[PEOPLE] = { data: [{ id: 4, name: 'eve', displayName: 'Eve' }] };
    await save({ labels: [label('x', [])] });
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
  });

  it('makes room among those that are still in the row', async () => {
    await openHome([4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    $('#slot5').remove();
    await save({ labels: [label('x', [])] });
    await vi.waitFor(() => expect($('#slot6').classList.contains('rn-row-off')).toBe(true));
    expect(row()).toEqual(['Eve', 'Ann', 'Bob']);
  });

  it('takes its own tile back when Roblox shows that friend after all, and marks a friend who is drawn late', async () => {
    await openHome([4, 9]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    $('.friends-carousel-list-container').insertAdjacentHTML('beforeend', friendTile(4, 'Eve'));
    await vi.waitFor(() => expect(ours()).toEqual([]));
    expect($$('.rn-row-off')).toEqual([]);
    const late = '.friends-carousel-list-container > .friends-carousel-tile';
    await vi.waitFor(() => expect(marks(late)).toBe('*'));
    expect($(late).style.order).toBe('-1');
  });

  it('also works when a friend stands in the row without an element around it', async () => {
    signIn(7);
    await save({ favorites: [6] });
    page(
      `<div class="friends-carousel-list-container">${friendTile(9, 'Ann')}${friendTile(6, 'Cal')}</div>` +
        // Another row, further down. Its friends stay where they are.
        `<div class="friends-carousel-list-container"><div id="other">${friendTile(6, 'Cal')}</div></div>`,
    );
    const { errors } = await run('favoriteFriends', HOME, routes());
    await settle();
    const [first, second] = $$('.friends-carousel-list-container > .friends-carousel-tile');
    expect([first?.style.order, second?.style.order]).toEqual(['', '-1']);
    expect($('#other').style.order).toBe('');
    expect(errors).toEqual([]);
  });

  it('never leaves a mark on a card that Roblox gives to somebody else', async () => {
    await save({ labels: [label('School', [8])] });
    await openHome([6], {}, [6, 8]);
    await vi.waitFor(() => expect(marks('#slot6')).toBe('*'));
    for (const link of $$('#slot6 a')) link.setAttribute('href', '/users/9/profile');
    await vi.waitFor(() => expect(marks('#slot6')).toBe(''));
    expect($$('#slot6 .rn-friend-marks')).toHaveLength(1);
    // Ann is no favorite, so Cal gets a tile of ours, and Ann's card stays where Roblox has it.
    await vi.waitFor(() => expect(ours()).toEqual(['Cal']));
    expect($('#slot6').style.order).toBe('');
    for (const link of $$('#slot8 a')) link.setAttribute('href', '/users/6/profile');
    await vi.waitFor(() => expect(marks('#slot8')).toBe('*'));
    expect(ours()).toEqual([]);
    expect($('#slot8').style.order).toBe('-1');
  });

  it('forgets a card that has left the page for good', async () => {
    await openHome([6]);
    await vi.waitFor(() => expect($('#slot6').style.order).toBe('-1'));
    const gone = $('#slot6');
    gone.remove();
    await settle();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + AWAY);
    page('<p></p>');
    await settle();
    // With its card gone, Cal is one of those that Roblox leaves out.
    await save({ labels: [label('x', [])] });
    await vi.waitFor(() => expect(ours()).toEqual(['Cal']));
  });

  it('puts everything back when turned off', async () => {
    signalsLikeABrowser();
    await openHome([6, 4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    await turnOff();
    expect($$('.rn, .rn-friend-tile, .rn-friend-marks, .rn-row-off')).toEqual([]);
    expect($$('.slot').map((slot) => (slot as HTMLElement).style.order)).toEqual(['', '', '', '']);
    await save({ favorites: [5] });
    await settle();
    expect(row()).toEqual(['Ann', 'Bob', 'Cal', 'Dee']);
  });

  it('adds nobody when it is turned off while the names are on their way', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { errors, roblox } = await openHome([4], { [PEOPLE]: () => new Promise((resolve) => (late = resolve)) });
    await vi.waitFor(() => expect(roblox.to(PEOPLE)).toHaveLength(1));
    await turnOff();
    late({ data: [{ id: 4, name: 'eve', displayName: 'Eve' }] });
    await settle();
    expect($$('.rn, .rn-row-off')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('does nothing when it is turned off while it reads what was saved', async () => {
    signIn(7);
    await save({ favorites: [6] });
    const { vault, roblox, errors } = await run('favoriteFriends', HOME, routes());
    let answer: (list: number[]) => void = () => undefined;
    const read = vi.spyOn(vault.favorites, 'get').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    page(home(6));
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    await turnOff();
    answer([6]);
    await settle();
    expect($$('.rn')).toEqual([]);
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('does nothing when nobody is signed in', async () => {
    await save({ favorites: [6] });
    page(home(9, 6));
    const { roblox, errors } = await run('favoriteFriends', HOME, routes());
    await settle();
    expect($$('.rn')).toEqual([]);
    expect($('#slot6').style.order).toBe('');
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });
});

describe('favorite friends in the friends list of Roblox', () => {
  const card = (id: number, caption = '<div class="avatar-card-caption"></div>') =>
    `<li class="avatar-card" id="${id}">${caption}</li>`;

  async function open(html: string) {
    signIn(7);
    await save({ favorites: [8], labels: [label('School', [9])] });
    page(`<ul>${html}</ul>`);
    const running = await run('favoriteFriends', FRIENDS, routes());
    await settle();
    return running;
  }

  it('marks the cards, and follows them to the next page of the list', async () => {
    const { roblox, errors } = await open(card(8) + card(9) + card(6) + card(5, ''));
    expect([marks('[id="8"]'), marks('[id="9"]'), marks('[id="6"]'), marks('[id="5"]')]).toEqual(['*', 'School', '', null]);
    const reused = $('[id="8"]');
    reused.id = '9';
    await settle();
    expect(textOf(reused.querySelector('.rn-friend-marks'))).toBe('School');
    expect(reused.querySelectorAll('.rn-friend-marks')).toHaveLength(1);
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('takes the marks away when turned off', async () => {
    await open(card(8));
    await turnOff();
    expect($$('.rn')).toEqual([]);
  });
});

describe('favorite friends on a profile', () => {
  const HEADER = '<div class="user-profile-header"><h1>Bob</h1></div>';
  const star = () => $<HTMLButtonElement>('.user-profile-header .rn-star');
  const tag = () => textOf(document.querySelector('.user-profile-header .rn-label'));

  async function open(extra: Record<string, unknown> = {}, where = PROFILE) {
    signIn(7);
    page(HEADER);
    const running = await run('favoriteFriends', where, routes(extra));
    await settle();
    return running;
  }

  it('has a star for a friend, which is remembered', async () => {
    const { roblox, errors } = await open();
    expect(textOf(star())).toBe('Favorite');
    expect(star().getAttribute('aria-pressed')).toBe('false');
    expect(star().closest('.rn-group')?.parentElement?.className).toContain('rn-shelf');
    expect(roblox.to(STATUSES)[0]?.url.searchParams.get('userIds')).toBe('8');
    star().focus();
    star().click();
    await vi.waitFor(() => expect(star().getAttribute('aria-pressed')).toBe('true'));
    expect(document.activeElement).toBe(star());
    expect(await stored('favorites')).toEqual([8]);
    star().click();
    await vi.waitFor(() => expect(star().getAttribute('aria-pressed')).toBe('false'));
    expect(await stored('favorites')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('shows what was saved, and what another tab changes, without taking the keyboard', async () => {
    await save({ favorites: [8], labels: [label('School', [8])] });
    await open();
    expect([star().getAttribute('aria-pressed'), tag()]).toEqual(['true', 'School']);
    await save({ favorites: [], labels: [label('Work', [8])] });
    expect([star().getAttribute('aria-pressed'), tag()]).toEqual(['false', 'Work']);
    expect(document.activeElement).toBe(document.body);
    await save({ labels: [] });
    expect(tag()).toBe('');
  });

  it.each([
    ['somebody who is no friend', { [STATUSES]: { data: [{ id: 8, status: 'NotFriends' }] } }],
    ['somebody Roblox says nothing about', { [STATUSES]: status(500) }],
    ['somebody who may not be asked about', { [STATUSES]: status(403) }],
  ])('has none for %s', async (_, extra) => {
    const { errors } = await open(extra);
    await vi.waitFor(() => expect($$('.rn')).toEqual([]));
    expect(errors).toEqual([]);
  });

  it('has none on your own profile', async () => {
    const { roblox } = await open({}, 'https://www.roblox.com/users/7/profile');
    expect($$('.rn')).toEqual([]);
    expect(roblox.calls).toEqual([]);
  });

  it('adds nothing when it is turned off while Roblox is asked', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { errors, roblox } = await open({ [STATUSES]: () => new Promise((resolve) => (late = resolve)) });
    await vi.waitFor(() => expect(roblox.to(STATUSES)).toHaveLength(1));
    await turnOff();
    late({ data: [{ id: 8, status: 'Friends' }] });
    await settle();
    expect($$('.rn')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('is removed when turned off', async () => {
    await open();
    await turnOff();
    expect($$('.rn')).toEqual([]);
    expect(textOf($('.user-profile-header'))).toBe('Bob');
    expect(() => byName('Favorite')).toThrow();
  });
});

describe('labels', () => {
  const labels = Array.from({ length: 8 }, (_, index) => label(`L${index}`, [index + 1]));

  it('says the first one that somebody has, in its color, and starts over after six', () => {
    const read = (id: number) => {
      const element = labelOf([...labels, label('later', [1])], id);
      return element && [element.textContent, element.dataset['color']];
    };
    expect(read(1)).toEqual(['L0', '0']);
    expect(read(6)).toEqual(['L5', '5']);
    expect(read(7)).toEqual(['L6', '0']);
    expect(read(99)).toBeNull();
    expect(labelOf([], 1)).toBeNull();
  });

  it('keeps every favorite when several are chosen at once, the newest first', async () => {
    const { vault } = await run('favoriteFriends', HOME);
    await Promise.all([flipFavorite(vault, 1), flipFavorite(vault, 2), flipFavorite(vault, 3)]);
    expect(await stored('favorites')).toEqual([3, 2, 1]);
    expect(await flipFavorite(vault, 2)).toEqual([3, 1]);
    expect(await stored('favorites')).toEqual([3, 1]);
  });

  it('takes the newest favorite also when there is no more room', async () => {
    const { vault } = await run('favoriteFriends', HOME);
    await save({ favorites: Array.from({ length: 1000 }, (_, index) => index + 1) });
    await flipFavorite(vault, 5000);
    const kept = (await stored('favorites')) as number[];
    expect([kept.length, kept[0], kept.at(-1)]).toEqual([1000, 5000, 999]);
  });
});
