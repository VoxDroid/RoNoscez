import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moment } from '../../../../src/core/format.ts';
import { EVERY } from '../../../../src/core/online.ts';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const NOW = Date.parse('2026-06-15T12:00:00Z');
const HOUR = 3_600_000;
const PROFILE = 'https://www.roblox.com/users/42/profile';
const FRIENDS = 'https://www.roblox.com/users/friends';
const ONLINE = 'friends /v1/users/7/friends/online';
const STATUS = 'friends /v1/users/7/friends/statuses';
const NOBODY = { [ONLINE]: { data: [] }, [STATUS]: { data: [{ id: 42, status: 'Friends' }] } };

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const pill = () => document.querySelector<HTMLElement>('.rn-seen');
const tags = () => $$('.rn-last-online').map(textOf);
const openness = () => $('.rn-seen .rn-eye').getAttribute('data-open');

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

const seen = (people: Record<string, number>, at = NOW) => ({
  userId: 7,
  at,
  asked: at,
  people: Object.fromEntries(
    Object.entries(people).map(([id, ago]) => [`7:${id}`, { at: NOW - ago, game: ago === HOUR ? 'Tower' : null, placeId: null }]),
  ),
});

async function open(where: string, html: string, saved?: unknown, routes: Record<string, unknown> = NOBODY, me = 7) {
  if (saved) await chrome.storage.local.set({ seen: saved });
  if (me) signIn(me);
  page(html);
  return run('lastOnline', where, routes);
}

