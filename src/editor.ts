/**
 * Runs inside the page of the avatar editor. When you put something on,
 * Roblox's editor works out the new list and leaves out what is over its own
 * limits. This puts accessories back into that list, up to ten, and changes
 * nothing else. What is saved, and when, stays up to Roblox's editor.
 */
import { EDITOR_ANSWER, EDITOR_EVENT, isAccessory, MORE_EVENT, MOST, type Thing, WEAR_EVENT } from './core/accessories.ts';

type Call = (this: unknown, ...args: unknown[]) => unknown;

const ADD = 'addAssetToAvatar';

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;

const isThing = (value: unknown): value is Thing =>
  Number.isSafeInteger(field(value, 'id')) && Number.isSafeInteger(field(field(value, 'assetType'), 'id'));

const isList = (value: unknown): value is Thing[] => Array.isArray(value) && value.every(isThing);

/**
 * Roblox's list with the accessories that it left out, up to ten. When that is
 * too many, the ones that have been on for longest stay out. Anything that
 * does not look as expected gives exactly what Roblox made of it.
 */
export function withAccessories(result: unknown, added: unknown, worn: unknown): unknown {
  if (!isList(result) || !isList(worn) || !isThing(added) || !isAccessory(added)) return result;
  const kept = new Map(result.map((thing) => [thing.id, thing]));
  const mine = kept.get(added.id);
  if (!mine) return result;
  // Roblox puts what is new at one end of the list.
  const newestFirst = result[0]?.id === added.id;
  const lost = worn.filter((thing) => isAccessory(thing) && !kept.has(thing.id));
  const room = Math.max(0, MOST - result.filter(isAccessory).length);
  if (lost.length === 0 || room === 0) return result;
  const back = new Map((newestFirst ? lost.slice(0, room) : lost.slice(-room)).map((thing) => [thing.id, thing]));

  kept.delete(added.id);
  const others: Thing[] = [];
  for (const { id } of worn) {
    const thing = kept.get(id) ?? back.get(id);
    if (thing) others.push(thing);
    kept.delete(id);
    back.delete(id);
  }
  others.push(...kept.values());
  return newestFirst ? [mine, ...others] : [...others, mine];
}

interface State {
  list: Thing[];
  set: (list: Thing[]) => unknown;
}

/** How many parts of the page to look through. What we want is near the top. */
const FAR = 5000;

/** The list that Roblox's editor works with, which React keeps next to the page. */
function readState(): State | null {
  const start = document.querySelector('.left-wrapper');
  const key = start && Object.keys(start).find((name) => name.startsWith('__reactFiber$'));
  if (!key) return null;
  let top = field(start, key);
  for (let above = field(top, 'return'); above; above = field(top, 'return')) top = above;
  // React has two copies of everything, and only this one is sure to be up to date.
  const open = [field(field(top, 'stateNode'), 'current')];
  for (let seen = 0; open.length > 0 && seen < FAR; seen++) {
    const part = open.pop();
    const value = field(field(part, 'memoizedProps'), 'value');
    const list = field(value, 'currentlyWornAssetsList');
    const set = field(value, 'setCurrentlyWornAssets');
    if (isList(list) && typeof set === 'function') return { list, set: (next) => set(next) };
    for (const next of [field(part, 'sibling'), field(part, 'child')]) if (next) open.push(next);
  }
  return null;
}

/** Gets everything ready. It has to run before the scripts of the page do. */
export function openEditor(): void {
  /** Whether Roblox's editor really uses the function that was found. There can be more than one. */
  let used = false;
  const wrapped = new WeakMap<object, Call>();
  /** Things as Roblox's editor knows them, to put them back on. */
  const known = new Map<number, Thing>();
  const remember = (list: unknown) => {
    if (isList(list)) for (const thing of list) known.set(thing.id, thing);
  };

  const wrap = (original: unknown): unknown => {
    if (typeof original !== 'function') return original;
    const before = wrapped.get(original);
    if (before) return before;
    const call: Call = function (...args) {
      const result = original.apply(this, args);
      try {
        remember(args[1]);
        remember(result);
        // The feature can be turned off at any time, so it is asked each time.
        const wanted = !document.dispatchEvent(new CustomEvent(MORE_EVENT, { cancelable: true }));
        used = true;
        return wanted ? withAccessories(result, args[0], args[1]) : result;
      } catch {
        return result;
      }
    };
    wrapped.set(original, call);
    wrapped.set(call, call);
    return call;
  };

  // The scripts of the page hand their functions to each other this way.
  const define = Object.defineProperty;
  Object.defineProperty = <T>(target: T, key: PropertyKey, descriptor: PropertyDescriptor & ThisType<unknown>): T => {
    let changed = descriptor;
    if (key === ADD && typeof descriptor === 'object' && descriptor !== null) {
      const { get } = descriptor;
      if (typeof get === 'function') {
        changed = {
          ...descriptor,
          get(this: unknown) {
            return wrap(get.call(this));
          },
        };
      } else if (typeof descriptor.value === 'function') changed = { ...descriptor, value: wrap(descriptor.value) };
    }
    return define.call(Object, target, key, changed) as T;
  };

  /** Older parts of Roblox go through this instead. */
  const wrapShared = () => {
    const service = field((globalThis as { Roblox?: unknown }).Roblox, 'AvatarAccoutrementService') as Record<string, unknown>;
    if (service && Object.getOwnPropertyDescriptor(service, ADD)?.writable) service[ADD] = wrap(service[ADD]);
  };

  document.addEventListener(EDITOR_EVENT, () => {
    let state: State | null = null;
    try {
      wrapShared();
      state = readState();
      remember(state?.list);
    } catch {
      // Then nothing is known about it.
    }
    const detail = JSON.stringify({ open: used, ids: state?.list.map(({ id }) => id) ?? null });
    document.dispatchEvent(new CustomEvent(EDITOR_ANSWER, { detail }));
  });

  document.addEventListener(WEAR_EVENT, (event) => {
    try {
      const { id, on } = JSON.parse(String((event as CustomEvent<unknown>).detail)) as { id: number; on: unknown };
      const state = readState();
      if (!state) return;
      const others = state.list.filter((thing) => thing.id !== id);
      const thing = known.get(id);
      if (on && !thing) return;
      state.set(on && thing ? [thing, ...others] : others);
      event.preventDefault();
    } catch {
      // Not handled, so the page is loaded again instead.
    }
  });
}
