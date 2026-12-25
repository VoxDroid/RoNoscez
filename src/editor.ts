/**
 * Runs inside the page of the avatar editor, and does two things there.
 *
 * When you put something on, Roblox's editor works out the new list and leaves
 * out what is over its own limits. This puts accessories back into that list,
 * up to ten.
 *
 * And it passes a press in the panel of RoNoscez on to the functions that
 * Roblox's own item cards use. What is saved, and how, stays up to Roblox.
 */
import {
  DONE_EVENT,
  EDITOR_ANSWER,
  EDITOR_EVENT,
  isAccessory,
  isStep,
  MORE_EVENT,
  MOST,
  type Step,
  WEAR_EVENT,
} from './core/accessories.ts';

type Call = (this: unknown, ...args: unknown[]) => unknown;

/** Something that is worn, as Roblox's editor has it. There is more in it, which has to stay. */
export interface Thing {
  id: number;
  name?: unknown;
  assetType: { id: number };
}

const ADD = 'addAssetToAvatar';

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;

const isThing = (value: unknown): value is Thing =>
  Number.isSafeInteger(field(value, 'id')) && Number.isSafeInteger(field(field(value, 'assetType'), 'id'));

const isList = (value: unknown): value is Thing[] => Array.isArray(value) && value.every(isThing);
const counts = ({ assetType }: Thing) => isAccessory(assetType.id);

/**
 * Roblox's list with the accessories that it left out, up to ten. When that is
 * too many, the ones that have been on for longest stay out. Anything that
 * does not look as expected gives exactly what Roblox made of it.
 */
export function withAccessories(result: unknown, added: unknown, worn: unknown): unknown {
  if (!isList(result) || !isList(worn) || !isThing(added) || !counts(added)) return result;
  const kept = new Map(result.map((thing) => [thing.id, thing]));
  const mine = kept.get(added.id);
  if (!mine) return result;
  // Roblox puts what is new at one end of the list.
  const newestFirst = result[0]?.id === added.id;
  const lost = worn.filter((thing) => counts(thing) && !kept.has(thing.id));
  const room = Math.max(0, MOST - result.filter(counts).length);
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
  /** Whether Roblox is still saving. Its own cards cannot be pressed then either. */
  busy: boolean;
  wear: Call;
  remove: Call;
  /** Has exactly these things on. */
  set: Call;
}

/**
 * What Roblox's editor hands down to its parts, which React keeps next to the
 * page. React has two copies of everything. The way down from the top is the
 * only one that is sure to lead to the copy that is on the screen.
 */
function readState(): State | null {
  const start = document.querySelector('.left-wrapper');
  const key = start && Object.keys(start).find((name) => name.startsWith('__reactFiber$'));
  if (!key) return null;
  const way: unknown[] = [];
  for (let part = field(start, key); part; part = field(part, 'return')) way.push(part);
  let now = field(field(way.pop(), 'stateNode'), 'current');
  let list: unknown;
  let hands: unknown;
  for (const next of way.reverse()) {
    now = field(now, 'child');
    while (now && now !== next && field(now, 'alternate') !== next) now = field(now, 'sibling');
    const value = field(field(now, 'memoizedProps'), 'value');
    list = field(value, 'currentlyWornAssetsList') ?? list;
    if (field(value, 'removeAsset')) hands = value;
  }
  const [wear, remove, set] = ['wearAsset', 'removeAsset', 'setWearingAssets'].map((name) => field(hands, name) as Call);
  if (!isList(list) || ![wear, remove, set].every((each) => typeof each === 'function')) return null;
  return { list, busy: field(hands, 'avatarCallLimiterItemCardsDisabled') === true, wear, remove, set } as State;
}

/** How often to look whether Roblox is done, and when to give up. The time that it takes to save does not count. */
const TICK = 30;
export const PATIENCE = 2000;

