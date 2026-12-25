import type { Chart } from '../api/charts.ts';
import type { Experience } from '../api/experiences.ts';
import { type Infer, obj, oneOf, some, str } from './schema.ts';

/** One experience with everything that the charts say about it. */
export interface Found {
  universeId: number;
  placeId: number;
  name: string;
  playing: number;
  /** Liked votes as a share of all votes, or null when nobody has voted. */
  rating: number | null;
  genre: string;
  maturity: string;
  /** The charts that it is in, with its best place first. */
  in: { chart: string; place: number }[];
}

/** All charts as one list: every experience once, those with the best places first. */
export function gather(charts: readonly Chart[]): Found[] {
  const all = new Map<number, Found>();
  for (const { sortDisplayName: chart, games } of charts) {
    let place = 0;
    for (const game of games) {
      // What somebody paid for is not a result. Roblox shows it in its own rows.
      if (game.isSponsored) continue;
      place++;
      const votes = game.totalUpVotes + game.totalDownVotes;
      const known = all.get(game.universeId) ?? {
        universeId: game.universeId,
        placeId: game.rootPlaceId,
        name: game.name.trim(),
        playing: game.playerCount,
        rating: votes > 0 ? game.totalUpVotes / votes : null,
        genre: game.genreL1,
        maturity: game.ageRecommendationDisplayName,
        in: [],
      };
      known.in.push({ chart, place });
      all.set(game.universeId, known);
    }
  }
  // Every entry is in one chart at least.
  const best = ({ in: places }: Found) => (places[0] as Found['in'][number]).place;
  for (const entry of all.values()) entry.in.sort((a, b) => a.place - b.place);
  return [...all.values()].sort((a, b) => best(a) - best(b) || b.in.length - a.in.length || b.playing - a.playing);
}

export const PLAYERS = ['any', 'few', 'some', 'many', 'most'] as const;
export const RATINGS = ['any', '70', '80', '90', '95'] as const;
export const TIMES = ['any', 'today', 'week', 'new', 'year', 'old'] as const;
export const ORDERS = ['place', 'players', 'rating', 'visits', 'newest', 'updated', 'favorites', 'name'] as const;

export const wish = obj({
  text: str,
  genres: some(str),
  maturity: str,
  players: oneOf(...PLAYERS),
  rating: oneOf(...RATINGS),
  time: oneOf(...TIMES),
  order: oneOf(...ORDERS),
});
/** What somebody is looking for. */
export type Wish = Infer<typeof wish>;
export const ANYTHING: Wish = {
  text: '',
  genres: [],
  maturity: '',
  players: 'any',
  rating: 'any',
  time: 'any',
  order: 'place',
};

export const isAnything = (looking: Wish): boolean => JSON.stringify(looking) === JSON.stringify(ANYTHING);

const LIMITS: Record<Wish['players'], [from: number, to: number]> = {
  any: [0, Number.POSITIVE_INFINITY],
  few: [0, 1000],
  some: [1000, 10_000],
  many: [10_000, 50_000],
  most: [50_000, Number.POSITIVE_INFINITY],
};

/** Capitals, accents and signs do not matter when somebody types a name. */
const plain = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .toLowerCase();

/** Everything that fits, as far as the charts can tell. `genres` can be left out, to count what is in each. */
export function fitting(list: readonly Found[], looking: Wish, withGenres = true): Found[] {
  const words = plain(looking.text).split(' ').filter(Boolean);
  // Somebody can look for a sign, such as an emoji, that names are otherwise compared without.
  const sign = words.length === 0 ? looking.text.trim() : '';
  const [from, to] = LIMITS[looking.players];
  const least = looking.rating === 'any' ? 0 : Number(looking.rating) / 100;
  return list.filter(
    ({ name, playing, rating, genre, maturity }) =>
      playing >= from &&
      playing < to &&
      (least === 0 || (rating !== null && rating >= least)) &&
      (!looking.maturity || maturity === looking.maturity) &&
      (!withGenres || looking.genres.length === 0 || looking.genres.includes(genre)) &&
      // Who types "obby" also means the ones that are only called so by their genre.
      name.includes(sign) &&
      words.every((word) => plain(`${name} ${genre}`).includes(word)),
  );
}

/** Whether the charts alone cannot answer it. Then every experience has to be asked about. */
export const needsMore = ({ time, order }: Wish): boolean =>
  time !== 'any' || order === 'visits' || order === 'newest' || order === 'updated' || order === 'favorites';

const DAY = 86_400_000;
/** What is new or changed, or old enough to be a classic. */
export function inTime({ created, updated }: Experience, time: Wish['time'], now: number): boolean {
  switch (time) {
    case 'any':
      return true;
    case 'today':
      return now - updated < DAY;
    case 'week':
      return now - updated < 7 * DAY;
    case 'new':
      return now - created < 31 * DAY;
    case 'year':
      return now - created < 365 * DAY;
    case 'old':
      return now - created >= 5 * 365 * DAY;
  }
}

/** Sorts by what is asked for. Without an answer from Roblox, something comes last. */
export function sorted(list: readonly Found[], order: Wish['order'], more: ReadonlyMap<number, Experience>): Found[] {
  if (order === 'place') return [...list];
  if (order === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
  const by: Record<Exclude<Wish['order'], 'place' | 'name'>, (entry: Found) => number> = {
    players: ({ playing }) => playing,
    rating: ({ rating }) => rating ?? -1,
    visits: ({ universeId }) => more.get(universeId)?.visits ?? -1,
    newest: ({ universeId }) => more.get(universeId)?.created ?? -1,
    updated: ({ universeId }) => more.get(universeId)?.updated ?? -1,
    favorites: ({ universeId }) => more.get(universeId)?.favoritedCount ?? -1,
  };
  const value = by[order];
  return [...list].sort((a, b) => value(b) - value(a));
}
