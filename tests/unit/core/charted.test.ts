import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Chart, Charted } from '../../../src/api/charts.ts';
import type { Experience } from '../../../src/api/experiences.ts';
import {
  ANYTHING,
  type Found,
  fitting,
  gather,
  inTime,
  isAnything,
  needsMore,
  ORDERS,
  PLAYERS,
  RATINGS,
  sorted,
  TIMES,
  type Wish,
  wish,
} from '../../../src/core/charted.ts';

const game = (universeId: number, extra: Partial<Charted> = {}): Charted => ({
  universeId,
  rootPlaceId: universeId * 10,
  name: `Game ${universeId}`,
  playerCount: 0,
  totalUpVotes: 0,
  totalDownVotes: 0,
  genreL1: '',
  ageRecommendationDisplayName: '',
  isSponsored: false,
  ...extra,
});
const chart = (name: string, ...games: Charted[]): Chart => ({ sortId: name, sortDisplayName: name, games });
const found = (universeId: number, extra: Partial<Found> = {}): Found => ({
  universeId,
  placeId: universeId * 10,
  name: `Game ${universeId}`,
  playing: 0,
  rating: null,
  genre: '',
  maturity: '',
  in: [{ chart: 'Top', place: 1 }],
  ...extra,
});
const ids = (list: readonly Found[]) => list.map(({ universeId }) => universeId);

describe('all charts as one list', () => {
  it('has what the charts say, with the best places first', () => {
    const [first, second] = gather([
      chart('Top', game(2), game(1, { name: '  One  ' })),
      chart(
        'Up',
        game(1, {
          playerCount: 5,
          totalUpVotes: 3,
          totalDownVotes: 1,
          genreL1: 'Obby',
          ageRecommendationDisplayName: 'Maturity: Mild',
        }),
      ),
    ]);
    expect(first).toEqual({
      universeId: 1,
      placeId: 10,
      name: 'One',
      playing: 0,
      rating: null,
      genre: '',
      maturity: '',
      in: [
        { chart: 'Up', place: 1 },
        { chart: 'Top', place: 2 },
      ],
    });
    expect(second?.universeId).toBe(2);
  });

  it('takes the numbers from the first chart that has it, and tells the share of likes', () => {
    const [one] = gather([
      chart('Top', game(1, { playerCount: 5, totalUpVotes: 3, totalDownVotes: 1, genreL1: 'Obby' })),
      chart('Up', game(1, { playerCount: 9 })),
    ]);
    expect(one).toMatchObject({ playing: 5, rating: 0.75, genre: 'Obby' });
  });

  it('breaks a tie by the number of charts, and then by players', () => {
    const list = gather([
      chart('A', game(1, { playerCount: 9 })),
      chart('B', game(2, { playerCount: 1 })),
      chart('C', game(2)),
      chart('D', game(3, { playerCount: 20 })),
    ]);
    expect(ids(list)).toEqual([2, 3, 1]);
  });

  it('leaves out what was paid for, and does not count it as a place', () => {
    const list = gather([chart('Top', game(1, { isSponsored: true }), game(2))]);
    expect(list.map(({ universeId, in: places }) => [universeId, places])).toEqual([[2, [{ chart: 'Top', place: 1 }]]]);
  });

  it('loses nothing and doubles nothing', () => {
    const games = fc.array(
      fc
        .record({ id: fc.integer({ min: 1, max: 20 }), isSponsored: fc.boolean() })
        .map(({ id, isSponsored }) => game(id, { isSponsored })),
      { maxLength: 12 },
    );
    fc.assert(
      fc.property(fc.array(games, { maxLength: 6 }), (lists) => {
        const charts = lists.map((list, index) => chart(`${index}`, ...list));
        const results = lists.flat().filter(({ isSponsored }) => !isSponsored);
        const list = gather(charts);
        expect(ids(list).sort((a, b) => a - b)).toEqual(
          [...new Set(results.map(({ universeId }) => universeId))].sort((a, b) => a - b),
        );
        expect(list.reduce((sum, { in: places }) => sum + places.length, 0)).toBe(results.length);
        for (const { in: places } of list) {
          expect(places.map(({ place }) => place)).toEqual(places.map(({ place }) => place).sort((a, b) => a - b));
        }
      }),
    );
  });
});

