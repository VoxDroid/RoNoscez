import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureId } from '../../../../src/catalog.ts';
import { createVault } from '../../../../src/core/vault.ts';
import { EVERY } from '../../../../src/features/profiles/live.ts';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const HOME = 'https://www.roblox.com/home';
const FRIENDS = 'https://www.roblox.com/users/friends';
const PRESENCE = 'presence /v1/presence/users';
const ONLINE = 'friends /v1/users/7/friends/online';

interface Where {
  userPresenceType: number;
  lastLocation: string;
  placeId: number | null;
  rootPlaceId: number | null;
  gameId: string | null;
  universeId: number | null;
}
const nowhere = { placeId: null, rootPlaceId: null, gameId: null, universeId: null };
const OFFLINE: Where = { userPresenceType: 0, lastLocation: 'Website', ...nowhere };
const WEBSITE: Where = { ...OFFLINE, userPresenceType: 1 };
const STUDIO: Where = { ...OFFLINE, userPresenceType: 3, lastLocation: 'My place' };
const playing = (name: string, placeId = 20): Where => ({
  userPresenceType: 2,
  lastLocation: name,
  placeId,
  rootPlaceId: placeId,
  gameId: `server-${placeId}`,
  universeId: placeId * 10,
});

/** Where everybody is, for Roblox to say. */
let now: Record<number, Where>;
let visible: DocumentVisibilityState;
/** What Roblox's page was told, message by message, and whether it does what it is told. */
let told: Record<string, unknown>[][];
let follows: boolean;

const spot = (icon: string) => `<div class="avatar-status">${icon && `<span class="${icon} icon-${icon}"></span>`}</div>`;
const face = (id: number) => `<a href="https://www.roblox.com/users/${id}/profile"></a>`;
const tile = (id: number, icon = '', text = '') =>
  `<div class="friends-carousel-tile" id="t${id}">${face(id)}${spot(icon)}<p>${text}</p></div>`;
/** Our own, for a favorite that Roblox leaves out. */
const own = (id: number) =>
  `<div class="rn friends-carousel-tile rn-friend-tile" id="t${id}">${face(id)}<a href="/users/${id}/profile"><span>Eve</span><i></i></a></div>`;

const pause = () => new Promise((resolve) => setTimeout(resolve, 20));
const round = async () => {
  vi.advanceTimersByTime(EVERY);
  await pause();
};
const turnTo = async (state: DocumentVisibilityState) => {
  visible = state;
  document.dispatchEvent(new Event('visibilitychange'));
  await pause();
};
const answer = (call: { body: unknown }) => ({
  userPresences: (call.body as { userIds: number[] }).userIds.map((userId) => ({ ...(now[userId] ?? OFFLINE), userId })),
});
/** Who was talked about in each message. */
const names = () => told.map((people) => people.map((person) => person['userId']));

async function open(html: string, routes: Record<string, unknown> = {}, also: FeatureId[] = [], where = HOME) {
  signIn(7);
  page(html);
  const running = await run('liveFriends', where, { [PRESENCE]: answer, [ONLINE]: { data: [] }, ...routes }, {}, also);
  await pause();
  return { ...running, asked: () => running.roblox.to(PRESENCE).map((call) => (call.body as { userIds: number[] }).userIds) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  now = {};
  told = [];
  follows = true;
  visible = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible);
  const hear = (event: Event) => {
    const people = JSON.parse((event as CustomEvent<string>).detail) as (Where & { userId: number })[];
    told.push(people as never);
    for (const { userId, userPresenceType, lastLocation, gameId } of follows ? people : []) {
      const card = document.querySelector(`#t${userId}`);
      if (!card) continue;
      $(`#t${userId} .avatar-status`).outerHTML = spot(['', 'online', 'game', 'studio'][userPresenceType] ?? '');
      $(`#t${userId} p`).textContent = gameId ? lastLocation : '';
    }
  };
  document.addEventListener('ronoscez:presence', hear);
  return () => document.removeEventListener('ronoscez:presence', hear);
});

