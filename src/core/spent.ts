/** One thing that Robux were spent on. */
export interface Bought {
  at: number;
  /** In Robux, and never negative. */
  amount: number;
  /** Until 2016, things could cost Tickets instead. They are not Robux, so they are not in the sum. */
  tickets: number;
  /** Asset, GamePass, DeveloperProduct and so on, or Trade. */
  type: string;
  id: number;
  name: string;
  /** The experience that it was bought in or for. */
  place: string;
  universe: number;
  /** Who got the Robux. */
  who: string;
}

/** Everything that an account spent, as far as it was read. */
export interface Spent {
  userId: number | null;
  /** When Roblox was last asked. */
  at: number;
  list: Bought[];
}

/**
 * Roblox gives purchases no number, but nobody buys the same thing twice in the
 * same moment. Things can get another name later, so that counts only for what has no number.
 */
export const keyOf = ({ at, amount, tickets, type, id, name }: Bought): string =>
  [at, amount, tickets, type, id || name].join('|');

export interface Share {
  name: string;
  amount: number;
  count: number;
  /** The experience that it is about, or 0. */
  universe: number;
}

export type Part = 'where' | 'kind' | 'year' | 'month';

/** How the parts of a purchase are called when they are added up. */
export type Naming = Record<Part, (thing: Bought) => string>;

/** Adds up by name, the largest first. */
export function shares(list: readonly Bought[], nameOf: (thing: Bought) => string): Share[] {
  const found = new Map<string, Share>();
  for (const thing of list) {
    const name = nameOf(thing);
    const share = found.get(name) ?? { name, amount: 0, count: 0, universe: 0 };
    share.amount += thing.amount;
    share.count++;
    share.universe ||= thing.universe;
    found.set(name, share);
  }
  return [...found.values()].sort((a, b) => b.amount - a.amount || b.count - a.count);
}

export const total = (list: readonly Bought[]): number => list.reduce((sum, { amount }) => sum + amount, 0);

export type Order = 'newest' | 'oldest' | 'most';

export interface Bundle {
  /** The latest of them. */
  thing: Bought;
  count: number;
  amount: number;
  tickets: number;
}

/** The same thing bought many times, as one line. */
export function together(list: readonly Bought[]): Bundle[] {
  const found = new Map<string, Bundle>();
  for (const thing of list) {
    const key = [thing.type, thing.id || thing.name, thing.universe || thing.place].join('|');
    const known = found.get(key);
    if (known) {
      known.count++;
      known.amount += thing.amount;
      known.tickets += thing.tickets;
      if (thing.at > known.thing.at) known.thing = thing;
    } else found.set(key, { thing, count: 1, amount: thing.amount, tickets: thing.tickets });
  }
  return [...found.values()];
}

export function inOrder(list: readonly Bundle[], order: Order): Bundle[] {
  const by: Record<Order, (a: Bundle, b: Bundle) => number> = {
    newest: (a, b) => b.thing.at - a.thing.at,
    oldest: (a, b) => a.thing.at - b.thing.at,
    most: (a, b) => b.amount - a.amount || b.thing.at - a.thing.at,
  };
  return [...list].sort(by[order]);
}
