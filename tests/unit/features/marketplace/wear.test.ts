import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DONE_EVENT,
  EDITOR_ANSWER,
  EDITOR_EVENT,
  KINDS,
  MORE_EVENT,
  WEAR_EVENT,
  type Worn,
} from '../../../../src/core/accessories.ts';
import { arranged, GONE, groupOf, LOADING, SETTLE, swapped } from '../../../../src/features/marketplace/wear.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const NOW = 'avatar /v2/avatar/avatar';
const WHERE = 'https://www.roblox.com/my/avatar';

const thing = (id: number, type: number = KINDS.Hat): Worn => ({ id, name: `Thing ${id}`, type });
const hats = (...ids: number[]) => ids.map((id) => thing(id));
/** Two hats, hair, a shirt, a torso and a way to run. */
const WORN = [thing(2), thing(3), thing(4, KINDS.Hair), thing(1, 11), thing(6, 27), thing(7, 53)];
const ids = (things: readonly Worn[]) => things.map(({ id }) => id);

describe('where something belongs', () => {
  it.each([
    [KINDS.Hat, 'accessories'],
    [11, 'Clothes'],
    [67, 'Clothes'],
    [53, 'Animations'],
    [27, 'Body'],
    [79, 'Body'],
    [999, 'Body'],
  ])('is known of kind %i', (type, group) => {
    expect(groupOf(type)).toBe(group);
  });
});

describe('what is on once everything is done', () => {
  it('keeps its order, with new things last', () => {
    expect(ids(arranged(hats(1, 2, 3), hats(9, 3, 1), new Map()))).toEqual([1, 3, 9]);
  });

  it('has what is still to come, and not what is still to go', () => {
    const waiting = new Map([
      [1, false],
      [5, true],
      [77, true],
    ]);
    expect(ids(arranged(hats(5, 1, 2), hats(1, 2), waiting))).toEqual([5, 2]);
  });
});

describe('one hat in place of another', () => {
  it.each([
    ['a swap', hats(1, 2), hats(1, 3), true],
    ['one more', hats(1), hats(1, 2), false],
    ['one less', hats(1, 2), hats(1), false],
    ['another kind', hats(1), [thing(2, KINDS.Hair)], false],
    ['two at once', hats(1, 2), hats(3, 4), false],
    ['clothes', [thing(1, 11)], [thing(2, 11)], false],
    ['no more room', hats(1, 2, 3, 4, 5, 6, 7, 8, 9, 10), hats(2, 3, 4, 5, 6, 7, 8, 9, 10, 11), false],
  ])('is told from %s', (_, before, after, expected) => {
    expect(swapped(before, after)).toBe(expected);
  });
});

