import * as fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EDITOR_ANSWER,
  EDITOR_EVENT,
  type Editor,
  isAccessory,
  MORE_EVENT,
  MOST,
  WEAR_EVENT,
} from '../../../../src/core/accessories.ts';
import { READING, SETTLE, same, swapped, wearing } from '../../../../src/features/marketplace/wear.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const NOW = 'avatar /v2/avatar/avatar';
const SAVE = 'avatar /v2/avatar/set-wearing-assets';
const OWNER = 'users /v1/users/authenticated';
const WHERE = 'https://www.roblox.com/my/avatar';

const asset = (id: number, type: number, meta?: unknown) => ({
  id,
  name: `Thing ${id}`,
  assetType: { id: type, name: 'x' },
  currentVersionId: 1,
  meta,
});
const HAIR = { order: 13, puffiness: 1, version: 1 };
/** A shirt, two hats, layered hair and a jacket. */
const WORN = [asset(1, 11), asset(2, 8), asset(3, 8), asset(4, 41, HAIR), asset(5, 67, { order: 9 })];
type Worn = typeof WORN;

const names = (list: string) => $$(`.rn-wearing ${list} .rn-worn`).map((tile) => tile.title);
const on = () => names('.rn-slots:not(.rn-off)');
const off = () => names('.rn-off');
const count = () => textOf($('.rn-wearing .rn-panel-detail'));
const news = () => $$('.rn-wearing [role=alert]').map(textOf);
const note = () => textOf($('.rn-wearing [role=status]'));
const limits = () => $$('.rn-wearing .rn-note').some((each) => textOf(each).startsWith('Roblox’s editor changed'));
const press = (name: string) => byName(name).click();
const later = async (time = 0) => {
  await vi.advanceTimersByTimeAsync(time);
  // A few steps that wait for nothing but each other.
  for (let step = 0; step < 20; step++) await vi.advanceTimersByTimeAsync(0);
};

let clock = Date.UTC(2026, 0, 1);
let reload: ReturnType<typeof vi.fn>;
/** What the script in the page says, or null when there is none. */
let editor: Editor | null;
let told: unknown[];
let takes: boolean;
let saves: (address: string) => void;

beforeEach(() => {
  reload = vi.fn();
  vi.spyOn(window.location, 'reload').mockImplementation(reload as () => void);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  // Long after whatever the test before this one saved.
  clock += 3_600_000;
  vi.setSystemTime(clock);
  editor = null;
  told = [];
  takes = true;
  const gone = new AbortController();
  document.addEventListener(
    EDITOR_EVENT,
    () => editor && document.dispatchEvent(new CustomEvent(EDITOR_ANSWER, { detail: JSON.stringify(editor) })),
    { signal: gone.signal },
  );
  document.addEventListener(
    WEAR_EVENT,
    (event) => {
      told.push(JSON.parse((event as CustomEvent<string>).detail));
      if (takes) event.preventDefault();
    },
    { signal: gone.signal },
  );
  vi.stubGlobal(
    'PerformanceObserver',
    class {
      seen: (list: { getEntries: () => { name: string }[] }) => void;
      constructor(seen: (list: { getEntries: () => { name: string }[] }) => void) {
        this.seen = seen;
      }
      observe() {
        saves = (name) => this.seen({ getEntries: () => [{ name }] });
      }
      disconnect() {
        saves = () => undefined;
      }
    },
  );
  return () => gone.abort();
});

async function open(routes: Record<string, unknown> = {}) {
  page('<div class="left-wrapper"><div class="section-content"></div></div>');
  const running = await run('wearMore', WHERE, {
    [NOW]: { assets: WORN },
    [OWNER]: { id: 7 },
    [SAVE]: { success: true, invalidAssets: [], invalidAssetIds: [] },
    ...routes,
  });
  await later();
  return running;
}

