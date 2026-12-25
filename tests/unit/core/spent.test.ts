import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Bought, inOrder, keyOf, shares, together, total } from '../../../src/core/spent.ts';

const thing = (extra: Partial<Bought> = {}): Bought => ({
  at: 1,
  amount: 10,
  tickets: 0,
  type: 'Asset',
  id: 1,
  name: 'Hat',
  place: '',
  universe: 0,
  who: '',
  ...extra,
});

describe('whether two are the same purchase', () => {
  it('goes by everything that never changes, and by the name only without a number', () => {
    expect(keyOf(thing({ name: 'Renamed' }))).toBe(keyOf(thing()));
    const other: Partial<Bought>[] = [
      { at: 2 },
      { amount: 11 },
      { tickets: 1 },
      { type: 'Bundle' },
      { id: 2 },
      { id: 11, amount: 1 },
    ];
    for (const extra of other) expect(keyOf(thing(extra))).not.toBe(keyOf(thing()));
    expect(keyOf(thing({ id: 0, name: 'a' }))).not.toBe(keyOf(thing({ id: 0, name: 'b' })));
  });
});

describe('shares', () => {
  it('adds up by name, the largest first, and then the most bought', () => {
    const list = [
      thing({ name: 'a', amount: 1 }),
      thing({ name: 'b', amount: 1 }),
      thing({ name: 'b', amount: 0 }),
      thing({ name: 'c', amount: 9 }),
    ];
    expect(shares(list, ({ name }) => name)).toEqual([
      { name: 'c', amount: 9, count: 1, universe: 0 },
      { name: 'b', amount: 1, count: 2, universe: 0 },
      { name: 'a', amount: 1, count: 1, universe: 0 },
    ]);
  });

  it('says which experience a part is about, when any of it was bought in one', () => {
    const list = [
      thing({ name: 'a' }),
      thing({ name: 'a', universe: 7 }),
      thing({ name: 'a', universe: 9 }),
      thing({ name: 'b' }),
    ];
    expect(shares(list, ({ name }) => name).map(({ name, universe }) => [name, universe])).toEqual([
      ['a', 7],
      ['b', 0],
    ]);
  });
});

describe('together', () => {
  it('makes one line of the same thing, with the date of the latest', () => {
    const [old, latest, middle] = [thing({ at: 1 }), thing({ at: 9, tickets: 2 }), thing({ at: 5 })];
    expect(together([old, latest, middle])).toEqual([{ thing: latest, count: 3, amount: 30, tickets: 2 }]);
  });

  it('goes by number, and by name when there is none', () => {
    const list = [
      thing({ id: 0, name: 'a', place: 'x' }),
      thing({ id: 0, name: 'b', place: 'x' }),
      thing({ id: 0, name: 'a', place: 'y' }),
      thing({ id: 5, name: 'a', universe: 3 }),
      thing({ id: 5, name: 'renamed', universe: 3 }),
    ];
    expect(together(list).map(({ count }) => count)).toEqual([1, 1, 1, 2]);
  });
});

describe('inOrder', () => {
  it('sorts by date or by what it cost', () => {
    const lines = together([
      thing({ id: 1, at: 1, amount: 5 }),
      thing({ id: 2, at: 3, amount: 5 }),
      thing({ id: 3, at: 2, amount: 7 }),
    ]);
    const ids = (order: 'newest' | 'oldest' | 'most') => inOrder(lines, order).map(({ thing }) => thing.id);
    expect([ids('newest'), ids('oldest'), ids('most')]).toEqual([
      [2, 3, 1],
      [1, 3, 2],
      [3, 2, 1],
    ]);
  });
});

it('never loses or invents a Robux', () => {
  const any = fc.record({ amount: fc.nat(100_000), id: fc.nat(3), name: fc.constantFrom('a', 'b'), at: fc.nat(1000) }).map(thing);
  fc.assert(
    fc.property(fc.array(any), (list) => {
      for (const parts of [shares(list, ({ name }) => name), together(list)]) {
        expect(parts.reduce((sum, { amount }) => sum + amount, 0)).toBe(total(list));
        expect(parts.reduce((sum, { count }) => sum + count, 0)).toBe(list.length);
      }
    }),
  );
});