describe('the panel beside the avatar', () => {
  /** What the script in the page says, or null when there is none. */
  let editor: { open: boolean; worn: unknown; busy?: boolean; waiting: [number, boolean][] } | null;
  let told: unknown[];
  let gone: AbortController;

  const names = (list: string) => $$(`.rn-wearing ${list} .rn-worn`).map((tile) => Number(tile.dataset['rnName']?.slice(6)));
  const on = () => names('.rn-slots:not(.rn-off, .rn-tight)');
  const off = () => names('.rn-off');
  const rest = () => names('.rn-tight');
  const count = () => textOf($('.rn-wearing .rn-panel-detail'));
  const line = () => textOf($('.rn-wear-line'));
  const note = () =>
    $$('.rn-wearing .rn-note:not(.rn-wear-line)')
      .filter((each) => !each.hidden)
      .map(textOf);
  const press = (name: string) => byName(name).click();
  const wait = (time = 20) => vi.advanceTimersByTimeAsync(time);
  /** Until what is on counts as saved. */
  const saved = () => wait(SETTLE * 3 + 20);
  const can = (name: string) => !byName<HTMLButtonElement>(name).disabled;

  /** Roblox's editor has something else on, and its cards show it. */
  async function change(worn: Worn[]) {
    if (editor) editor.worn = worn;
    $('#card').classList.toggle('selected');
    await vi.waitFor(async () => {
      await wait();
      expect(new Set([...on(), ...rest()])).toEqual(new Set(ids(worn)));
    });
  }
  /** Does what it was told, as Roblox's editor does. */
  function obey() {
    if (!editor) return;
    let worn = editor.worn as Worn[];
    for (const [id, isOn] of editor.waiting) worn = isOn ? [thing(id), ...worn] : worn.filter((each) => each.id !== id);
    editor = { ...editor, worn, waiting: [] };
    document.dispatchEvent(new CustomEvent(DONE_EVENT));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    editor = { open: true, worn: WORN, waiting: [] };
    told = [];
    gone = new AbortController();
    document.addEventListener(
      EDITOR_EVENT,
      () => editor && document.dispatchEvent(new CustomEvent(EDITOR_ANSWER, { detail: JSON.stringify(editor) })),
      { signal: gone.signal },
    );
    document.addEventListener(
      WEAR_EVENT,
      (event) => {
        const steps = JSON.parse((event as CustomEvent<string>).detail);
        told.push(steps);
        editor?.waiting.push(...steps);
      },
      { signal: gone.signal },
    );
    page('<div class="left-wrapper"><p>Avatar</p></div><button id="card">Card</button>');
  });

  afterEach(() => gone.abort());

  async function start(routes: Record<string, unknown> = {}) {
    const running = await run('wearMore', WHERE, routes);
    await wait(200);
    return running;
  }

  it('shows all that is on with a picture, and how many of each kind', async () => {
    const { errors, roblox } = await start({
      'thumbnails /v1/batch': ({ body }: { body: { requestId: string; targetId: number }[] }) => ({
        data: body.map(({ requestId, targetId }) => ({
          requestId,
          targetId,
          state: 'Completed',
          imageUrl: `https://tr.rbxcdn.com/${targetId}`,
        })),
      }),
    });
    expect($('.left-wrapper').lastElementChild?.className).toContain('rn-wearing');
    expect(on()).toEqual([2, 3, 4]);
    expect(count()).toBe('3 of 10');
    expect($$('.rn-free')).toHaveLength(7);
    expect(line()).toBe('Hats 2 · Hair 1');
    expect(rest()).toEqual([1, 6, 7]);
    const titles = $$('.rn-wearing h3').filter((title) => !title.parentElement?.hidden);
    expect(titles.map(textOf)).toEqual(['Clothes', 'Body and face', 'Animations']);
    await wait(100);
    expect($$('.rn-worn img')).toHaveLength(6);
    expect(note()).toEqual([]);
    // Roblox's editor is all that it asks.
    expect(roblox.to(NOW)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('allows more than the limits of Roblox only while it is on', async () => {
    const asked = () => !document.dispatchEvent(new CustomEvent(MORE_EVENT, { cancelable: true }));
    const { stop } = await start();
    expect(asked()).toBe(true);
    stop();
    expect(asked()).toBe(false);
  });

  it('follows what the cards of Roblox put on and take off', async () => {
    await start();
    await change([thing(9), ...WORN]);
    expect(on()).toEqual([2, 3, 4, 9]);
    expect(count()).toBe('4 of 10');
    await change(WORN.slice(1));
    expect(on()).toEqual([3, 4]);
    expect(off()).toEqual([2, 9]);
    expect($$('.rn-free')).toHaveLength(8);
  });

  it('takes off at once, with the same tile, and tells the editor', async () => {
    await start();
    const tile = byName('Take off Thing 3');
    tile.click();
    expect(told).toEqual([[[3, false]]]);
    expect(on()).toEqual([2, 4]);
    expect(count()).toBe('2 of 10');
    expect(byName('Put Thing 3 back on')).toBe(tile);
    obey();
    expect(off()).toEqual([3]);
    tile.click();
    expect(told.at(-1)).toEqual([[3, true]]);
    expect(on()).toEqual([2, 4, 3]);
    expect(off()).toEqual([]);
  });

  it('takes clothes and the rest off too', async () => {
    await start();
    press('Take off Thing 1');
    expect(told).toEqual([[[1, false]]]);
    expect(rest()).toEqual([6, 7]);
    expect(off()).toEqual([1]);
  });

  it('puts it back when Roblox does not do it', async () => {
    await start();
    press('Take off Thing 2');
    if (editor) editor.waiting = [];
    document.dispatchEvent(new CustomEvent(DONE_EVENT));
    expect(on()).toEqual([3, 4, 2]);
    expect(off()).toEqual([]);
    await saved();
    expect(can('Undo')).toBe(false);
  });

  it('has room for ten, and keeps the last ten that were taken off', async () => {
    if (editor) editor.worn = hats(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11);
    await start();
    expect($$('.rn-free')).toHaveLength(0);
    press('Take off Thing 1');
    expect(can('Put Thing 1 back on')).toBe(false);
    press('Take off Thing 2');
    expect(can('Put Thing 1 back on')).toBe(true);
    for (let id = 3; id <= 11; id++) press(`Take off Thing ${id}`);
    expect(off()).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    expect(line()).toBe('');
  });

  it('puts clothes back on at ten accessories', async () => {
    if (editor) editor.worn = [...hats(1, 2, 3, 4, 5, 6, 7, 8, 9, 10), thing(20, 11)];
    await start();
    press('Take off Thing 20');
    expect(can('Put Thing 20 back on')).toBe(true);
  });

  it('says the name of what the pointer or the keyboard is on', async () => {
    await start();
    const over = (target: Element) => target.dispatchEvent(new Event('pointerover', { bubbles: true }));
    over($('.rn-tight .rn-worn .rn-picture'));
    expect(line()).toBe('Thing 1');
    over($('.rn-free'));
    expect(line()).toBe('Hats 2 · Hair 1');
    byName('Take off Thing 4').dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(line()).toBe('Thing 4');
    $('.rn-wearing').dispatchEvent(new Event('pointerleave'));
    expect(line()).toBe('Hats 2 · Hair 1');
    $('.rn-wear-line').firstChild?.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(line()).toBe('Hats 2 · Hair 1');
  });

  it('keeps the focus on a tile that moves', async () => {
    await start();
    const tile = byName('Take off Thing 3');
    tile.focus();
    tile.click();
    expect(document.activeElement).toBe(tile);
  });

  describe('going back and forth', () => {
    const key = (init: KeyboardEventInit, target: EventTarget = document.body) => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ctrlKey: true, ...init });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };

    it('has nothing to do at first', async () => {
      await start();
      expect([can('Undo'), can('Redo')]).toEqual([false, false]);
      expect(key({ key: 'z' })).toBe(true);
      expect(told).toEqual([]);
    });

    it('undoes and redoes a press', async () => {
      await start();
      press('Take off Thing 3');
      obey();
      press('Undo');
      expect(told.at(-1)).toEqual([[3, true]]);
      expect(on()).toEqual([2, 4, 3]);
      expect([can('Undo'), can('Redo')]).toEqual([false, true]);
      obey();
      press('Redo');
      expect(told.at(-1)).toEqual([[3, false]]);
      expect(on()).toEqual([2, 4]);
      expect([can('Undo'), can('Redo')]).toEqual([true, false]);
    });

    it('undoes a whole outfit of Roblox in one go', async () => {
      await start();
      await saved();
      await change([...hats(8, 9), ...WORN.slice(3)]);
      await saved();
      press('Undo');
      expect(told).toEqual([
        [
          [8, false],
          [9, false],
          [2, true],
          [3, true],
          [4, true],
        ],
      ]);
      expect(on()).toEqual([2, 3, 4]);
    });

    it('has a shirt that made room in the same step', async () => {
      await start();
      await change([thing(8, 11), ...WORN.slice(0, 3), ...WORN.slice(4)]);
      await saved();
      press('Put Thing 1 back on');
      if (editor) editor.waiting = [];
      await change(WORN);
      await saved();
      press('Undo');
      expect(new Set(told.at(-1) as unknown[])).toEqual(
        new Set([
          [1, false],
          [8, true],
        ]),
      );
    });

    it('waits with a step back until a card of Roblox is saved', async () => {
      await start();
      await saved();
      if (editor) editor.busy = true;
      await change([thing(9), ...WORN]);
      await saved();
      expect(can('Undo')).toBe(true);
      press('Undo');
      expect(told).toEqual([]);
      if (editor) editor.busy = false;
      await saved();
      expect(told).toEqual([[[9, false]]]);
    });

    describe('while a card of Roblox is being saved', () => {
      const card = async () => {
        if (editor) editor = { ...editor, busy: true };
        await change([thing(9), ...((editor?.worn ?? []) as Worn[])]);
      };
      const finish = async () => {
        if (editor) editor.busy = false;
        await saved();
        obey();
        await saved();
      };

      it('forgets steps back that lead nowhere', async () => {
        await start();
        await saved();
        await card();
        for (let turn = 0; turn < 3; turn++) press('Undo');
        await finish();
        expect(told).toEqual([[[9, false]]]);
        press('Take off Thing 2');
        obey();
        await saved();
        await saved();
        expect(told).toHaveLength(2);
        expect(on()).toEqual([3, 4]);
      });

      it('does not take back what is pressed after it', async () => {
        await start();
        await saved();
        await card();
        press('Undo');
        press('Take off Thing 2');
        await finish();
        expect(told).toEqual([[[2, false]]]);
        expect(on()).toEqual([3, 4, 9]);
      });

      it('leaves older steps alone when Roblox turns the card down', async () => {
        await start();
        press('Take off Thing 2');
        obey();
        await saved();
        await card();
        press('Undo');
        await change(WORN.slice(1));
        await finish();
        expect(told).toHaveLength(1);
        press('Undo');
        expect(told.at(-1)).toEqual([[2, true]]);
      });
    });

    it('goes on after everything was taken off', async () => {
      if (editor) editor.worn = hats(1, 2);
      await start();
      press('Take off Thing 1');
      obey();
      press('Take off Thing 2');
      obey();
      await saved();
      await change(hats(2));
      await saved();
      press('Undo');
      expect(told.at(-1)).toEqual([[2, false]]);
      obey();
      await saved();
      press('Undo');
      expect(told.at(-1)).toEqual([[2, true]]);
    });

    it('does not count a press that nobody heard', async () => {
      await start();
      await saved();
      const kept = editor;
      editor = null;
      press('Take off Thing 2');
      editor = kept;
      await saved();
      expect(on()).toEqual([2, 3, 4]);
      expect(can('Undo')).toBe(false);
    });

    /** Roblox did not do what was pressed first, but it did the rest. */
    it('does not take off what Roblox refused to take off', async () => {
      await start();
      await saved();
      press('Take off Thing 2');
      press('Take off Thing 3');
      if (editor) editor = { ...editor, worn: WORN.filter(({ id }) => id !== 3), waiting: [] };
      document.dispatchEvent(new CustomEvent(DONE_EVENT));
      page('<button id="elsewhere"></button>');
      $('#elsewhere').click();
      await saved();
      press('Undo');
      expect(told.at(-1)).toEqual([[3, true]]);
      obey();
      await saved();
      expect(can('Undo')).toBe(false);
    });

    it('can try an undo again that Roblox refused', async () => {
      await start();
      press('Take off Thing 3');
      obey();
      await saved();
      press('Undo');
      if (editor) editor.waiting = [];
      document.dispatchEvent(new CustomEvent(DONE_EVENT));
      await saved();
      expect([can('Undo'), can('Redo')]).toEqual([true, false]);
      expect(on()).toEqual([2, 4]);
    });

    it('lists nothing as taken off that Roblox refused to put on', async () => {
      await start();
      press('Take off Thing 3');
      obey();
      await saved();
      // A card of Roblox: a shirt takes the place of the one that is on, and then the save fails.
      await change([...WORN.filter(({ id }) => id !== 1 && id !== 3), thing(20, 11)]);
      expect(off()).toEqual([1, 3]);
      await change(WORN.filter(({ id }) => id !== 3));
      await saved();
      expect(off()).toEqual([3]);
      expect(rest()).toEqual([1, 6, 7]);
    });

    it('never leads back to nothing when Roblox was only late', async () => {
      if (editor) editor.worn = [];
      await start();
      await wait(LOADING + 200);
      await change(WORN);
      await saved();
      expect(can('Undo')).toBe(false);
      press('Take off Thing 3');
      expect(can('Undo')).toBe(true);
    });

    it('brings back more than what is kept in view', async () => {
      const many = Array.from({ length: 14 }, (_, index) => thing(20 + index, index < 9 ? KINDS.Hat : 11));
      if (editor) editor.worn = many;
      await start();
      await change([thing(50)]);
      await saved();
      expect(off()).toHaveLength(10);
      press('Undo');
      expect(on().length + rest().length).toBe(14);
      if (editor) editor = { ...editor, worn: many, waiting: [] };
      document.dispatchEvent(new CustomEvent(DONE_EVENT));
      await saved();
      expect([can('Undo'), can('Redo')]).toEqual([false, true]);
    });

    it('listens to the keyboard', async () => {
      await start();
      press('Take off Thing 3');
      obey();
      expect(key({ key: 'z' })).toBe(true);
      obey();
      expect(on()).toHaveLength(3);
      expect(key({ key: 'Z', shiftKey: true })).toBe(true);
      obey();
      expect(on()).toHaveLength(2);
      expect(key({ key: 'z', ctrlKey: false, metaKey: true })).toBe(true);
      obey();
      expect(key({ key: 'y' })).toBe(true);
      expect(on()).toHaveLength(2);
    });

    it('leaves other keys, and what is typed, alone', async () => {
      await start();
      press('Take off Thing 3');
      obey();
      page('<input id="search"><div role="dialog"><button id="inside"></button></div>');
      const keys: [KeyboardEventInit, EventTarget?][] = [
        [{ key: 'a' }],
        [{ key: 'z', ctrlKey: false }],
        [{ key: 'z', altKey: true }],
        [{ key: 'y', shiftKey: true }],
        [{ key: 'z' }, $('#search')],
        [{ key: 'z' }, $('#inside')],
      ];
      for (const [init, target] of keys) expect(key(init, target)).toBe(false);
      expect(told).toHaveLength(1);
      const listen = (event: Event) => event.preventDefault();
      document.body.addEventListener('keydown', listen);
      key({ key: 'z' });
      document.body.removeEventListener('keydown', listen);
      expect(told).toHaveLength(1);
      key({ key: 'z' }, document);
      expect(told).toHaveLength(2);
    });
  });

  describe('when the limits of Roblox stay', () => {
    it('says so once one hat took the place of another', async () => {
      if (editor) editor.open = false;
      await start();
      expect(note()).toEqual([]);
      await change([...hats(8, 3), ...WORN.slice(2)]);
      expect(note()[0]).toMatch(/^Roblox’s editor changed, so it keeps to its own limits/);
      await change(WORN.slice(1));
      expect(note()).toHaveLength(1);
      if (editor) editor.open = true;
      await change(WORN);
      expect(note()).toEqual([]);
    });
  });

  describe('until Roblox knows what is on', () => {
    it('waits', async () => {
      if (editor) editor.worn = [];
      await start();
      expect($$('.rn-wearing .rn-skeleton')).toHaveLength(1);
      if (editor) editor.worn = WORN;
      await wait(200);
      expect(on()).toHaveLength(3);
    });

    it('is satisfied with nothing after a while', async () => {
      if (editor) editor.worn = [];
      await start();
      await wait(LOADING + 200);
      expect(count()).toBe('0 of 10');
      expect($$('.rn-free')).toHaveLength(10);
    });

    it('stops when it is turned off', async () => {
      if (editor) editor.worn = [];
      const { stop } = await start();
      stop();
      await wait(LOADING);
      expect(vi.getTimerCount()).toBe(0);
      expect($$('.rn-wearing')).toHaveLength(0);
    });
  });

  describe('when the editor cannot be read', () => {
    const answer = { assets: WORN.map(({ id, name, type }) => ({ id, name, assetType: { id: type } })) };

    it('shows what Roblox says, with nothing to press', async () => {
      editor = null;
      await start({ [NOW]: answer });
      await wait(LOADING + 200);
      expect(on()).toEqual([2, 3, 4]);
      expect(can('Take off Thing 2')).toBe(false);
      expect(note()).toEqual([
        'Roblox’s editor changed, so this only shows what was on before. Loading the page again may help.',
      ]);
      expect(() => byName('Undo')).toThrow();
    });

    it('says when that fails, and tries again', async () => {
      editor = null;
      const routes: Record<string, unknown> = { [NOW]: status(500) };
      const { roblox } = await start(routes);
      await wait(LOADING + 5000);
      expect($$('.rn-wearing .rn-worn')).toHaveLength(0);
      roblox.routes[NOW] = answer;
      press('Try again');
      await wait(LOADING + 5000);
      expect(on()).toEqual([2, 3, 4]);
    });

    it('is lively again when the editor can be read by then', async () => {
      editor = null;
      await start({ [NOW]: status(500) });
      await wait(LOADING + 5000);
      editor = { open: true, worn: WORN, waiting: [] };
      press('Try again');
      await wait(300);
      expect(can('Take off Thing 2')).toBe(true);
      press('Take off Thing 2');
      obey();
      expect(can('Undo')).toBe(true);
      await change(WORN);
      expect(on()).toHaveLength(3);
    });

    it('keeps quiet when it is turned off in the meantime', async () => {
      editor = null;
      const { stop, errors } = await start({ [NOW]: () => new Promise(() => undefined) });
      await wait(LOADING + 200);
      stop();
      await wait();
      expect(errors).toEqual([]);
    });

    it('keeps what is there when the editor is gone, with nothing to press', async () => {
      await start();
      press('Take off Thing 2');
      obey();
      await saved();
      editor = null;
      $('#card').classList.add('x');
      await wait(100);
      expect(can('Take off Thing 3')).toBe(true);
      await wait(GONE + 500);
      expect(on()).toEqual([3, 4]);
      expect([can('Take off Thing 3'), can('Undo')]).toEqual([false, false]);
      expect(note()).toHaveLength(1);
      $('#card').classList.remove('x');
      page('<p id="other"></p>');
      $('#other').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      await wait(100);
      expect(told).toHaveLength(1);
      const asked = vi.fn();
      document.addEventListener(EDITOR_EVENT, asked, { signal: gone.signal });
      await wait(1000);
      expect(asked).not.toHaveBeenCalled();
    });

    it('does not mind when it was gone for a moment', async () => {
      await start();
      const kept = editor;
      editor = null;
      $('#card').classList.add('x');
      await wait(GONE - 500);
      editor = kept;
      await wait(GONE);
      expect(can('Take off Thing 3')).toBe(true);
    });
  });

  it('does not look any more once it is turned off', async () => {
    const { stop } = await start();
    const asked = vi.fn();
    $('#card').classList.add('x');
    await vi.advanceTimersByTimeAsync(0);
    document.addEventListener(EDITOR_EVENT, asked, { signal: gone.signal });
    stop();
    await wait(100);
    expect(asked).not.toHaveBeenCalled();
  });
});