/** An account that remembers what is saved. */
function account(worn: Worn = WORN) {
  const all = new Map(worn.map((thing) => [thing.id, thing]));
  const state = {
    worn,
    routes: {
      [NOW]: () => ({ assets: state.worn }),
      [SAVE]: ({ body }: { body: { assets: { id: number }[] } }) => {
        state.worn = body.assets.map(({ id }) => all.get(id) ?? asset(id, 8));
        return { success: true };
      },
    },
  };
  return state;
}

describe('what is saved', () => {
  it('leaves everything but the accessories as it is', () => {
    expect(wearing(WORN, [4, 100, 2])).toEqual([
      { id: 1 },
      { id: 5, meta: { order: 9 } },
      { id: 4, meta: HAIR },
      { id: 100 },
      { id: 2 },
    ]);
    expect(wearing(WORN, [])).toEqual([{ id: 1 }, { id: 5, meta: { order: 9 } }]);
    expect(wearing([], [4], asset(4, 41, HAIR))).toEqual([{ id: 4, meta: HAIR }]);
  });

  it('never loses a thing or how it is worn, and never has more than ten accessories', () => {
    const type = fc.constantFrom(8, 41, 42, 43, 44, 45, 46, 47, 57, 58, 11, 12, 27, 50, 67, 78, 79, 97);
    const now = fc.uniqueArray(fc.tuple(fc.integer({ min: 1, max: 50 }), type, fc.option(fc.object(), { nil: undefined })), {
      selector: ([id]) => id,
    });
    fc.assert(
      fc.property(now, fc.array(fc.integer({ min: 1, max: 90 }), { maxLength: 40, size: 'max' }), (things, chosen) => {
        const before = things.map(([id, kind, meta]) => ({ id, name: '', assetType: { id: kind }, meta }));
        const others = before.filter((thing) => !isAccessory(thing));
        const saved = wearing(before, chosen);
        const how = new Map(before.map(({ id, meta }) => [id, meta]));
        expect(saved.slice(0, others.length).map(({ id }) => id)).toEqual(others.map(({ id }) => id));
        expect(saved.slice(others.length).map(({ id }) => id)).toEqual([...new Set(chosen)].slice(0, MOST));
        for (const { id, meta } of saved) expect(meta).toBe(how.get(id));
      }),
    );
  });
});

describe('what Roblox takes off for something new', () => {
  const hat = (id: number) => asset(id, 8);
  it.each<[string, Worn, Worn, boolean]>([
    ['is another of its kind', [hat(1), hat(2)], [hat(3), hat(2)], true],
    ['is of another kind', [asset(1, 41)], [hat(3)], false],
    ['is nothing', [hat(1)], [hat(1), hat(3)], false],
    ['is more than one thing, as with an outfit', [hat(1), hat(2)], [hat(3)], false],
    ['is clothing', [asset(1, 11)], [asset(2, 11)], false],
    [
      'makes room at ten',
      Array.from({ length: 10 }, (_, id) => hat(id + 1)),
      Array.from({ length: 10 }, (_, id) => hat(id + 2)),
      false,
    ],
  ])('%s', (_, before, after, expected) => {
    expect(swapped(before, after)).toBe(expected);
  });
});

describe('whether two avatars are the same', () => {
  it('does not mind the order', () => {
    expect(same([1, 2, 3], [3, 2, 1])).toBe(true);
    expect(same([1, 2, 3], [1, 2])).toBe(false);
    expect(same([1, 2], [1, 3])).toBe(false);
  });
});