describe('what somebody is looking for', () => {
  it('is nothing until something is asked', () => {
    expect(isAnything({ ...ANYTHING })).toBe(true);
    expect(isAnything({ ...ANYTHING, order: 'name' })).toBe(false);
  });

  it('can be read back only when every part is there and known', () => {
    expect(wish({ ...ANYTHING, text: 'x' })).toEqual({ ...ANYTHING, text: 'x' });
    expect(() => wish({ ...ANYTHING, players: 'lots' })).toThrow();
    expect(() => wish({ text: 'x' })).toThrow();
  });

  it.each(['Tycoon', 'tyco', 'CAFE tycoon', '  cafe!  ', 'café'])('finds "Café: Tycoon" by %j', (text) => {
    expect(fitting([found(1, { name: 'Café: Tycoon' })], { ...ANYTHING, text })).toHaveLength(1);
  });

  it('finds the genre too', () => {
    const list = [found(1, { name: 'Tower', genre: 'Obby & Platformer' }), found(2, { name: 'Tower', genre: 'RPG' })];
    expect(ids(fitting(list, { ...ANYTHING, text: 'obby tower' }))).toEqual([1]);
  });

  it('wants every word of what was typed', () => {
    expect(fitting([found(1, { name: 'Cafe Tycoon' })], { ...ANYTHING, text: 'cafe obby' })).toEqual([]);
  });

  it('finds a sign that is no letter, too', () => {
    const list = [found(1, { name: 'Cafe 🎄' }), found(2, { name: 'Cafe' })];
    expect(ids(fitting(list, { ...ANYTHING, text: ' 🎄 ' }))).toEqual([1]);
    expect(ids(fitting(list, { ...ANYTHING, text: '  ' }))).toEqual([1, 2]);
  });

  it.each<[Wish['players'], number[]]>([
    ['any', [999, 1000, 10_000, 50_000]],
    ['few', [999]],
    ['some', [1000]],
    ['many', [10_000]],
    ['most', [50_000]],
  ])('counts players for "%s"', (players, expected) => {
    const list = [999, 1000, 10_000, 50_000].map((playing) => found(playing, { playing }));
    expect(ids(fitting(list, { ...ANYTHING, players }))).toEqual(expected);
  });

  it('wants a rating of at least that much, and leaves out what has none', () => {
    const list = [found(1), found(2, { rating: 0.79 }), found(3, { rating: 0.8 })];
    expect(ids(fitting(list, { ...ANYTHING, rating: '80' }))).toEqual([3]);
    expect(ids(fitting(list, ANYTHING))).toEqual([1, 2, 3]);
  });

  it('keeps the maturity and one of the genres, and can leave the genres out', () => {
    const list = [
      found(1, { genre: 'Obby', maturity: 'Mild' }),
      found(2, { genre: 'RPG', maturity: 'Mild' }),
      found(3, { genre: 'Obby', maturity: 'Minimal' }),
      found(4, { genre: 'Sports', maturity: 'Mild' }),
    ];
    const looking = { ...ANYTHING, maturity: 'Mild', genres: ['Obby', 'RPG'] };
    expect(ids(fitting(list, looking))).toEqual([1, 2]);
    expect(ids(fitting(list, looking, false))).toEqual([1, 2, 4]);
  });

  const anyFound = fc
    .record({
      universeId: fc.integer({ min: 1, max: 1000 }),
      name: fc.string(),
      playing: fc.nat(100_000),
      rating: fc.option(fc.double({ min: 0, max: 1, noNaN: true })),
      genre: fc.constantFrom('', 'Obby', 'RPG'),
      maturity: fc.constantFrom('', 'Mild'),
    })
    .map((entry) => found(entry.universeId, entry));
  const anyWish: fc.Arbitrary<Wish> = fc.record({
    text: fc.string({ maxLength: 3 }),
    genres: fc.subarray(['Obby', 'RPG']),
    maturity: fc.constantFrom('', 'Mild'),
    players: fc.constantFrom(...PLAYERS),
    rating: fc.constantFrom(...RATINGS),
    time: fc.constantFrom(...TIMES),
    order: fc.constantFrom(...ORDERS),
  });

  it('only ever returns entries that fit, in the order they had', () => {
    fc.assert(
      fc.property(fc.array(anyFound), anyWish, (list, looking) => {
        const kept = fitting(list, looking);
        expect(kept).toEqual(list.filter((entry) => kept.includes(entry)));
        for (const entry of kept) {
          expect(fitting([entry], looking)).toEqual([entry]);
          if (looking.genres.length > 0) expect(looking.genres).toContain(entry.genre);
          if (looking.maturity) expect(entry.maturity).toBe(looking.maturity);
          if (looking.rating !== 'any') expect(entry.rating).toBeGreaterThanOrEqual(Number(looking.rating) / 100);
        }
        for (const entry of list) if (!kept.includes(entry)) expect(fitting([entry], looking)).toEqual([]);
      }),
    );
  });

  it('keeps the same entries in every order', () => {
    fc.assert(
      fc.property(fc.array(anyFound), fc.constantFrom(...ORDERS), (list, order) => {
        const result = sorted(list, order, new Map());
        expect(result).not.toBe(list);
        expect(result).toHaveLength(list.length);
        expect(new Set(result)).toEqual(new Set(list));
      }),
    );
  });
});

