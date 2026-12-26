import { describe, expect, it, vi } from 'vitest';
import { createVault, type Folder } from '../../../../src/core/vault.ts';
import { AWAY } from '../../../../src/core/watch.ts';
import { circleOf, editLabels, labelOf, star as starOf } from '../../../../src/features/profiles/favorites.ts';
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
type Circles = Record<string, { favorites: number[]; labels: Folder[] }>;
const stored = async () => ((await chrome.storage.local.get('circles'))['circles'] ?? {}) as Circles;
/** What one account keeps. */
const mine = async (me = 7) => (await stored())[me];
/** Writes a part of what one account keeps, as another tab would. */
async function keep(part: { favorites?: number[]; labels?: Folder[] }, me = 7): Promise<void> {
  const all = await stored();
  await save({ circles: { ...all, [me]: { favorites: [], labels: [], ...all[me], ...part } } });
}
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
    .map((child) => textOf(child.querySelector('[data-testid="friends-carousel-tile-labels"] > :is(div, span:not(.rn))')));
const ours = () => $$('.rn-friend-tile').map(textOf);
/** What stands on the card of a friend: whether there is a star, and the label. */
const marks = (selector: string) => {
  const slot = document.querySelector(`${selector} .rn-friend-marks`);
  return slot ? `${slot.querySelector('svg') ? '*' : ''}${textOf(slot)}` : null;
};