describe('the panel beside the avatar', () => {
  it('shows what is on and how much room is left, and saves nothing by itself', async () => {
    editor = { open: true, ids: [1, 2, 3, 4, 5] };
    const { roblox, errors } = await open();
    expect([count(), note()]).toEqual(['3 of 10', 'Hats 2 · Hair 1']);
    expect(on()).toEqual(['Thing 2', 'Thing 3', 'Thing 4']);
    expect($$('.rn-free')).toHaveLength(7);
    expect(off()).toEqual([]);
    expect(textOf($('.rn-rest summary'))).toBe('2 other things');
    expect($$<HTMLAnchorElement>('.rn-rest a').map((link) => link.getAttribute('href'))).toEqual([
      '/catalog/1/item',
      '/catalog/5/item',
    ]);
    expect(limits()).toBe(false);
    expect(roblox.to(SAVE)).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('can try again when Roblox does not answer', async () => {
    let broken = true;
    await open({ [NOW]: () => (broken ? status(500) : { assets: [asset(1, 11)] }) });
    await vi.waitFor(() => expect($$('.rn-wearing .rn-empty')).toHaveLength(1));
    broken = false;
    press('Try again');
    await vi.waitFor(() => expect(count()).toBe('0 of 10'));
    expect($$('.rn-free')).toHaveLength(MOST);
  });

  it('wants more than the limits of Roblox only while it is on', async () => {
    const wanted = () => !document.dispatchEvent(new CustomEvent(MORE_EVENT, { cancelable: true }));
    expect(wanted()).toBe(false);
    const { stop } = await open();
    expect(wanted()).toBe(true);
    stop();
    expect(wanted()).toBe(false);
  });

  it('asks nothing more after somebody left', async () => {
    const { roblox, stop, errors } = await open({ [NOW]: () => new Promise(() => undefined) });
    stop();
    await later(SETTLE);
    expect(roblox.to(NOW)).toHaveLength(1);
    expect(errors).toEqual([]);
  });
});

describe("what Roblox's own editor saves", () => {
  const SAVED = 'https://avatar.roblox.com/v2/avatar/set-wearing-assets';

  it('is shown, with what came off', async () => {
    const { worn, routes } = account();
    const state = { worn };
    const { roblox } = await open({ ...routes, [NOW]: () => ({ assets: state.worn }) });
    state.worn = [asset(6, 8), ...WORN.filter(({ id }) => id !== 2)];
    saves('https://avatar.roblox.com/v2/avatar/avatar');
    await later(SETTLE);
    expect(roblox.to(NOW)).toHaveLength(1);
    saves(SAVED);
    saves(SAVED);
    await later(SETTLE);
    expect(roblox.to(NOW)).toHaveLength(2);
    expect(on()).toEqual(['Thing 6', 'Thing 3', 'Thing 4']);
    expect(off()).toEqual(['Thing 2']);
    // On again, so it is no longer off.
    state.worn = WORN;
    saves(SAVED);
    await later(SETTLE);
    expect([on(), off()]).toEqual([['Thing 2', 'Thing 3', 'Thing 4'], ['Thing 6']]);
  });

  it('is asked for again when Roblox still gives the old list', async () => {
    editor = { open: true, ids: [1, 2, 3, 4, 5] };
    const lists = [WORN, WORN, [...WORN, asset(6, 8)]];
    await open({ [NOW]: () => ({ assets: lists.length > 1 ? lists.shift() : lists[0] }) });
    editor.ids = [1, 2, 3, 4, 5, 6];
    saves(SAVED);
    await later(400);
    expect(count()).toBe('3 of 10');
    await later(SETTLE);
    expect(count()).toBe('4 of 10');
  });

  it('tells when the limits of Roblox are back, until they are lifted after all', async () => {
    let now: Worn = WORN;
    editor = { open: false, ids: null };
    await open({ [NOW]: () => ({ assets: now }) });
    const save = async (next: Worn) => {
      now = next;
      saves(SAVED);
      await later(SETTLE);
    };
    await save([...WORN, asset(6, 8)]);
    expect(limits()).toBe(false);
    // Three hats were on, and the new one took the place of another.
    const swap = [...WORN.filter(({ id }) => id !== 2), asset(6, 8), asset(7, 8)];
    editor.open = true;
    await save(swap);
    expect(limits()).toBe(false);
    editor.open = false;
    await save([...swap.filter(({ id }) => id !== 3), asset(2, 8)]);
    expect(limits()).toBe(true);
    await save(swap.filter(({ id }) => id !== 3));
    expect(limits()).toBe(true);
    editor.open = true;
    await save(swap);
    expect(limits()).toBe(false);
  });

  it('belongs to somebody else after another account signed in', async () => {
    let owner = 7;
    let now: Worn = WORN;
    const { roblox } = await open({
      [NOW]: () => ({ assets: now }),
      [OWNER]: () => ({ id: owner }),
      [SAVE]: { success: true },
    });
    owner = 8;
    now = [asset(30, 8), asset(31, 8)];
    saves(SAVED);
    await later(SETTLE);
    expect([on(), off(), limits()]).toEqual([['Thing 30', 'Thing 31'], [], false]);
    press('Take off Thing 30');
    await later(SETTLE);
    expect(roblox.to(SAVE).map(({ body }) => body)).toEqual([{ assets: [{ id: 31 }] }]);
  });

  it('is believed in the end, also when the editor shows something else', async () => {
    editor = { open: true, ids: [99] };
    const { roblox } = await open();
    saves(SAVED);
    await later(400 + 2 * SETTLE);
    expect(roblox.to(NOW)).toHaveLength(4);
    expect(count()).toBe('3 of 10');
  });

  it('is left alone when Roblox does not answer', async () => {
    let broken = false;
    const { roblox, errors } = await open({ [NOW]: () => (broken ? status(400) : { assets: WORN }) });
    broken = true;
    saves(SAVED);
    await later(SETTLE);
    expect(roblox.to(NOW)).toHaveLength(2);
    expect(count()).toBe('3 of 10');
    expect(errors).toEqual([]);
  });
});

describe('a press on something', () => {
  it('takes it off with one request, tells the editor, and can be taken back', async () => {
    const { routes } = account();
    const { roblox } = await open(routes);
    press('Take off Thing 4');
    expect(note()).toBe('Saving…');
    // Nothing else can be pressed in the meantime.
    expect($$<HTMLButtonElement>('.rn-worn').every((tile) => tile.disabled)).toBe(true);
    // Also not when a script of the page brings the button back to life.
    byName('Take off Thing 2').disabled = false;
    press('Take off Thing 2');
    await later();
    expect(roblox.to(SAVE).map(({ body }) => body)).toEqual([
      { assets: [{ id: 1 }, { id: 5, meta: { order: 9 } }, { id: 2 }, { id: 3 }] },
    ]);
    expect([count(), on(), off()]).toEqual(['2 of 10', ['Thing 2', 'Thing 3'], ['Thing 4']]);
    expect(told).toEqual([{ id: 4, on: false }]);
    expect(document.activeElement).toBe(byName('Put Thing 4 back on'));
    press('Put Thing 4 back on');
    // Roblox gets the time to know about the first one everywhere.
    await later(SETTLE - 1);
    expect(roblox.to(SAVE)).toHaveLength(1);
    await later(1);
    expect(roblox.to(SAVE)[1]?.body).toEqual({
      assets: [{ id: 1 }, { id: 5, meta: { order: 9 } }, { id: 4, meta: HAIR }, { id: 2 }, { id: 3 }],
    });
    expect([on(), off()]).toEqual([['Thing 4', 'Thing 2', 'Thing 3'], []]);
    expect(told[1]).toEqual({ id: 4, on: true });
    expect(reload).not.toHaveBeenCalled();
  });

  it('loads the page again when the editor cannot be told', async () => {
    takes = false;
    await open(account().routes);
    press('Take off Thing 2');
    await later();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('leaves another page alone', async () => {
    takes = false;
    const { roblox } = await open(account().routes);
    press('Take off Thing 2');
    history.replaceState(null, '', '/home');
    await later();
    expect([roblox.to(SAVE).length, told.length]).toEqual([1, 1]);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ['clothes were put on', { assets: [...WORN, asset(6, 12)] }, 7],
    ['a hat was put on', { assets: [...WORN, asset(6, 8)] }, 7],
    ['Roblox leaves something out', { assets: WORN.slice(1) }, 7],
    ['Roblox says there is nothing', { assets: [] }, 7],
    ['somebody else signed in', { assets: WORN }, 8],
  ])('saves nothing when %s in the meantime', async (_, next, user) => {
    let now: unknown = { assets: WORN };
    let owner = 7;
    const { roblox } = await open({ [NOW]: () => now, [OWNER]: () => ({ id: owner }) });
    press('Take off Thing 2');
    now = next;
    owner = user;
    await later(2 * SETTLE);
    expect(news()).toEqual([expect.stringMatching(/^Nothing was saved, because your avatar or account changed in the meantime/)]);
    expect(roblox.to(SAVE)).toEqual([]);
    expect([told, reload.mock.calls]).toEqual([[], []]);
  });

  it('saves nothing while the editor shows something else than Roblox', async () => {
    editor = { open: true, ids: [1, 2, 3, 4, 5] };
    const { roblox } = await open();
    // Put on a moment ago, and Roblox does not give it back yet: a save would take it off again.
    editor.ids = [1, 2, 3, 4, 5, 6];
    press('Take off Thing 2');
    await later(2 * SETTLE);
    expect(news()).toHaveLength(1);
    expect(roblox.to(SAVE)).toEqual([]);
  });

  it('saves nothing either when the editor was not ready at first', async () => {
    const { roblox } = await open();
    editor = { open: true, ids: [1, 2, 3, 4, 5, 6] };
    press('Take off Thing 2');
    await later(2 * SETTLE);
    expect(news()).toHaveLength(1);
    expect(roblox.to(SAVE)).toEqual([]);
  });

  it.each([
    ['put something on', [1, 2, 3, 4, 5, 6]],
    ['cannot be read any more', null],
  ])('says that something may be lost when the editor %s at the same moment', async (_, ids) => {
    editor = { open: true, ids: [1, 2, 3, 4, 5] };
    let finish: (value: unknown) => void = () => undefined;
    await open({ [SAVE]: () => new Promise((resolve) => (finish = resolve)) });
    press('Take off Thing 2');
    await later();
    editor.ids = ids;
    finish({ success: true });
    await later();
    expect(news()).toEqual([expect.stringMatching(/^Roblox’s editor saved something at the same moment/)]);
    expect(told).toEqual([]);
    await later(READING);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('is waited for when the feature is turned off and on in the meantime', async () => {
    const { worn, routes } = account();
    let finish: () => void = () => undefined;
    const slow = {
      ...routes,
      [SAVE]: (call: { body: { assets: { id: number }[] } }) =>
        new Promise((resolve) => (finish = () => resolve(routes[SAVE](call)))),
    };
    expect(worn).toBe(WORN);
    const first = await open(slow);
    press('Take off Thing 2');
    await later();
    first.stop();
    await open(slow);
    expect($$('.rn-worn')).toEqual([]);
    finish();
    await later();
    expect(on()).toEqual(['Thing 3', 'Thing 4']);
  });

  it('does not put an eleventh on', async () => {
    const ten = Array.from({ length: 10 }, (_, index) => asset(20 + index, 8));
    let now: Worn = [asset(2, 8)];
    const { roblox } = await open({ [NOW]: () => ({ assets: now }) });
    now = ten;
    saves('https://avatar.roblox.com/v2/avatar/set-wearing-assets');
    await later(SETTLE);
    expect(off()).toEqual(['Thing 2']);
    expect(byName('Put Thing 2 back on').disabled).toBe(true);
    // Also when it got full only after the button was drawn.
    byName('Put Thing 2 back on').disabled = false;
    press('Put Thing 2 back on');
    await later(SETTLE);
    expect(news()).toEqual(['Take something off to add more.']);
    expect(roblox.to(SAVE)).toEqual([]);
  });

  it.each([
    ['a thing without a number', { assets: [...WORN, { name: 'broken' }] }],
    ['no list', {}],
  ])('saves nothing when Roblox answers with %s', async (_, odd) => {
    let now: unknown = { assets: WORN };
    const { roblox } = await open({ [NOW]: () => now });
    now = odd;
    press('Take off Thing 2');
    await later();
    expect(news()).toEqual(['Nothing was saved, because Roblox did not answer as it should.']);
    expect(roblox.to(SAVE)).toEqual([]);
  });

  it.each([
    ['says no', { success: false }, 'Roblox did not accept all of this.'],
    ['leaves something out', { success: true, invalidAssetIds: [3] }, 'Roblox did not accept all of this.'],
    ['breaks', status(500), 'Roblox did not say whether this was saved.'],
    ['says something odd', { hello: 1 }, 'Roblox did not say whether this was saved.'],
  ])('says what happened when Roblox %s, and then loads the page again', async (_, answer, text) => {
    const { roblox } = await open({ [SAVE]: answer });
    press('Take off Thing 2');
    await later(READING - 1);
    expect(news()).toEqual([text]);
    expect(roblox.to(SAVE)).toHaveLength(1);
    expect([told, reload.mock.calls]).toEqual([[], []]);
    await later(1);
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    ['is busy', 429, 1],
    ['says that nobody is signed in', 401, 1],
    ['does not allow it', 403, 2],
  ])('knows that nothing was saved when Roblox %s', async (_, code, times) => {
    const { roblox } = await open({ [SAVE]: status(code) });
    press('Take off Thing 2');
    await later(READING);
    expect(news()).toEqual(['Nothing was saved, because Roblox did not answer as it should.']);
    expect(roblox.to(SAVE)).toHaveLength(times);
    expect(reload).not.toHaveBeenCalled();
    // The message goes away with the next press.
    press('Take off Thing 2');
    expect(news()).toEqual([]);
  });

  it('looks again who is signed in before it tries again with a new token', async () => {
    let owner = 7;
    const { roblox } = await open({
      [OWNER]: () => ({ id: owner }),
      [SAVE]: () => {
        owner = 8;
        return status(403, { 'x-csrf-token': 'of somebody else' });
      },
    });
    press('Take off Thing 2');
    await later();
    expect(news()).toEqual([expect.stringMatching(/^Nothing was saved, because your avatar or account changed in the meantime/)]);
    expect(roblox.to(SAVE)).toHaveLength(1);
  });

  it('gets a new token when it needs one', async () => {
    let turns = 0;
    const { roblox } = await open({
      [SAVE]: () => (++turns === 1 ? status(403, { 'x-csrf-token': 'new' }) : { success: true }),
    });
    press('Take off Thing 2');
    await later();
    expect(news()).toEqual([]);
    expect([roblox.to(SAVE).length, told.length]).toEqual([2, 1]);
  });

  it('sends nothing when somebody leaves before the check is done', async () => {
    let answer: (value: unknown) => void = () => undefined;
    let slow = false;
    const { roblox, stop } = await open({
      [NOW]: () => (slow ? new Promise((resolve) => (answer = resolve)) : { assets: WORN }),
    });
    slow = true;
    press('Take off Thing 2');
    await later();
    stop();
    answer({ assets: WORN });
    await later(SETTLE);
    expect(roblox.to(SAVE)).toEqual([]);
    expect(reload).not.toHaveBeenCalled();
  });

  it('is not cut off when somebody turns it off while it is being saved', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const { roblox, stop } = await open({ [SAVE]: () => new Promise((resolve) => (finish = resolve)) });
    press('Take off Thing 2');
    await later();
    expect(roblox.to(SAVE)).toHaveLength(1);
    stop();
    finish({ success: true });
    await later();
    // The editor would bring the hat back with its next save if it did not know.
    expect(told).toEqual([{ id: 2, on: false }]);
  });

  it('is not disturbed by an older look at what is worn', async () => {
    const { routes } = account();
    let old: ((value: unknown) => void) | null = null;
    let slow = false;
    await open({ ...routes, [NOW]: () => (slow ? new Promise((resolve) => (old = resolve)) : routes[NOW]()) });
    slow = true;
    saves('https://avatar.roblox.com/v2/avatar/set-wearing-assets');
    await later(SETTLE);
    slow = false;
    press('Take off Thing 2');
    await later(SETTLE);
    expect(off()).toEqual(['Thing 2']);
    (old as unknown as (value: unknown) => void)({ assets: WORN });
    await later();
    expect(off()).toEqual(['Thing 2']);
  });
});