describe('live friends', () => {
  it('tells the page of Roblox when a friend starts to play, plays something else, and leaves', async () => {
    const { asked, errors } = await open(tile(8) + tile(9));
    // Roblox has just asked about them itself.
    expect(asked()).toEqual([]);
    now = { 8: playing('Tower') };
    await round();
    expect(asked()).toEqual([[8, 9]]);
    // With everything that Roblox's own menu needs to join.
    expect(told).toEqual([[{ ...playing('Tower'), userId: 8 }]]);
    now = { 8: playing('Other', 21), 9: WEBSITE };
    await round();
    now = { 9: WEBSITE };
    await round();
    expect(names()).toEqual([[8], [8, 9], [8]]);
    expect(told.at(-1)?.[0]).toMatchObject({ userId: 8, userPresenceType: 0 });
    expect(errors).toEqual([]);
  });

  it('says nothing while nothing changes, and nothing about what Roblox shows already', async () => {
    now = { 5: WEBSITE, 6: STUDIO, 8: playing('A very long name of an experience') };
    await open(tile(5, 'online') + tile(6, 'studio') + tile(8, 'game', 'A very long nam...') + tile(9));
    await round();
    await round();
    expect(told).toEqual([]);
  });

  it.each([
    ['another experience', tile(8, 'game', 'Tower'), playing('Garden')],
    ['somebody who left', tile(8, 'game', 'Tower'), OFFLINE],
    ['somebody who came', tile(8), WEBSITE],
  ])('corrects %s that Roblox shows at the first look', async (_, html, where) => {
    now = { 8: where };
    await open(html);
    await round();
    expect(names()).toEqual([[8]]);
  });

  it('repeats it a few times when the icon does not follow, and then lets it be', async () => {
    follows = false;
    now = { 8: WEBSITE };
    await open(tile(8));
    for (let turn = 0; turn < 6; turn++) await round();
    expect(names()).toEqual([[8], [8], [8]]);
  });

  it('leaves the icon alone when Roblox says something that nobody knows, or a card has no place for one', async () => {
    now = { 8: { ...OFFLINE, userPresenceType: 4 }, 9: WEBSITE };
    await open(`${tile(8, 'online')}<div class="friends-carousel-tile">${face(9)}</div>`);
    await round();
    expect(told).toEqual([]);
    // A change is news all the same.
    now[9] = playing('Tower');
    await round();
    expect(names()).toEqual([[9]]);
  });

  it('also works in the list of friends', async () => {
    follows = false;
    now = { 8: playing('Tower') };
    const { asked } = await open(`<ul><li class="avatar-card">${face(8)}${spot('')}</li></ul>`, {}, [], FRIENDS);
    await round();
    expect(asked()).toEqual([[8]]);
    expect(names()).toEqual([[8]]);
  });

  it('asks nothing while nobody looks, and at once when somebody comes back, but not each time', async () => {
    const { asked } = await open(tile(8));
    await turnTo('hidden');
    await round();
    await round();
    expect(asked()).toHaveLength(0);
    await turnTo('visible');
    expect(asked()).toHaveLength(1);
    await turnTo('hidden');
    await turnTo('visible');
    expect(asked()).toHaveLength(1);
    vi.setSystemTime(Date.now() + 10_000);
    await turnTo('visible');
    expect(asked()).toHaveLength(2);
  });

  it('asks nothing when there is no friend on the page, or nobody is signed in', async () => {
    const { roblox } = await open('<p>Home</p>');
    await round();
    expect(roblox.calls).toEqual([]);
  });

  it('stays away for visitors', async () => {
    page(tile(8));
    const { roblox, errors } = await run('liveFriends', HOME, { [PRESENCE]: answer });
    await round();
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('follows a card that Roblox gives to somebody else', async () => {
    const { asked } = await open(tile(8) + tile(9));
    for (const link of $$('#t8 a')) link.setAttribute('href', 'https://www.roblox.com/users/9/profile');
    await pause();
    await round();
    expect(asked()).toEqual([[9]]);
    for (const link of $$('#t8 a')) link.setAttribute('href', 'https://www.roblox.com/users/5/profile');
    await pause();
    await round();
    expect(asked()[1]).toEqual([9, 5]);
  });

  it('says nothing about a friend whose card went to somebody else while Roblox was asked', async () => {
    let late: () => void = () => undefined;
    now = { 8: WEBSITE, 9: WEBSITE };
    await open(tile(8) + tile(9), {
      [PRESENCE]: (call: { body: unknown }) => new Promise((resolve) => (late = () => resolve(answer(call)))),
    });
    await round();
    for (const link of $$('#t8 a')) link.setAttribute('href', 'https://www.roblox.com/users/5/profile');
    await pause();
    late();
    await pause();
    expect(names()).toEqual([[9]]);
  });

  it('is quiet when Roblox is busy, and tries again the next time', async () => {
    let busy = true;
    const { errors } = await open(tile(8), { [PRESENCE]: (call: { body: unknown }) => (busy ? status(400) : answer(call)) });
    now = { 8: WEBSITE };
    await round();
    busy = false;
    await round();
    expect(names()).toEqual([[8]]);
    expect(errors).toEqual([]);
  });

  it('brings the times and rows of the others up to date, but only with "Last online"', async () => {
    const { roblox } = await open(tile(8), {}, ['lastOnline']);
    const before = roblox.to(ONLINE).length;
    now = { 8: WEBSITE };
    await round();
    expect(roblox.to(ONLINE)).toHaveLength(before + 1);
    await round();
    expect(roblox.to(ONLINE).length).toBeGreaterThanOrEqual(before + 1);
  });

  it('lets the time beside the icon agree with it when the list of Roblox leaves somebody out', async () => {
    const { vault } = await open(tile(8), {}, ['lastOnline']);
    now = { 8: playing('Tower') };
    await round();
    const seen = await vault.seen.get();
    expect(seen.people['7:8']).toEqual({ at: seen.at, game: 'Tower', placeId: 20 });
    const write = vi.spyOn(vault.seen, 'update');
    vi.advanceTimersByTime(1000);
    await round();
    // Nothing is written twice for the same look.
    expect(write.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('does not ask for them without it', async () => {
    const { roblox } = await open(tile(8));
    now = { 8: WEBSITE };
    await round();
    expect(names()).toEqual([[8]]);
    expect(roblox.to(ONLINE)).toEqual([]);
  });

  describe('on our own tile for a favorite', () => {
    const shown = () => [
      $('#t4 .avatar-status').innerHTML && $('#t4 .avatar-status span').className,
      textOf($('#t4 a:last-of-type')),
    ];
    const later = () => new Promise((resolve) => setTimeout(resolve, 560));

    it('draws it as Roblox does, soon after it is there', async () => {
      now = { 4: playing('A very long name of an experience') };
      const { asked } = await open(own(4) + own(5));
      await later();
      // Both in one question.
      expect(asked()).toEqual([[4, 5]]);
      expect(shown()).toEqual(['game icon-game', 'EveA very long nam...']);
      expect($('#t4 .rn-friend-game').title).toBe('A very long name of an experience');
      now = { 4: playing('Tower') };
      await round();
      expect(shown()).toEqual(['game icon-game', 'EveTower']);
      now = { 4: STUDIO };
      await round();
      expect(shown()).toEqual(['studio icon-studio', 'Eve']);
      now = {};
      await round();
      expect(shown()).toEqual(['', 'Eve']);
      // It is ours, so there is nothing to tell Roblox.
      expect(told).toEqual([]);
    });

    it('knows it already when the tile is made anew', async () => {
      now = { 4: WEBSITE };
      const { asked } = await open(own(4));
      await later();
      $('#t4').remove();
      document.body.insertAdjacentHTML('beforeend', own(4));
      await vi.waitFor(() => expect($('#t4 .icon-online')).toBeTruthy());
      expect(asked()).toHaveLength(1);
    });

    it('leaves a tile alone that has no place for it', async () => {
      now = { 4: WEBSITE };
      const { errors } = await open(`<div class="rn friends-carousel-tile" id="t4">${face(4)}</div>`);
      await later();
      expect($$('.avatar-status')).toEqual([]);
      expect(errors).toEqual([]);
    });

    it('takes it away when it is turned off, also before the first answer', async () => {
      now = { 4: playing('Tower') };
      const { asked } = await open(own(4));
      const off = () => createVault(chrome.storage.local).settings.update((all) => ({ ...all, liveFriends: { on: false } }));
      await later();
      expect($$('#t4 .icon-game, #t4 .rn-friend-game')).toHaveLength(2);
      await off();
      await vi.waitFor(() => expect($$('#t4 .avatar-status, #t4 .rn-friend-game')).toEqual([]));
      await round();
      expect(asked()).toHaveLength(1);
    });

    it('asks nothing when it is turned off right away, and draws nothing when the answer is late', async () => {
      const first = await open(own(4));
      first.stop();
      await later();
      expect(first.asked()).toEqual([]);
      let late: () => void = () => undefined;
      const second = await open(own(5), {
        [PRESENCE]: (call: { body: unknown }) => new Promise((resolve) => (late = () => resolve(answer(call)))),
      });
      now = { 5: WEBSITE };
      await later();
      expect(second.asked()).toHaveLength(1);
      second.stop();
      late();
      await pause();
      expect($$('.avatar-status')).toEqual([]);
      expect(second.errors).toEqual([]);
    });
  });
});
