import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askEditor,
  EDITOR_ANSWER,
  EDITOR_EVENT,
  isAccessory,
  MORE_EVENT,
  MOST,
  type Thing,
  tellEditor,
  WEAR_EVENT,
} from '../../../src/core/accessories.ts';
import { openEditor, withAccessories } from '../../../src/editor.ts';

const thing = (id: number, type = 8): Thing => ({ id, assetType: { id: type } });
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
        expect(mine.every((kept) => result.includes(kept) || (worn.includes(kept) && isAccessory(kept)))).toBe(true);
        const [before, after] = [result, mine].map((each) => each.filter(isAccessory).length) as [number, number];
        expect(after).toBeLessThanOrEqual(Math.max(MOST, before));
        if (isAccessory(added)) expect(after).toBe(Math.max(before, Math.min(MOST, 1 + worn.filter(isAccessory).length)));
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
    expect(() => Object.defineProperty({}, 'addAssetToAvatar', null as never)).toThrow(TypeError);
    expect(askEditor().open).toBe(false);
  });

  it('gives the answer of Roblox when something goes wrong, and its errors too', () => {
    const service = { addAssetToAvatar: roblox };
    vi.stubGlobal('Roblox', { AvatarAccoutrementService: service });
    askEditor();
    vi.spyOn(document, 'dispatchEvent').mockImplementation(() => {
      throw new Error('odd');
    });
    expect(service.addAssetToAvatar(thing(9), WORN)).toEqual(roblox(thing(9), WORN));
    expect(() => service.addAssetToAvatar(null as never, WORN)).toThrow(TypeError);
  });

  it('finds the function that all pages share, once', () => {
    const service = { addAssetToAvatar: roblox };
    vi.stubGlobal('Roblox', { AvatarAccoutrementService: service });
    askEditor();
    const first = service.addAssetToAvatar;
    expect(first).not.toBe(roblox);
    askEditor();
    expect(service.addAssetToAvatar).toBe(first);
    expect(service.addAssetToAvatar(thing(9), WORN)).toHaveLength(5);
    expect(askEditor().open).toBe(true);
  });

  describe('the list of the editor', () => {
    const set = vi.fn();
    /** The way in which React keeps its parts, with an old copy of the one that matters. */
    function react(list: unknown, setter: unknown = set) {
      document.body.innerHTML = '<div class="left-wrapper"></div>';
      const part = (worn: unknown) => ({
        memoizedProps: { value: { currentlyWornAssetsList: worn, setCurrentlyWornAssets: setter } },
      });
      const root: { return?: unknown; stateNode: unknown } = {
        stateNode: { current: { memoizedProps: null, child: { sibling: part(list), child: { memoizedProps: { value: 1 } } } } },
      };
      const old = { ...part(hats(99)), return: root };
      Object.assign(document.querySelector('.left-wrapper') as Element, { __reactFiber$abc: { return: old } });
    }
    beforeEach(() => set.mockReset());

    it('can be read', () => {
      react(WORN);
      expect(askEditor()).toEqual({ open: false, ids: [1, 2, 3, 4] });
    });

    it('is not known on another kind of page', () => {
      expect(askEditor().ids).toBeNull();
      document.body.innerHTML = '<div class="left-wrapper"></div>';
      expect(askEditor().ids).toBeNull();
      react('nothing');
      expect(askEditor().ids).toBeNull();
      react(WORN, 'no function');
      expect(askEditor().ids).toBeNull();
      expect(tellEditor(1, false)).toBe(false);
    });

    it('hears of what was taken off, and put back on', () => {
      react(WORN);
      askEditor();
      expect(tellEditor(2, false)).toBe(true);
      expect(set).toHaveBeenLastCalledWith([WORN[0], WORN[2], WORN[3]]);
      react(hats(1, 3));
      expect(tellEditor(2, true)).toBe(true);
      // The same thing that it knew before, with everything that Roblox wrote down about it.
      expect(set.mock.lastCall?.[0][0]).toBe(WORN[1]);
      expect(ids(set.mock.lastCall?.[0])).toEqual([2, 1, 3]);
    });

    it('does not take what it never knew', () => {
      react(WORN);
      expect(tellEditor(77, true)).toBe(false);
      expect(document.dispatchEvent(new CustomEvent(WEAR_EVENT, { detail: '{', cancelable: true }))).toBe(true);
      expect(set).not.toHaveBeenCalled();
    });

    it('is a mystery when it cannot even be looked at', () => {
      vi.stubGlobal('Roblox', {
        get AvatarAccoutrementService() {
          throw new Error('odd');
        },
      });
      expect(askEditor()).toEqual({ open: false, ids: null });
    });
  });
});

describe('the question to the page', () => {
  it.each([['{'], ['null'], ['{"open":1,"ids":["x"]}'], ['{"ids":5}']])('takes %s for no answer', (detail) => {
    const listen = () => document.dispatchEvent(new CustomEvent(EDITOR_ANSWER, { detail }));
    document.addEventListener(EDITOR_EVENT, listen);
    expect(askEditor()).toEqual({ open: false, ids: null });
    document.removeEventListener(EDITOR_EVENT, listen);
  });
});
