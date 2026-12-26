import { describe, expect, it, vi } from 'vitest';
import { friendsOn, gather } from '../../../../src/features/home/playing.ts';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';
import { saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const ONLINE = 'friends /v1/users/7/friends/online';
const PEOPLE = 'users /v1/users';
const PAGE = '<div id="HomeContainer"><div class="friend-carousel-container"></div><div id="next"></div></div>';
const there = (id: number, lastLocation: string, rootPlaceId: number | null) => ({
  id,
  userPresence: { lastLocation, rootPlaceId },
});
const FRIENDS = {
  data: [
    there(1, 'Tower', 10),
    there(2, 'Kite', 20),
    there(3, 'Website', null),
    there(4, 'Kite', 20),
    there(5, 'Kite', 20),
    there(6, 'Kite', 20),
  ],
};
const people = ({ body }: Call) => ({
  data: (body as { userIds: number[] }).userIds.map((id) => ({ id, name: `u${id}`, displayName: `User ${id}` })),
});
const ROUTES = {
  [ONLINE]: FRIENDS,
  [PEOPLE]: people,
  'apis /universes/v1/places/10/universe': { universeId: 1 },
  'apis /universes/v1/places/20/universe': { universeId: null },
  'thumbnails /v1/batch': ({ body }: Call) => ({
    data: (body as { requestId: string }[]).map(({ requestId }) => ({
      requestId,
      state: 'Completed',
      imageUrl: `https://tr.rbxcdn.com/${requestId.replace(':', '-')}`,
    })),
  }),
};
const tiles = () =>
  $$('.rn-friends-playing .rn-tile').map((tile) => [textOf($('.rn-tile-name', tile)), textOf($('.rn-tile-numbers', tile))]);
const seen = (at: number, people: Record<string, object>, userId = 7) => ({ seen: { userId, at, asked: at, people } });
const pause = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('what friends are playing', () => {
  it('puts friends in the same experience together, the fullest first', () => {
    const present = (id: number, game: string | null, placeId: number | null) => ({ id, game, placeId });
    expect(
      gather([
        present(1, 'B', 2),
        present(2, 'A', 1),
        present(3, 'C', 3),
        present(4, 'C', 3),
        present(5, null, 4),
        present(6, 'D', null),
      ]),
    ).toEqual([
      { placeId: 3, game: 'C', friends: [3, 4] },
      { placeId: 1, game: 'A', friends: [2] },
      { placeId: 2, game: 'B', friends: [1] },
    ]);
  });

  it('is a row below the friends on Home', async () => {
    signIn();
    page(PAGE);
    const { errors } = await run('friendsPlaying', HOME, ROUTES);
    await vi.waitFor(() =>
      expect(tiles()).toEqual([
        ['Kite', '4 friends'],
        ['Tower', 'User 1'],
      ]),
    );
    // In the column below the friends, which other rows of RoNoscez share.
    const column = $('.friend-carousel-container').nextElementSibling as HTMLElement;
    expect(column.classList.contains('rn-home-panels')).toBe(true);
    const row = column.firstElementChild as HTMLElement;
    expect(row.classList.contains('rn-friends-playing')).toBe(true);
    expect(row.hidden).toBe(false);
    const [kite, tower] = $$<HTMLAnchorElement>('.rn-tile', row);
    expect(kite?.getAttribute('href')).toBe('/games/20/experience');
    expect(kite?.title).toBe('Kite');
    expect($$('.rn-faces .rn-picture', kite)).toHaveLength(3);
    await vi.waitFor(() =>
      expect($$('img', tower).map((img) => img.getAttribute('src'))).toContain('https://tr.rbxcdn.com/GameIcon-1'),
    );
    expect(errors).toEqual([]);
  });

  it('leaves out what you hid', async () => {
    signIn();
    page(PAGE);
    await saveElsewhere({ hidden: [{ universeId: 2, placeId: 20, name: 'Kite' }] });
    await run('friendsPlaying', HOME, ROUTES, {}, ['hiddenExperiences']);
    await vi.waitFor(() => expect(tiles()).toEqual([['Tower', 'User 1']]));
  });

  it.each([
    ['on', ['hiddenExperiences' as const], [['Tower', 'User 1']]],
    [
      'off',
      [],
      [
        ['Kite', '4 friends'],
        ['Tower', 'User 1'],
      ],
    ],
  ])('follows what is hidden while Home is open, when hiding is %s', async (_, also, expected) => {
    signIn();
    page(PAGE);
    const { roblox } = await run('friendsPlaying', HOME, ROUTES, {}, also);
    await vi.waitFor(() => expect(tiles()).toHaveLength(2));
    await saveElsewhere({ hidden: [{ universeId: 2, placeId: 20, name: 'Kite' }] });
    await pause();
    expect(tiles()).toEqual(expected);
    await saveElsewhere({ hidden: [] });
    await vi.waitFor(() => expect(tiles()).toHaveLength(2));
    expect(roblox.to(ONLINE)).toHaveLength(1);
  });

  it('keeps what is there when Roblox does not say who somebody is after a change', async () => {
    signIn();
    page(PAGE);
    let busy = false;
    const names = (call: Call) => (busy ? status(400) : people(call));
    const { errors } = await run('friendsPlaying', HOME, { ...ROUTES, [PEOPLE]: names }, {}, ['hiddenExperiences']);
    await vi.waitFor(() => expect(tiles()).toHaveLength(2));
    busy = true;
    await saveElsewhere({ hidden: [{ universeId: 2, placeId: 20, name: 'Kite' }] });
    await pause();
    expect(tiles()).toHaveLength(2);
    expect(errors).toEqual([]);
  });

  it('leaves out what has an unwanted word in its name', async () => {
    signIn();
    page(PAGE);
    await run('friendsPlaying', HOME, ROUTES, {}, ['hiddenExperiences']);
    await vi.waitFor(() => expect(tiles()).toHaveLength(2));
    await saveElsewhere({ rules: { words: ['KIT'], makers: [] } });
    await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  });

  it('takes what was just written down instead of asking, and follows it', async () => {
    signIn();
    page(PAGE);
    const now = Date.now();
    const old = now - 1000;
    await saveElsewhere(
      seen(now, {
        '7:1': { at: now, game: 'Tower', placeId: 10 },
        '7:2': { at: old, game: 'Gone', placeId: 30 },
        '8:3': { at: now, game: 'Of another account', placeId: 40 },
      }),
    );
    const { roblox } = await run('friendsPlaying', HOME, ROUTES);
    await vi.waitFor(() => expect(tiles()).toEqual([['Tower', 'User 1']]));
    const tile = $('.rn-friends-playing .rn-tile');
    // The same again changes nothing on the screen.
    await saveElsewhere(seen(now + 1, { '7:1': { at: now + 1, game: 'Tower', placeId: 10 } }));
    await pause();
    expect($('.rn-friends-playing .rn-tile')).toBe(tile);
    await saveElsewhere(seen(now + 2, { '7:2': { at: now + 2, game: 'Kite', placeId: 20 } }));
    await vi.waitFor(() => expect(tiles()).toEqual([['Kite', 'User 2']]));
    // Another account in another tab.
    await saveElsewhere(seen(now + 3, { '8:3': { at: now + 3, game: 'Other', placeId: 40 } }, 8));
    await pause();
    expect(tiles()).toEqual([['Kite', 'User 2']]);
    await saveElsewhere(seen(now + 4, {}));
    await vi.waitFor(() => expect($('.rn-friends-playing').hidden).toBe(true));
    expect(roblox.to(ONLINE)).toHaveLength(0);
  });

  it('asks when what was written down is old', async () => {
    signIn();
    page(PAGE);
    const at = Date.now() - 10 * 60_000;
    await saveElsewhere(seen(at, { '7:9': { at, game: 'Old', placeId: 90 } }));
    await run('friendsPlaying', HOME, ROUTES);
    await vi.waitFor(() => expect(tiles()).toHaveLength(2));
  });

  it('shows only the latest when names come late, and stays quiet when they do not come', async () => {
    signIn();
    page(PAGE);
    const waiting: (() => void)[] = [];
    let broken = false;
    const names = (call: Call) => {
      if (broken) return status(500);
      return waiting.length === 0 ? new Promise((resolve) => waiting.push(() => resolve(people(call)))) : people(call);
    };
    const { errors } = await run('friendsPlaying', HOME, { ...ROUTES, [PEOPLE]: names });
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    const now = Date.now();
    await saveElsewhere(seen(now, { '7:2': { at: now, game: 'Kite', placeId: 20 } }));
    await vi.waitFor(() => expect(tiles()).toHaveLength(1));
    waiting[0]?.();
    await pause();
    expect(tiles()).toHaveLength(1);
    broken = true;
    await saveElsewhere(seen(now + 1, { '7:50': { at: now + 1, game: 'Tower', placeId: 10 } }));
    await pause();
    expect(errors).toEqual([]);
  });

  it('is hidden when nobody plays, and not there without an account', async () => {
    page(PAGE);
    const signedOut = await run('friendsPlaying', HOME, ROUTES);
    await pause();
    expect($$('.rn')).toHaveLength(0);
    signedOut.stop();
    signIn();
    await run('friendsPlaying', HOME, { ...ROUTES, [ONLINE]: { data: [there(3, 'Website', null)] } });
    await vi.waitFor(() => expect($$('.rn-friends-playing')).toHaveLength(1));
    await pause();
    expect($('.rn-friends-playing').hidden).toBe(true);
  });
});

describe('the tiles of the row', () => {
  it('keep the names of friends in the hint of the text that streamer mode covers, and remember who they are', async () => {
    signIn();
    page(PAGE);
    await run('friendsPlaying', HOME, ROUTES);
    await vi.waitFor(() => expect(tiles()).toHaveLength(2));
    const [kite] = $$<HTMLAnchorElement>('.rn-friends-playing .rn-tile');
    expect($$('[title]', kite).map((element) => [element.textContent, element.title])).toEqual([
      ['4 friends', 'User 2, User 4, User 5, User 6'],
    ]);
    expect(friendsOn.get(kite as Element)).toEqual([2, 4, 5, 6]);
  });

  it('follow the switch of "Hidden experiences" while Home is open', async () => {
    signIn();
    page(PAGE);
    await saveElsewhere({ hidden: [{ universeId: 2, placeId: 20, name: 'Kite' }] });
    const { vault } = await run('friendsPlaying', HOME, ROUTES, {}, ['hiddenExperiences']);
    await vi.waitFor(() => expect(tiles()).toHaveLength(1));
    await vault.settings.update((saved) => ({ ...saved, hiddenExperiences: { on: false } }));
    await vi.waitFor(() => expect(tiles()).toHaveLength(2));
    await vault.settings.update((saved) => ({ ...saved, hiddenExperiences: { on: true } }));
    await vi.waitFor(() => expect(tiles()).toHaveLength(1));
  });
});