describe('on a profile', () => {
  const HEADER = '<div class="user-profile-header"></div>';

  it('says how long ago a friend was there, and what they played', async () => {
    const { errors, roblox } = await open(PROFILE, HEADER, seen({ 42: HOUR }));
    await vi.waitFor(() => expect(textOf(pill())).toBe('Last online 1 hour ago'));
    expect(pill()?.title).toBe(`${moment(NOW - HOUR)}\nWas playing Tower`);
    expect(openness()).toBe('1');
    // Another tab just looked, and somebody who was seen before is a friend.
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('nearly closes the eye after a day', async () => {
    await open(PROFILE, HEADER, seen({ 42: 25 * HOUR }));
    await vi.waitFor(() => expect(openness()).toBe('0'));
    expect(pill()?.title).toBe(moment(NOW - 25 * HOUR));
  });

  it('opens the eye when they come online, and says so', async () => {
    await open(PROFILE, HEADER, undefined, {
      ...NOBODY,
      [ONLINE]: { data: [{ id: 42, userPresence: { lastLocation: 'Tower', rootPlaceId: 3 } }] },
    });
    await vi.waitFor(() => expect(textOf(pill())).toBe('Online now'));
    expect(openness()).toBe('2');
  });

  it('says that a friend was not seen yet, and why', async () => {
    const { roblox } = await open(PROFILE, HEADER);
    await vi.waitFor(() => expect(textOf(pill())).toBe('Not seen online yet'));
    expect(openness()).toBe('0');
    expect(pill()?.title).toContain('Friends who hide their status');
    expect(roblox.to(STATUS)[0]?.url.searchParams.get('userIds')).toBe('42');
  });

  it.each([
    ['a stranger', PROFILE, { ...NOBODY, [STATUS]: { data: [{ id: 42, status: 'NotFriends' }] } }],
    ['somebody when Roblox is busy', PROFILE, { ...NOBODY, [STATUS]: status(429) }],
    ['yourself', 'https://www.roblox.com/users/7/profile', NOBODY],
  ])('says nothing about %s', async (_, where, routes) => {
    const { errors, roblox } = await open(where, HEADER, undefined, routes);
    await vi.waitFor(() => expect(roblox.to(ONLINE)).toHaveLength(1));
    await settle(10);
    expect(pill()).toBeNull();
    expect(errors).toEqual([]);
  });

  it('takes everything away when turned off', async () => {
    const { vault } = await open(PROFILE, HEADER, seen({ 42: HOUR }));
    await vi.waitFor(() => expect(pill()).not.toBeNull());
    await vault.settings.update((now) => ({ ...now, lastOnline: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
  });
});

describe('in lists', () => {
  const card = (id: number) =>
    `<li class="avatar-card" id="${id}"><div class="avatar-card-caption"><a href="/users/${id}/profile">Name</a>
      <div class="avatar-card-label">@name</div><div class="avatar-card-label">Offline</div></div></li>`;
  const tile = (id: number) =>
    `<div class="friends-carousel-tile"><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${id}/profile">Name</a></div>`;

  it('adds the time to each card, but not for who is there now or was never seen', async () => {
    const online = { ...seen({ 1: HOUR, 2: 49 * HOUR, 3: 0 }) };
    await open(FRIENDS, `<ul>${[1, 2, 3, 4].map(card).join('')}</ul>`, online);
    await vi.waitFor(() => expect(tags()).toEqual(['· 1 hour ago', '· 2 days ago', '', '']));
    expect(textOf($('li .avatar-card-label:last-child'))).toBe('Offline · 1 hour ago');
    expect($$('.rn-last-online').map((text) => text.title)).toEqual([
      `${moment(NOW - HOUR)}\nWas playing Tower`,
      moment(NOW - 49 * HOUR),
      '',
      '',
    ]);
  });

  it('moves on when Roblox puts somebody else in the card', async () => {
    await open(FRIENDS, `<ul>${card(5)}</ul>`, seen({ 5: HOUR, 6: 3 * HOUR }));
    await vi.waitFor(() => expect($$('.rn-last-online').map(textOf)).toEqual([' · 1 hour ago'.trim()]));
    $('li a').setAttribute('href', '/users/6/profile');
    await vi.waitFor(() => expect($$('.rn-last-online').map(textOf)).toEqual(['· 3 hours ago']));
  });

  it('works on Home, and leaves other tiles alone', async () => {
    const add = '<div class="friends-carousel-tile"><a data-testid="friends-carousel-tile-labels" href="/friends">Add</a></div>';
    await open('https://www.roblox.com/home', `${add}${tile(1)}`, seen({ 1: HOUR }));
    await vi.waitFor(() => expect(tags()).toEqual(['1 hour ago']));
  });

  it('leaves a card without labels alone', async () => {
    await open(FRIENDS, '<ul><li class="avatar-card" id="1"></li></ul>', seen({ 1: HOUR }));
    await settle(10);
    expect(tags()).toEqual([]);
  });

  it('follows what other tabs find out, and forgets cards that are gone', async () => {
    const { vault } = await open(FRIENDS, `<ul>${card(1)}${card(2)}</ul>`, seen({ 1: HOUR, 2: HOUR }));
    await vi.waitFor(() => expect(tags()).toEqual(['· 1 hour ago', '· 1 hour ago']));
    $('li').remove();
    await vault.seen.set(seen({ 2: 0 }));
    expect(tags()).toEqual(['']);
    await vault.seen.set(seen({ 2: 2 * HOUR }));
    expect(tags()).toEqual(['· 2 hours ago']);
  });
});

describe('looking', () => {
  it('does nothing when signed out', async () => {
    const { roblox } = await open(FRIENDS, '', undefined, NOBODY, 0);
    await settle(10);
    expect(roblox.calls).toEqual([]);
  });

  it('never begins when it is turned off while it reads what it knows', async () => {
    const timer = vi.spyOn(globalThis, 'setInterval');
    signIn();
    const get = chrome.storage.local.get.bind(chrome.storage.local);
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    vi.spyOn(chrome.storage.local, 'get').mockImplementation((async (key: string) => {
      if (key === 'seen') await held;
      return get(key);
    }) as never);
    const { roblox, stop } = await run('lastOnline', FRIENDS, NOBODY);
    await settle(5);
    stop();
    answer();
    await settle(5);
    expect(timer).not.toHaveBeenCalled();
    expect(roblox.calls).toEqual([]);
  });

  it('looks again every two minutes until the page is left', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { roblox, stop } = await open(FRIENDS, '');
    await vi.waitFor(() => expect(roblox.to(ONLINE)).toHaveLength(1));
    vi.spyOn(Date, 'now').mockReturnValue(NOW + EVERY);
    vi.advanceTimersByTime(EVERY);
    await vi.waitFor(() => expect(roblox.to(ONLINE)).toHaveLength(2));
    stop();
    vi.spyOn(Date, 'now').mockReturnValue(NOW + 2 * EVERY);
    vi.advanceTimersByTime(EVERY);
    await settle(10);
    expect(roblox.to(ONLINE)).toHaveLength(2);
  });

  it('waits for the next time when Roblox is busy', async () => {
    const { roblox, errors } = await open(FRIENDS, '', undefined, { [ONLINE]: status(429) });
    await vi.waitFor(() => expect(roblox.to(ONLINE).length).toBeGreaterThan(0));
    await settle(10);
    expect(errors).toEqual([]);
  });

  it('reports what is not the fault of Roblox', async () => {
    vi.spyOn(chrome.storage.local, 'set').mockImplementation(async (entries) => {
      if ('seen' in entries) throw new Error('full');
    });
    signIn(7);
    const { errors } = await run('lastOnline', FRIENDS, NOBODY);
    await vi.waitFor(() => expect(errors).toMatchObject([{ message: 'full' }]));
  });
});
