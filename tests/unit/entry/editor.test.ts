import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askEditor,
  DONE_EVENT,
  EDITOR_ANSWER,
  EDITOR_EVENT,
  isAccessory,
  MORE_EVENT,
  MOST,
  tellEditor,
  WEAR_EVENT,
} from '../../../src/core/accessories.ts';
import { openEditor, PATIENCE, type Thing, withAccessories } from '../../../src/editor.ts';

const thing = (id: number, type = 8): Thing => ({ id, name: `Thing ${id}`, assetType: { id: type } });
const counts = ({ assetType }: Thing) => isAccessory(assetType.id);
const hats = (...ids: number[]) => ids.map((id) => thing(id));
const ids = (list: unknown) => (list as Thing[]).map(({ id }) => id);

/** Like the function of Roblox: three hats, one of everything else, and the newest first. */
const roblox = (added: Thing, worn: Thing[]) => {
  let left = (added.assetType.id === 8 ? 3 : 1) - 1;
  return [added, ...worn.filter(({ assetType }) => assetType.id !== added.assetType.id || left-- > 0)];
};

describe('what the editor keeps on', () => {
  it('has back what Roblox left out, in its old place', () => {
    const worn = [thing(1), thing(2), thing(3), thing(4), thing(50, 11), thing(5)];
    expect(ids(roblox(thing(9), worn))).toEqual([9, 1, 2, 50]);
    expect(ids(withAccessories(roblox(thing(9), worn), thing(9), worn))).toEqual([9, 1, 2, 3, 4, 50, 5]);
  });

  it('lets go of what was on for longest when there are too many', () => {
    const worn = hats(10, 9, 8, 7, 6, 5, 4, 3, 2, 1);
    expect(ids(withAccessories(roblox(thing(11), worn), thing(11), worn))).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    // The same when Roblox puts new things at the end.
    const other = [...worn].reverse();
    expect(ids(withAccessories(hats(1, 2, 11), thing(11), other))).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('keeps the things that Roblox made of them', () => {
    const changed = { ...thing(1), meta: { order: 3 } };
    const list = withAccessories([thing(9), changed, thing(70, 11)], thing(9), hats(1, 2)) as Thing[];
    expect(list[1]).toBe(changed);
    expect(ids(list)).toEqual([9, 1, 2, 70]);
  });

  it.each([
    ['clothes are put on', [thing(9, 11)], thing(9, 11), hats(1)],
    ['the new thing was refused', hats(1), thing(9), hats(1, 2)],
    ['nothing was left out', hats(9, 1), thing(9), hats(1)],
    ['there is no list', null, thing(9), hats(1)],
    ['there is no list of what is worn', hats(9), thing(9), undefined],
    ['the list has something odd in it', [thing(9), { id: 'x' }], thing(9), hats(1)],
    ['the new thing is odd', hats(9), { id: 9 }, hats(1)],
    ['Roblox itself allows more than ten', hats(20, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10), thing(20), hats(1, 11)],
  ])('is up to Roblox alone when %s', (_, result, added, worn) => {
    expect(withAccessories(result, added, worn)).toBe(result);
  });

  it('never loses, doubles or invents anything', () => {
    const any = fc.record({ id: fc.integer({ min: 1, max: 40 }), type: fc.constantFrom(8, 41, 46, 47, 11, 12, 64, 72) });
    const list = fc.uniqueArray(any, { selector: ({ id }) => id, maxLength: 25 });
    fc.assert(
      fc.property(list, any, fc.boolean(), (all, one, atEnd) => {
        const added = thing(one.id, one.type);
        const worn = all.filter(({ id }) => id !== one.id).map(({ id, type }) => thing(id, type));
        const result = atEnd ? roblox(added, [...worn].reverse()).reverse() : roblox(added, worn);
        const mine = withAccessories(result, added, worn) as Thing[];
        expect(new Set(ids(mine)).size).toBe(mine.length);
        // Everything that Roblox kept is there, and the rest is accessories that were on.
        expect(result.every((kept) => mine.includes(kept))).toBe(true);
        expect(mine.every((kept) => result.includes(kept) || (worn.includes(kept) && counts(kept)))).toBe(true);
        const [before, after] = [result, mine].map((each) => each.filter(counts).length) as [number, number];
        expect(after).toBeLessThanOrEqual(Math.max(MOST, before));
        if (counts(added)) expect(after).toBe(Math.max(before, Math.min(MOST, 1 + worn.filter(counts).length)));
      }),
    );
  });
});

describe('inside the page', () => {
  const define = Object.defineProperty;
  const gone = new Set<() => void>();
  let wanted: boolean;

  beforeEach(() => {
    wanted = true;
    // The document outlives a test, so the listeners have to be taken off again.
    const listen = document.addEventListener.bind(document);
    const spy = vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
      gone.add(() => document.removeEventListener(type, listener));
      listen(type, listener, options);
    });
    document.addEventListener(MORE_EVENT, (event) => wanted && event.preventDefault());
    openEditor();
    spy.mockRestore();
  });

  afterEach(() => {
    Object.defineProperty = define;
    for (const leave of gone) leave();
    gone.clear();
  });

  type Exports = { addAssetToAvatar: (added: Thing, worn: Thing[]) => Thing[] };
  const WORN = hats(1, 2, 3, 4);

  it.each([
    ['a getter', { enumerable: true, configurable: true, get: () => roblox }],
    ['a value', { enumerable: true, value: roblox }],
  ])('lifts the limits of a function that comes as %s', (_, descriptor) => {
    expect(askEditor().open).toBe(false);
    const made = Object.defineProperty({}, 'addAssetToAvatar', descriptor) as Exports;
    expect(made.addAssetToAvatar).toBe(made.addAssetToAvatar);
    // There can be more than one, so it counts only once the editor uses it.
    expect(askEditor().open).toBe(false);
    expect(made.addAssetToAvatar(thing(9), WORN)).toHaveLength(5);
    expect(askEditor().open).toBe(true);
    wanted = false;
    expect(made.addAssetToAvatar(thing(9), WORN)).toEqual(roblox(thing(9), WORN));
  });

  it('leaves everything else alone', () => {
    const made = Object.defineProperty({}, 'other', { get: () => 5 }) as { other: number };
    expect(made.other).toBe(5);
    expect(Object.defineProperty({}, 'addAssetToAvatar', { value: 5 })).toHaveProperty('addAssetToAvatar', 5);
    const later = Object.defineProperty({}, 'addAssetToAvatar', { get: () => undefined }) as Exports;
    expect(later.addAssetToAvatar).toBeUndefined();
    expect(Object.defineProperty({}, 'addAssetToAvatar', { enumerable: true })).toHaveProperty('addAssetToAvatar', undefined);
    expect(() => Object.defineProperty({}, 'addAssetToAvatar', null as never)).toThrow(TypeError);
    expect(askEditor().open).toBe(false);
  });

  it('gives the answer of Roblox when something goes wrong, and its errors too', () => {
    const made = Object.defineProperty({}, 'addAssetToAvatar', { value: roblox }) as Exports;
    vi.spyOn(document, 'dispatchEvent').mockImplementation(() => {
      throw new Error('odd');
    });
    expect(made.addAssetToAvatar(thing(9), WORN)).toEqual(roblox(thing(9), WORN));
    expect(() => made.addAssetToAvatar(null as never, WORN)).toThrow(TypeError);
  });

  it.each([
    ['in place of its kind', [true, false]],
    ['without limits', [false, true]],
  ])('leaves an outfit as it is, which Roblox puts on %s', (_, how) => {
    const made = Object.defineProperty({}, 'addAssetToAvatar', { value: roblox }) as {
      addAssetToAvatar: (...args: unknown[]) => Thing[];
    };
    expect(made.addAssetToAvatar(thing(9), WORN, ...how)).toEqual(roblox(thing(9), WORN));
    expect(made.addAssetToAvatar(thing(9), WORN, false, false)).toHaveLength(5);
  });

  describe('the editor itself', () => {
    let list: unknown;
    let busy: boolean;
    /** What the functions of the editor were called with. */
    let calls: [name: string, ...args: unknown[]][];
    let done: number;
    let answer: () => unknown;
    const on = () => askEditor().worn?.map(({ id }) => id);
    const tick = (time = 30) => vi.advanceTimersByTimeAsync(time);

    /**
     * The way in which React keeps its parts. The page holds on to an old copy
     * of some of them, and there are others beside the way down.
     */
    function react(change: object = {}) {
      document.body.innerHTML = '<div class="left-wrapper"></div>';
      const call =
        (name: string, next?: (...args: never[]) => unknown) =>
        (...args: never[]) => {
          calls.push([name, ...args]);
          if (next) list = next(...args);
          return answer();
        };
      const worn = () => ({ currentlyWornAssetsList: list });
      const hands = () => ({
        avatarCallLimiterItemCardsDisabled: busy,
        wearAsset: call('wear', (added: Thing) => [added, ...(list as Thing[])]),
        removeAsset: call('remove', (gone: Thing) => (list as Thing[]).filter(({ id }) => id !== gone.id)),
        setWearingAssets: call('set', (all: Thing[]) => all),
        ...change,
      });
      const props = (value: () => unknown) => ({
        get memoizedProps() {
          return { value: value() };
        },
      });
      const root: Record<string, unknown> = { stateNode: {} };
      const outer: Record<string, unknown> = { memoizedProps: { value: { currentlyWornAssetsList: hats(99) } }, return: root };
      const inner: Record<string, unknown> = Object.assign(Object.create(props(hands)), { return: outer });
      const outerNow = Object.assign(Object.create(props(worn)), { alternate: outer, child: { sibling: inner } });
      (root['stateNode'] as Record<string, unknown>)['current'] = { child: { memoizedProps: null, sibling: outerNow } };
      Object.assign(document.querySelector('.left-wrapper') as Element, { __reactFiber$abc: inner });
    }

    beforeEach(() => {
      vi.useFakeTimers();
      list = WORN;
      busy = false;
      calls = [];
      done = 0;
      answer = () => undefined;
      const count = () => done++;
      document.addEventListener(DONE_EVENT, count);
      gone.add(() => document.removeEventListener(DONE_EVENT, count));
    });

    it('says what is on at this moment', () => {
      react();
      expect(askEditor()).toEqual({
        open: false,
        worn: WORN.map(({ id }) => ({ id, name: `Thing ${id}`, type: 8 })),
        busy: false,
        waiting: new Map(),
      });
      busy = true;
      expect(askEditor().busy).toBe(true);
      list = [{ id: 5, assetType: { id: 11 } }];
      expect(askEditor().worn).toEqual([{ id: 5, name: '', type: 11 }]);
    });

    it('is not known on another kind of page', () => {
      expect(askEditor().worn).toBeNull();
      document.body.innerHTML = '<div class="left-wrapper"></div>';
      expect(askEditor().worn).toBeNull();
      list = 'nothing';
      react();
      expect(askEditor().worn).toBeNull();
      list = WORN;
      for (const name of ['wearAsset', 'removeAsset', 'setWearingAssets']) {
        react({ [name]: 'no function' });
        expect(askEditor().worn).toBeNull();
      }
    });

    it('is a mystery when it cannot even be looked at', async () => {
      react();
      const part = document.querySelector('.left-wrapper') as unknown as Record<string, unknown>;
      Object.defineProperty(part, '__reactFiber$abc', {
        enumerable: true,
        get() {
          throw new Error('odd');
        },
      });
      expect(askEditor().worn).toBeNull();
      tellEditor([[1, false]]);
      expect(askEditor().waiting.size).toBe(0);
      expect(done).toBe(1);
    });

    it('takes one thing off and puts it back on the way that its cards do', async () => {
      react();
      askEditor();
      tellEditor([[2, false]]);
      expect(calls).toEqual([['remove', WORN[1]]]);
      expect(on()).toEqual([1, 3, 4]);
      await tick();
      expect(done).toBe(1);
      tellEditor([[2, true]]);
      // The very same thing, with everything that Roblox wrote down about it, and past the limits.
      expect(calls.at(-1)?.[1]).toBe(WORN[1]);
      expect(calls.at(-1)?.[2]).toBe(true);
      expect(on()).toEqual([2, 1, 3, 4]);
    });

    it('keeps the limits of Roblox for clothes', async () => {
      list = [thing(1, 11), thing(2, 12)];
      react();
      askEditor();
      tellEditor([[1, false]]);
      await tick();
      tellEditor([[1, true]]);
      expect(calls.at(-1)).toEqual(['wear', thing(1, 11), false]);
    });

    it('changes many things in one go', async () => {
      react();
      askEditor();
      list = hats(3, 4, 5);
      askEditor();
      tellEditor([
        [1, true],
        [2, true],
        [5, false],
        [3, true],
      ]);
      expect(calls).toEqual([['set', [WORN[0], WORN[1], ...hats(3, 4)]]]);
    });

    it('does one thing after the other, each when Roblox is done with the one before', async () => {
      react();
      busy = true;
      tellEditor([[1, false]]);
      tellEditor([[2, false]]);
      expect(calls).toHaveLength(0);
      expect([...askEditor().waiting]).toEqual([
        [1, false],
        [2, false],
      ]);
      await tick(300);
      expect(calls).toHaveLength(0);
      busy = false;
      await tick();
      expect(calls).toHaveLength(1);
      busy = true;
      await tick(300);
      expect(done).toBe(1);
      expect([...askEditor().waiting]).toEqual([[2, false]]);
      busy = false;
      await tick(90);
      expect(calls.map(([name]) => name)).toEqual(['remove', 'remove']);
      expect(askEditor().waiting.size).toBe(0);
      expect(on()).toEqual([3, 4]);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('waits until the change can be seen, and not for ever', async () => {
      react({ removeAsset: () => undefined });
      tellEditor([[1, false]]);
      tellEditor([[2, false]]);
      await tick(PATIENCE - 100);
      expect(askEditor().waiting.size).toBe(2);
      await tick(200);
      // The next one still has its turn.
      expect([...askEditor().waiting]).toEqual([[2, false]]);
      await tick(PATIENCE + 100);
      expect(askEditor().waiting.size).toBe(0);
      expect(done).toBe(2);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('drops nothing while Roblox takes long to save', async () => {
      react();
      busy = true;
      tellEditor([[1, false]]);
      await tick(PATIENCE * 10);
      expect(askEditor().waiting.size).toBe(1);
      busy = false;
      await tick(60);
      expect(on()).toEqual([2, 3, 4]);
    });

    it('gives up on an editor that is gone', async () => {
      tellEditor([[1, false]]);
      await tick(PATIENCE + 100);
      expect(askEditor().waiting.size).toBe(0);
    });

    it('has nothing to do for what is so already, was never seen, or would be too much', async () => {
      list = hats(1, 2);
      react();
      askEditor();
      list = hats(1, 11, 12, 13, 14, 15, 16, 17, 18, 19);
      for (const steps of [[[1, true]], [[77, true]], [[77, false]], [[2, true]], []] as [number, boolean][][]) {
        tellEditor(steps);
        await tick();
      }
      expect(calls).toHaveLength(0);
      expect(done).toBe(5);
    });

    it('leaves it to Roblox to say that something went wrong', async () => {
      react();
      answer = () => Promise.reject(new Error('refused'));
      tellEditor([[1, false]]);
      await tick();
      answer = () => {
        throw new Error('odd');
      };
      tellEditor([[2, false]]);
      await tick(60);
      expect(done).toBe(2);
      expect(askEditor().waiting.size).toBe(0);
    });

    it.each(['{', 'null', '[1]', '[["1",true]]', '[[1,"yes"]]', '{"id":1,"on":true}'])(
      'does not take %s for a wish',
      (detail) => {
        react();
        document.dispatchEvent(new CustomEvent(WEAR_EVENT, { detail }));
        expect(askEditor().waiting.size).toBe(0);
        expect(done).toBe(0);
      },
    );
  });
});

describe('the question to the page', () => {
  it('is answered before it returns', () => {
    const listen = () => document.dispatchEvent(new CustomEvent(EDITOR_ANSWER, { detail: '{"open":true}' }));
    document.addEventListener(EDITOR_EVENT, listen);
    expect(askEditor()).toEqual({ open: true, worn: null, busy: false, waiting: new Map() });
    document.removeEventListener(EDITOR_EVENT, listen);
  });
});