async function openHome(favorites: number[] = [], extra: Record<string, unknown> = {}, ids = [9, 8, 6, 5]) {
  signIn(7);
  if (favorites.length > 0) await keep({ favorites });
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

describe('the way to new friends', () => {
  const ADD = '<div id="add"><a class="friends-carousel-tile"><i class="add-friends-icon-container"></i></a></div>';

  it('stays in front of the favorites, for as long as there are any', async () => {
    signIn(7);
    await keep({ favorites: [6] });
    page(home(9, 8, 6, 5));
    $('.friends-carousel-list-container').insertAdjacentHTML('afterbegin', ADD);
    const order = () => $('#add').style.order;
    await run('favoriteFriends', HOME, routes());
    await vi.waitFor(() => expect(order()).toBe('-2000'));
    await keep({ favorites: [] });
    await vi.waitFor(() => expect(order()).toBe(''));
    await keep({ favorites: [8] });
    await vi.waitFor(() => expect(order()).toBe('-2000'));
    await turnOff();
    expect(order()).toBe('');
  });
});

describe('favorite friends on Home', () => {
  it('come first, also those that Roblox leaves out, and as many others make room', async () => {
    const { errors, roblox } = await openHome([6, 4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    expect(row()).toEqual(['Cal', 'Eve', 'Ann', 'Bob']);
    expect($('#slot5').classList.contains('rn-row-off')).toBe(true);
    // Cal was chosen after Eve, so Cal comes first.
    expect($$('.slot').map((slot) => (slot as HTMLElement).style.order)).toEqual(['', '', '-2', '']);
    const added = $('.rn-friend-tile');
    // It is built like the ones of Roblox, with one of its two links for the keyboard.
    expect([added.localName, added.style.order]).toEqual(['div', '-1']);
    expect(added.classList.contains('friends-carousel-tile')).toBe(true);
    expect($$('a', added).map((link) => [link.getAttribute('href'), link.getAttribute('aria-hidden'), link.tabIndex])).toEqual([
      ['/users/4/profile', 'true', -1],
      ['/users/4/profile', null, 0],
    ]);
    await vi.waitFor(() => expect(marks('.rn-friend-tile')).toBe('*'));
    await vi.waitFor(() => expect(added.querySelector('img')?.getAttribute('src')).toBe('https://tr.rbxcdn.com/4'));
    // Only those who are still friends are asked about.
    expect(roblox.to(PEOPLE).map((call) => call.body)).toEqual([{ userIds: [6, 4], excludeBannedUsers: false }]);
    expect(errors).toEqual([]);
  });

  it('hides nobody when every favorite is in the row already', async () => {
    await openHome([5, 8]);
    await vi.waitFor(() => expect(row()).toEqual(['Dee', 'Bob', 'Ann', 'Cal']));
    expect(ours()).toEqual([]);
    expect($$('.rn-row-off')).toEqual([]);
  });

  it('marks them with a star, and whoever has a label with that', async () => {
    await keep({ labels: [label('School', [8, 6])] });
    await openHome([6]);
    await vi.waitFor(() => expect(marks('#slot6')).toBe('*School'));
    expect(marks('#slot8')).toBe('School');
    expect(marks('#slot9')).toBe('');
    expect($('#slot6 .rn-friend-marks').parentElement?.dataset['testid']).toBe('friends-carousel-tile-labels');
  });

  it('asks Roblox nothing while there are no favorites', async () => {
    await keep({ labels: [label('School', [8])] });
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
    await keep({ favorites: [8, 4] });
    await vi.waitFor(() => expect(row()).toEqual(['Bob', 'Eve', 'Ann', 'Cal']));
    expect(marks('#slot8')).toBe('*');
    await keep({ favorites: [8], labels: [label('Work', [9])] });
    await vi.waitFor(() => expect(row()).toEqual(['Bob', 'Ann', 'Cal', 'Dee']));
    expect(ours()).toEqual([]);
    expect($$('.rn-row-off')).toEqual([]);
    expect(marks('#slot9')).toBe('Work');
  });

  it('shows a friend who becomes a favorite after having made room', async () => {
    await openHome([4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    expect($('#slot5').classList.contains('rn-row-off')).toBe(true);
    await keep({ favorites: [4, 5] });
    await vi.waitFor(() => expect(marks('#slot5')).toBe('*'));
    expect(row()).toContain('Dee');
  });

  it('looks up a favorite that is added later, also when there was none at the start', async () => {
    const { roblox, errors } = await openHome();
    expect(roblox.calls).toEqual([]);
    await keep({ favorites: [4] });
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    expect(row()).toEqual(['Eve', 'Ann', 'Bob', 'Cal']);
    await keep({ favorites: [3, 4] });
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
    await keep({ labels: [label('x', [])] });
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
  });

  it('makes room anew as soon as Roblox takes tiles out of the row, as in a window that gets narrower', async () => {
    await openHome([4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    $('#slot5').remove();
    await vi.waitFor(() => expect($('#slot6').classList.contains('rn-row-off')).toBe(true));
    expect(row()).toEqual(['Eve', 'Ann', 'Bob']);
  });

  it('takes no more extra favorites than there are other tiles, those that were chosen last', async () => {
    const { errors } = await openHome([6, 4, 5], {}, [9, 8]);
    await vi.waitFor(() => expect(row()).toEqual(['Cal', 'Eve']));
    expect(ours()).toEqual(['Cal', 'Eve']);
    // With less room in the row, fewer of them.
    $('#slot9').remove();
    await vi.waitFor(() => expect(ours()).toEqual(['Cal']));
    expect(row()).toEqual(['Cal']);
    expect(errors).toEqual([]);
  });

  it('keeps them in the order in which they were chosen, whether Roblox has them or not', async () => {
    await openHome([8, 4, 9]);
    await vi.waitFor(() => expect(row()).toEqual(['Bob', 'Eve', 'Ann', 'Cal']));
  });

  it('also finds the row while there is room left in it', async () => {
    signIn(7);
    await keep({ favorites: [6, 4] });
    page(
      `<div class="friends-carousel-list-container-not-full">${friendTile(9, 'Ann')}${friendTile(8, 'Bob')}${friendTile(6, 'Cal')}</div>`,
    );
    await run('favoriteFriends', HOME, routes());
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    expect($$('.friends-carousel-list-container-not-full > .friends-carousel-tile').map((tile) => tile.style.order)).toEqual([
      '',
      '',
      '-2',
      '-1',
    ]);
  });

  it('waits for Roblox to draw the row, and follows when it draws a new one', async () => {
    signIn(7);
    await keep({ favorites: [4] });
    const { roblox, errors } = await run('favoriteFriends', HOME, routes());
    await vi.waitFor(() => expect(roblox.to(PEOPLE)).toHaveLength(1));
    await settle();
    expect($$('.rn')).toEqual([]);
    page(home(9, 8));
    await vi.waitFor(() => expect(row()).toEqual(['Eve', 'Ann']));
    $('.friend-carousel-container').remove();
    page(home(6, 5));
    await vi.waitFor(() => expect(row()).toEqual(['Eve', 'Cal']));
    expect(ours()).toEqual(['Eve']);
    expect(roblox.to(PEOPLE)).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('says on its own tiles what is said on those of Roblox: the label, and when they were last online', async () => {
    const now = Date.now();
    await save({
      seen: { userId: 7, at: now, asked: now, people: { '7:4': { at: now - 3 * 3_600_000, game: null, placeId: null } } },
    });
    await keep({ labels: [label('School', [4])] });
    signIn(7);
    await keep({ favorites: [4] });
    page(home(9, 8));
    await run('favoriteFriends', HOME, routes(), {}, ['lastOnline']);
    await vi.waitFor(() => expect(marks('.rn-friend-tile')).toBe('*School'));
    await vi.waitFor(() => expect(textOf($('.rn-friend-tile .rn-last-online'))).toBe('3 hours ago'));
  });

  it('keeps to the account that is signed in', async () => {
    await keep({ favorites: [6, 4], labels: [label('School', [8])] }, 8);
    const { roblox } = await openHome();
    expect(marks('#slot8')).toBe('');
    expect(marks('#slot6')).toBe('');
    expect(ours()).toEqual([]);
    expect(roblox.calls).toEqual([]);
  });

  it('takes its own tile back when Roblox shows that friend after all, and marks a friend who is drawn late', async () => {
    await openHome([4, 9]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    $('.friends-carousel-list-container').insertAdjacentHTML('beforeend', friendTile(4, 'Eve'));
    await vi.waitFor(() => expect(ours()).toEqual([]));
    expect($$('.rn-row-off')).toEqual([]);
    const late = '.friends-carousel-list-container > .friends-carousel-tile';
    await vi.waitFor(() => expect(marks(late)).toBe('*'));
    expect($(late).style.order).toBe('-2');
  });

  it('also works when a friend stands in the row without an element around it', async () => {
    signIn(7);
    await keep({ favorites: [6] });
    page(`<div class="friends-carousel-list-container">${friendTile(9, 'Ann')}${friendTile(6, 'Cal')}</div>`);
    const { errors } = await run('favoriteFriends', HOME, routes());
    await settle();
    const [first, second] = $$('.friends-carousel-list-container > .friends-carousel-tile');
    expect([first?.style.order, second?.style.order]).toEqual(['', '-1']);
    expect(errors).toEqual([]);
  });

  it('arranges the first row only, and leaves another one as Roblox has it', async () => {
    signIn(7);
    await keep({ favorites: [6] });
    const row = (...tiles: string[]) => `<div class="friends-carousel-list-container">${tiles.join('')}</div>`;
    page(row(friendTile(9, 'Ann'), friendTile(8, 'Bea')) + row(friendTile(6, 'Cal'), friendTile(5, 'Dan')));
    const { errors } = await run('favoriteFriends', HOME, routes());
    await settle();
    await vi.waitFor(() => expect(ours()).toEqual(['Cal']));
    const other = $$('.friends-carousel-list-container')[1] as HTMLElement;
    expect($$('.friends-carousel-tile', other).map((tile) => [tile.style.order, tile.classList.contains('rn-row-off')])).toEqual([
      ['', false],
      ['', false],
    ]);
    expect(errors).toEqual([]);
  });

  it('never leaves a mark on a card that Roblox gives to somebody else', async () => {
    await keep({ labels: [label('School', [8])] });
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
    await keep({ labels: [label('x', [])] });
    await vi.waitFor(() => expect(ours()).toEqual(['Cal']));
  });

  it('puts everything back when turned off', async () => {
    signalsLikeABrowser();
    await openHome([6, 4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    await turnOff();
    expect($$('.rn, .rn-friend-tile, .rn-friend-marks, .rn-row-off')).toEqual([]);
    expect($$('.slot').map((slot) => (slot as HTMLElement).style.order)).toEqual(['', '', '', '']);
    await keep({ favorites: [5] });
    $('#slot5').remove();
    await settle();
    expect(row()).toEqual(['Ann', 'Bob', 'Cal']);
    expect($$('.rn, .rn-row-off')).toEqual([]);
  });

  it('does not arrange the row once more when turned off right after Roblox changed it', async () => {
    signalsLikeABrowser();
    const { stop } = await openHome([6, 4]);
    await vi.waitFor(() => expect(ours()).toEqual(['Eve']));
    const real = queueMicrotask;
    let turnedOff = false;
    // Turned off just when the feature has asked to arrange the row in a moment.
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((work) => {
      const asked = !turnedOff && /soon \(.*favorites\.ts/.test(String(new Error().stack));
      real(work);
      if (asked) {
        turnedOff = true;
        stop();
      }
    });
    $('#slot5').remove();
    await settle();
    expect(turnedOff).toBe(true);
    expect($$('.rn, .rn-row-off')).toEqual([]);
    expect($$('.slot').map((slot) => (slot as HTMLElement).style.order)).toEqual(['', '', '']);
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
    await keep({ favorites: [6] });
    const { vault, roblox, errors } = await run('favoriteFriends', HOME, routes());
    let answer: (all: Circles) => void = () => undefined;
    const read = vi.spyOn(vault.circles, 'get').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    page(home(6));
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    await turnOff();
    answer({ '7': { favorites: [6], labels: [] } });
    await settle();
    expect($$('.rn')).toEqual([]);
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('does nothing when nobody is signed in', async () => {
    await keep({ favorites: [6] });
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
    await keep({ favorites: [8], labels: [label('School', [9])] });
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
    expect(star().closest('.rn-shelf')?.className).toContain('rn-shelf');
    expect(roblox.to(STATUSES)[0]?.url.searchParams.get('userIds')).toBe('8');
    star().focus();
    star().click();
    await vi.waitFor(() => expect(star().getAttribute('aria-pressed')).toBe('true'));
    expect(document.activeElement).toBe(star());
    expect(await mine()).toEqual({ favorites: [8], labels: [] });
    star().click();
    await vi.waitFor(() => expect(star().getAttribute('aria-pressed')).toBe('false'));
    expect(await mine()).toEqual({ favorites: [], labels: [] });
    expect(errors).toEqual([]);
  });

  it('shows what was saved, and what another tab changes, without taking the keyboard', async () => {
    await keep({ favorites: [8], labels: [label('School', [8])] });
    await open();
    expect([star().getAttribute('aria-pressed'), tag()]).toEqual(['true', 'School']);
    await keep({ favorites: [], labels: [label('Work', [8])] });
    expect([star().getAttribute('aria-pressed'), tag()]).toEqual(['false', 'Work']);
    expect(document.activeElement).toBe(document.body);
    await keep({ labels: [] });
    expect(tag()).toBe('');
    // Everything can go at once, as with "Clear" in the settings.
    await keep({ favorites: [8], labels: [label('Work', [8])] });
    await save({ circles: {} });
    expect([star().getAttribute('aria-pressed'), tag()]).toEqual(['false', '']);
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

  it('looks like the buttons beside it', async () => {
    await open();
    expect(star().classList.contains('rn-standard')).toBe(true);
  });

  const choiceOfLabel = () => document.querySelector<HTMLButtonElement>('.user-profile-header [aria-haspopup=menu]');
  const entries = () => $$('.rn-menu [role=menuitem]');
  const entry = (name: string) => entries().find((item) => textOf(item) === name) as HTMLElement;
  const checked = () =>
    entries()
      .filter((item) => item.querySelector('.rn-icon'))
      .map(textOf);

  it('has no button for a label while none was made', async () => {
    await open();
    expect(choiceOfLabel()).toBeNull();
    await keep({ labels: [label('School', [])] });
    expect(textOf(choiceOfLabel())).toBe('Labels');
    expect(choiceOfLabel()?.getAttribute('aria-expanded')).toBe('false');
    await keep({ labels: [] });
    expect(choiceOfLabel()).toBeNull();
  });

  it('gives and takes a label with a press on it, and keeps the keyboard there', async () => {
    await keep({ labels: [label('School', []), label('Clan', [8])] });
    const { errors } = await open();
    const press = () => choiceOfLabel() as HTMLButtonElement;
    expect([textOf(press()), press().getAttribute('aria-label')]).toEqual(['Clan', 'Labels: Clan']);
    // Before the star, among the buttons.
    expect(press().closest('.rn-slot')?.getAttribute('style')).toBe(star().closest('.rn-slot')?.getAttribute('style'));
    press().focus();
    press().click();
    expect(entries().map(textOf)).toEqual(['School', 'Clan', 'No label']);
    expect(checked()).toEqual(['Clan']);
    entry('School').click();
    await vi.waitFor(() => expect(textOf(press())).toBe('School'));
    expect(document.activeElement).toBe(press());
    expect((await mine())?.labels).toEqual([label('School', [8]), label('Clan', [])]);

    press().click();
    expect(checked()).toEqual(['School']);
    entry('No label').click();
    await vi.waitFor(() => expect(textOf(press())).toBe('Labels'));
    expect(press().getAttribute('aria-label')).toBeNull();
    expect((await mine())?.labels).toEqual([label('School', []), label('Clan', [])]);
    press().click();
    expect(checked()).toEqual(['No label']);
    expect(errors).toEqual([]);
  });

  it('is removed when turned off', async () => {
    await keep({ labels: [label('School', [8])] });
    await open();
    choiceOfLabel()?.click();
    await turnOff();
    await vi.waitFor(() => expect($$('.rn-menu')).toEqual([]));
    expect($$('.rn')).toEqual([]);
    expect(textOf($('.user-profile-header'))).toBe('Bob');
    expect(() => byName('Favorite')).toThrow();
  });
});

describe('the names of labels while streamer mode is on', () => {
  it('are marked in the menu as names of people, and the way out of a label is not', async () => {
    await keep({ labels: [label('School', [8]), label('Clan', [])] });
    signIn(7);
    page('<div class="user-profile-header"><h1>Bob</h1></div>');
    await run('favoriteFriends', PROFILE, routes());
    const control = await vi.waitFor(() => $<HTMLButtonElement>('.user-profile-header [aria-haspopup=menu]'));
    control.click();
    const marked = () => $$('.rn-menu [role=menuitem]').map((item) => item.classList.contains('rn-about-person'));
    expect(marked()).toEqual([true, true, false]);
    // Only a button with a label on it gets shorter.
    expect(control.classList.contains('rn-label-button')).toBe(true);
  });
});

describe('labels', () => {
  const labels = Array.from({ length: 8 }, (_, index) => label(`L${index}`, [index + 1]));

  it('can be read in full by pointing at it, when it is cut off', () => {
    const long = 'A name that is far too long for the card of a friend on Home';
    expect(labelOf([label(long, [1])], 1)?.title).toBe(long);
  });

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

  it('follows another tab in the window that makes them', async () => {
    await keep({ labels: [label('Work', [2])] });
    const running = await run('favoriteFriends', HOME);
    editLabels(
      running.api,
      circleOf(running.vault, 7),
      [{ id: 2, name: 'u2', displayName: 'Two' }],
      new AbortController().signal,
    );
    const list = () => $$('dialog li.rn-row').map(textOf);
    await vi.waitFor(() => expect(list()).toEqual(['Work1 friend']));
    await keep({ labels: [label('Work', []), label('Club', [2])] });
    expect(list()).toEqual(['Work0 friends', 'Club1 friend']);
    expect($<HTMLSelectElement>('dialog select').value).toBe('Club');
    // Two changes of its own, one right after the other: what comes back of the first one is old news.
    byName('Remove the folder Work').click();
    byName('Remove the folder Club').click();
    expect(list()).toEqual([]);
    await vi.waitFor(async () => expect((await mine())?.labels).toEqual([]));
    expect(list()).toEqual([]);
    expect($('.rn-toast').classList.contains('rn-about-person')).toBe(true);
  });

  /** A star as it is drawn in a list, once it knows whether it is on. */
  async function stars(running: Awaited<ReturnType<typeof run>>, ...ids: number[]) {
    const circle = circleOf(running.vault, 7);
    const drawn = ids.map((id) => starOf(circle, id, `F${id}`, new AbortController().signal, true));
    await vi.waitFor(() => expect(drawn.map((slot) => slot.childElementCount)).toEqual(ids.map(() => 1)));
    return drawn.map((slot) => () => $<HTMLButtonElement>('button', slot));
  }

  it('keeps every favorite when several are chosen at once, the newest first', async () => {
    const running = await run('favoriteFriends', HOME);
    const [one, two, three] = await stars(running, 1, 2, 3);
    one?.().click();
    two?.().click();
    three?.().click();
    await vi.waitFor(async () => expect((await mine())?.favorites).toEqual([3, 2, 1]));
    await vi.waitFor(() => expect(two?.().getAttribute('aria-pressed')).toBe('true'));
    two?.().click();
    await vi.waitFor(async () => expect((await mine())?.favorites).toEqual([3, 1]));
  });

  it('takes the newest favorite also when there is no more room', async () => {
    const running = await run('favoriteFriends', HOME);
    await keep({ favorites: Array.from({ length: 1000 }, (_, index) => index + 1) });
    const [star] = await stars(running, 5000);
    star?.().click();
    await vi.waitFor(async () => expect((await mine())?.favorites[0]).toBe(5000));
    const kept = (await mine())?.favorites ?? [];
    expect([kept.length, kept.at(-1)]).toEqual([1000, 999]);
  });

  it('are kept apart for each account, also when two write at once', async () => {
    const { vault } = await run('favoriteFriends', HOME);
    const [first, second] = [circleOf(vault, 7), circleOf(vault, 8)];
    expect(await first.get()).toEqual({ favorites: [], labels: [] });
    const [kept] = await Promise.all([
      first.update(() => ({ favorites: [1] })),
      second.update(() => ({ labels: [label('Work', [2])] })),
    ]);
    expect(kept).toEqual({ favorites: [1], labels: [] });
    expect(await stored()).toEqual({
      '7': { favorites: [1], labels: [] },
      '8': { favorites: [], labels: [label('Work', [2])] },
    });
    expect(await second.get()).toEqual({ favorites: [], labels: [label('Work', [2])] });
  });
});