/** Gets everything ready. It has to run before the scripts of the page do. */
export function openEditor(): void {
  /** Whether Roblox's editor really uses the function that was found. There can be more than one. */
  let used = false;
  const wrapped = new WeakMap<object, Call>();
  /** Things as Roblox's editor knows them, to put them back on. */
  const known = new Map<number, Thing>();

  const wrap = (original: Call): Call => {
    const before = wrapped.get(original);
    if (before) return before;
    const call: Call = function (...args) {
      const result = original.apply(this, args);
      try {
        // The feature can be turned off at any time, so it is asked each time.
        if (document.dispatchEvent(new CustomEvent(MORE_EVENT, { cancelable: true }))) return result;
        used = true;
        const [added, worn, replace, unlimited] = args;
        // An outfit takes the place of what is on, and Roblox does not count then.
        return replace || unlimited ? result : withAccessories(result, added, worn);
      } catch {
        return result;
      }
    };
    wrapped.set(original, call);
    wrapped.set(call, call);
    return call;
  };
  const opened = (value: unknown) => (typeof value === 'function' ? wrap(value as Call) : value);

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
            return opened(get.call(this));
          },
        };
      } else if ('value' in descriptor) changed = { ...descriptor, value: opened(descriptor.value) };
    }
    return define.call(Object, target, key, changed) as T;
  };

  const look = () => {
    const state = readState();
    for (const thing of state?.list ?? []) known.set(thing.id, thing);
    return state;
  };

  /** What was asked for, one after the other. The first one stays until it can be seen. */
  const waiting: Step[][] = [];
  /** The list at the moment when the first one was passed on. */
  let before: Thing[] | null = null;
  let since = 0;
  let timer: ReturnType<typeof setTimeout>;
  const next = () => {
    waiting.shift();
    before = null;
    since = Date.now();
    document.dispatchEvent(new CustomEvent(DONE_EVENT));
  };
  /** Passes it on. Says whether there was anything to do. */
  const pass = ({ list, wear, remove, set }: State, steps: Step[]): boolean => {
    const missing = steps.filter(([id, on]) => on !== list.some((thing) => thing.id === id));
    const added = missing.flatMap(([id, on]) => (on && known.get(id)) || []);
    const left = list.filter(({ id }) => !missing.some(([other]) => other === id));
    const [change] = left.length < list.length ? list.filter((thing) => !left.includes(thing)) : added;
    const all = [...added, ...left];
    if (!change || (added.some(counts) && all.filter(counts).length > MOST)) return false;
    let saved: unknown;
    // One thing goes the way of Roblox's own cards, which also knows in what order clothes go over each other.
    if (missing.length > 1) saved = set(all);
    // The second one says that Roblox's own limits do not count. It has that for outfits.
    else saved = added.length > 0 ? wear(change, counts(change)) : remove(change);
    // Roblox says by itself when something went wrong.
    Promise.resolve(saved).catch(() => undefined);
    return true;
  };
  const work = () => {
    const [first] = waiting;
    if (!first) return;
    try {
      const state = look();
      if (state?.busy) since = Date.now();
      if (before && state && state.list !== before) next();
      else if (!before && state && !state.busy) {
        before = state.list;
        if (!pass(state, first)) next();
      }
    } catch {
      next();
    }
    if (Date.now() - since > PATIENCE) next();
    timer = setTimeout(work, TICK);
  };

  document.addEventListener(EDITOR_EVENT, () => {
    let state: State | null = null;
    try {
      state = look();
    } catch {
      // Then nothing is known about it.
    }
    const worn = state?.list.map(({ id, name, assetType }) => ({ id, name: String(name ?? ''), type: assetType.id }));
    const detail = JSON.stringify({ open: used, worn, busy: state?.busy, waiting: waiting.flat() });
    document.dispatchEvent(new CustomEvent(EDITOR_ANSWER, { detail }));
  });

  document.addEventListener(WEAR_EVENT, (event) => {
    let steps: unknown;
    try {
      steps = JSON.parse(String((event as CustomEvent<unknown>).detail));
    } catch {
      return;
    }
    if (!Array.isArray(steps) || !steps.every(isStep)) return;
    waiting.push(steps);
    if (waiting.length > 1) return;
    since = Date.now();
    clearTimeout(timer);
    work();
  });
}