const NOW = Date.parse('2026-06-01T00:00:00Z');
const DAY = 86_400_000;
const experience = (extra: Partial<Experience>) =>
  ({ created: NOW, updated: NOW, visits: 0, favoritedCount: 0, ...extra }) as Experience;

describe('what needs more than the charts say', () => {
  it('is the age, and the orders that the charts do not know', () => {
    expect(needsMore(ANYTHING)).toBe(false);
    expect(needsMore({ ...ANYTHING, time: 'new' })).toBe(true);
    expect(ORDERS.filter((order) => needsMore({ ...ANYTHING, order }))).toEqual(['visits', 'newest', 'updated', 'favorites']);
  });

  it.each<[Wish['time'], 'created' | 'updated', number, boolean]>([
    ['any', 'created', 4000, true],
    ['today', 'updated', 0.9, true],
    ['today', 'updated', 1, false],
    ['week', 'updated', 6.9, true],
    ['week', 'updated', 7, false],
    ['new', 'created', 30, true],
    ['new', 'created', 31, false],
    ['year', 'created', 364, true],
    ['year', 'created', 365, false],
    ['old', 'created', 5 * 365, true],
    ['old', 'created', 5 * 365 - 1, false],
  ])('"%s" looks at %s, %d days back: %s', (time, part, days, expected) => {
    expect(inTime(experience({ [part]: NOW - days * DAY }), time, NOW)).toBe(expected);
  });
});

describe('order', () => {
  const list = [
    found(1, { name: 'b', playing: 1, rating: null }),
    found(2, { name: 'c', playing: 3, rating: 0.5 }),
    found(3, { name: 'a', playing: 2, rating: 0.9 }),
  ];
  const more = new Map([
    [1, experience({ visits: 1, created: 1, updated: 3, favoritedCount: 2 })],
    [2, experience({ visits: 2, created: 3, updated: 1, favoritedCount: 1 })],
  ]);

  it.each<[Wish['order'], number[]]>([
    ['place', [1, 2, 3]],
    ['name', [3, 1, 2]],
    ['players', [2, 3, 1]],
    ['rating', [3, 2, 1]],
    // Three has no answer from Roblox, and comes last.
    ['visits', [2, 1, 3]],
    ['newest', [2, 1, 3]],
    ['updated', [1, 2, 3]],
    ['favorites', [1, 2, 3]],
  ])('by %s', (order, expected) => {
    expect(ids(sorted(list, order, more))).toEqual(expected);
    expect(ids(list)).toEqual([1, 2, 3]);
  });
});
