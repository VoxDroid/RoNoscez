import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Worn } from '../../../../src/core/accessories.ts';
import { type Change, difference, Steps, same } from '../../../../src/features/marketplace/steps.ts';

const thing = (id: number): Worn => ({ id, name: `Thing ${id}`, type: 8 });
const on = (...ids: number[]): Change => ids.map((id) => [thing(id), true]);
const off = (...ids: number[]): Change => ids.map((id) => [thing(id), false]);

describe('a change', () => {
  it('is what was put on and what was taken off', () => {
    const [one, two, three] = [thing(1), thing(2), thing(3)];
    expect(difference([one, two], [three, two])).toEqual([...on(3), ...off(1)]);
    expect(difference([one, two], [two, one])).toEqual([]);
  });

  it('is the same in any order, but not in another size or direction', () => {
    expect(same([...on(1), ...off(2)], [...off(2), ...on(1)])).toBe(true);
    for (const other of [on(1), on(1, 2), [...on(1), ...off(3)]]) expect(same([...on(1), ...off(2)], other)).toBe(false);
  });
});

describe('steps', () => {
  it('lead nowhere at first', () => {
    const steps = new Steps();
    expect([steps.back, steps.forth]).toEqual([null, null]);
  });

  it('go back and forth', () => {
    const steps = new Steps();
    steps.add(on(1));
    steps.add([...on(2), ...off(1)]);
    expect(steps.back).toEqual([...off(2), ...on(1)]);
    steps.move(-1);
    expect(steps.back).toEqual(off(1));
    expect(steps.forth).toEqual([...on(2), ...off(1)]);
    steps.move(-1);
    expect(steps.back).toBeNull();
    expect(steps.forth).toEqual(on(1));
    steps.move(1);
    expect(steps.back).toEqual(off(1));
  });

  it('forget what was undone when something new happens', () => {
    const steps = new Steps();
    steps.add(on(1));
    steps.move(-1);
    steps.add(on(2));
    expect(steps.forth).toBeNull();
    steps.move(-1);
    expect(steps.back).toBeNull();
  });

  it('can go back to what really happened', () => {
    const steps = new Steps();
    steps.add(on(1));
    steps.keep();
    steps.add(on(2));
    steps.move(-1);
    steps.move(-1);
    steps.restore();
    expect(steps.back).toEqual(off(1));
    expect(steps.forth).toBeNull();
  });

  it('reach fifty back', () => {
    const steps = new Steps();
    for (let id = 1; id <= 60; id++) steps.add(on(id));
    let count = 0;
    for (let back = steps.back; back; back = steps.back) {
      steps.move(-1);
      count++;
    }
    expect(count).toBe(50);
    expect(steps.forth).toEqual(on(11));
  });

  it('always lead back to where it began', () => {
    const presses = fc.array(fc.uniqueArray(fc.integer({ min: 1, max: 6 }), { minLength: 1, maxLength: 3 }), { maxLength: 20 });
    fc.assert(
      fc.property(presses, (all) => {
        const steps = new Steps();
        const worn = new Set<number>();
        const make = (change: Change) => {
          for (const [{ id }, isOn] of change) isOn ? worn.add(id) : worn.delete(id);
        };
        for (const ids of all) {
          const change: Change = ids.map((id) => [thing(id), !worn.has(id)]);
          make(change);
          steps.add(change);
        }
        const end = [...worn].sort();
        for (let back = steps.back; back; back = steps.back) {
          make(back);
          steps.move(-1);
        }
        expect(worn.size).toBe(0);
        for (let forth = steps.forth; forth; forth = steps.forth) {
          make(forth);
          steps.move(1);
        }
        expect([...worn].sort()).toEqual(end);
      }),
    );
  });
});
