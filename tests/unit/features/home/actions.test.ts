import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, run as runOnly, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { addCard, addElsewhere, hover, joins, saveElsewhere, toastText } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const UNIVERSE = 'apis /universes/v1/places/*/universe';

/** The universe of place 20 is 200, and so on. */
const universes = {
  [UNIVERSE]: (call: { url: URL }) => ({ universeId: Number(call.url.pathname.split('/')[4]) * 10 }),
};

/** With hiding switched on, because the Hide button is only there for that. */
const run = (id: 'cardActions', where: string, routes = {}, options = {}) =>
  runOnly(id, where, routes, options, ['hiddenExperiences']);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const bar = () => $('.rn-card-actions');
const stored = async (key: string) => (await chrome.storage.local.get(key))[key];
const turnOff = () => saveElsewhere({ settings: { cardActions: { on: false } } });

describe('card buttons', () => {
  it('adds nothing until a card is used', async () => {
    addCard(20, 'One');
    const { roblox } = await run('cardActions', HOME);
    expect($$('.rn-card-actions')).toHaveLength(0);
    expect(roblox.calls).toHaveLength(0);
  });

  it('shows Play, Pin and Hide at the top right corner of the picture', async () => {
    const link = addCard(20, 'One');
    vi.spyOn($('.game-card-thumb-container'), 'getBoundingClientRect').mockReturnValue({ top: 100.4, right: 300.6 } as DOMRect);
    await run('cardActions', HOME);
    hover(link);
    expect(bar().hidden).toBe(false);
    expect(bar().parentElement).toBe(document.body);
    expect([bar().style.top, bar().style.left]).toEqual(['106px', '295px']);
    const buttons = $$<HTMLButtonElement>('button:not([hidden])', bar());
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Play', 'Pin', 'Hide']);
    expect(buttons.map((button) => button.title)).toEqual(['Play', 'Pin', 'Hide']);
    expect(buttons.map((button) => button.type)).toEqual(['button', 'button', 'button']);
  });

  it('shows for the keyboard too', async () => {
    const link = addCard(20, 'One');
    await run('cardActions', HOME);
    link.focus();
    expect(bar().hidden).toBe(false);
  });

  it('is one group that moves from card to card', async () => {
    const one = addCard(20, 'One');
    const two = addCard(30, 'Two');
    const joined = joins();
    await run('cardActions', HOME);
    hover(one);
    byName('Play').click();
    hover(two);
    byName('Play').click();
    expect($$('.rn-card-actions')).toHaveLength(1);
    expect(joined).toEqual([
      { placeId: 20, serverId: null },
      { placeId: 30, serverId: null },
    ]);
  });

  it('hides away from a card and on scroll, but not while the pointer is on its own buttons', async () => {
    const link = addCard(20, 'One');
    const elsewhere = addElsewhere();
    await run('cardActions', HOME);
    hover(link);
    hover(byName('Pin'));
    expect(bar().hidden).toBe(false);
    hover(elsewhere);
    expect(bar().hidden).toBe(true);
    hover(link);
    expect(bar().hidden).toBe(false);
    document.dispatchEvent(new Event('scroll'));
    expect(bar().hidden).toBe(true);
  });

  it('stays at a card with the focus when the page scrolls to it', async () => {
    const link = addCard(20, 'One');
    await run('cardActions', HOME);
    link.focus();
    vi.spyOn($('.game-card-thumb-container', link), 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 40, 150, 150));
    document.dispatchEvent(new Event('scroll'));
    expect([bar().hidden, bar().style.top, bar().style.left]).toEqual([false, '46px', '244px']);
  });

  it('offers no Hide while hiding is switched off, or on a card that somebody paid for', async () => {
    const shown = () => $$('button:not([hidden])', bar()).map((button) => button.getAttribute('aria-label'));
    const link = addCard(20, 'One');
    const paid = addCard(30, 'Paid');
    paid.closest('li')?.classList.add('sponsored-tile');
    await run('cardActions', HOME);
    hover(paid);
    expect(shown()).toEqual(['Play', 'Pin']);
    hover(link);
    expect(shown()).toEqual(['Play', 'Pin', 'Hide']);
    await saveElsewhere({ settings: { cardActions: { on: true }, hiddenExperiences: { on: false } } });
    hover(paid);
    hover(link);
    expect(shown()).toEqual(['Play', 'Pin']);
  });

  describe('from the keyboard', () => {
    /** Presses a key where the focus is. Says whether the browser still does its own thing. */
    const press = (key: string, extra: KeyboardEventInit = {}) =>
      (document.activeElement as Element).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }),
      );
    const focused = () => document.activeElement?.getAttribute('aria-label');

    it('Tab leads from the card into its buttons, and on from there', async () => {
      const link = addCard(20, 'One');
      await run('cardActions', HOME);
      link.focus();
      expect(press('Tab', { shiftKey: true })).toBe(true);
      expect(press('Enter')).toBe(true);
      expect(document.activeElement).toBe(link);
      expect(press('Tab')).toBe(false);
      expect(focused()).toBe('Play');
      expect(bar().getAttribute('role')).toBe('toolbar');
      expect(bar().getAttribute('aria-label')).toBe('One');
      // The browser moves on from the card, so the next stop is the next card.
      expect(press('Tab')).toBe(true);
      expect(document.activeElement).toBe(link);
    });

    it('goes round with the arrow keys, and back to the card with Escape or Shift+Tab', async () => {
      const link = addCard(20, 'One');
      await run('cardActions', HOME);
      link.focus();
      press('Tab');
      expect(press('ArrowRight')).toBe(false);
      expect(focused()).toBe('Pin');
      press('ArrowRight');
      press('ArrowRight');
      expect(focused()).toBe('Play');
      press('ArrowLeft');
      expect(focused()).toBe('Hide');
      expect(press('Enter')).toBe(true);
      expect(press('Escape')).toBe(false);
      expect(document.activeElement).toBe(link);
      press('Tab');
      expect(press('Tab', { shiftKey: true })).toBe(false);
      expect(document.activeElement).toBe(link);
      expect(bar().hidden).toBe(false);
    });

    it('leaves Tab alone away from a card, and when every button is switched off', async () => {
      const link = addCard(20, 'One');
      const elsewhere = addElsewhere();
      elsewhere.tabIndex = 0;
      await run('cardActions', HOME, {}, { play: false, pin: false, hide: false });
      elsewhere.focus();
      expect(press('Tab')).toBe(true);
      link.focus();
      expect(press('Tab')).toBe(true);
      hover(elsewhere);
      expect(press('Tab')).toBe(true);
    });

    it('leaves Tab alone when the only button that is on has nothing to do on this page', async () => {
      const link = addCard(20, 'One');
      // Only "Hide" is left, and hiding is off.
      await runOnly('cardActions', HOME, {}, { play: false, pin: false });
      link.focus();
      expect(bar().hidden).toBe(false);
      expect(press('Tab')).toBe(true);
      expect(document.activeElement).toBe(link);
    });
  });

  it.each([
    [{ play: false }, ['Pin', 'Hide']],
    [{ pin: false }, ['Play', 'Hide']],
    [{ hide: false }, ['Play', 'Pin']],
  ])('leaves out what is switched off with %o', async (options, labels) => {
    const link = addCard(20, 'One');
    await run('cardActions', HOME, {}, options);
    hover(link);
    expect($$('button:not([hidden])', bar()).map((button) => button.getAttribute('aria-label'))).toEqual(labels);
  });

  it('has no bar at all when every button is turned off', async () => {
    const link = addCard(20, 'One');
    const { errors } = await run('cardActions', HOME, {}, { play: false, pin: false, hide: false });
    hover(link);
    expect($$('.rn-card-actions')).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('pins with the universe id, newest first, and says so', async () => {
    await saveElsewhere({ pins: [{ universeId: 9, placeId: 90, name: 'Older' }] });
    const link = addCard(20, 'One');
    const { roblox } = await run('cardActions', HOME, universes);
    hover(link);
    byName('Pin').click();
    await vi.waitFor(() => expect(toastText()).toBe('Pinned One'));
    expect(await stored('pins')).toEqual([
      { universeId: 200, placeId: 20, name: 'One' },
      { universeId: 9, placeId: 90, name: 'Older' },
    ]);
    expect(await stored('hidden')).toBeUndefined();
    expect(roblox.calls.map((call) => call.url.pathname)).toEqual(['/universes/v1/places/20/universe']);
  });

  describe('a card that is pinned', () => {
    const PINS = [
      { universeId: 9, placeId: 90, name: 'Older' },
      { universeId: 200, placeId: 20, name: 'One' },
      { universeId: 8, placeId: 80, name: 'Oldest' },
    ];
    const shown = () => $$('button:not([hidden])', bar()).map((button) => button.getAttribute('aria-label'));

    it('offers to unpin it, and a way back to the same place', async () => {
      await saveElsewhere({ pins: PINS });
      const link = addCard(20, 'One');
      await run('cardActions', HOME, universes);
      await vi.waitFor(() => {
        hover(link);
        expect(shown()).toEqual(['Play', 'Unpin', 'Hide']);
      });
      byName('Unpin').focus();
      byName('Unpin').click();
      await vi.waitFor(() => expect(toastText()).toBe('Unpinned One'));
      expect(await stored('pins')).toEqual([PINS[0], PINS[2]]);
      expect(shown()).toEqual(['Play', 'Pin', 'Hide']);
      expect(document.activeElement).toBe(byName('Pin'));
      byName('Undo').click();
      await vi.waitFor(async () => expect(await stored('pins')).toEqual(PINS));
      expect(shown()).toEqual(['Play', 'Unpin', 'Hide']);
    });

    it('does nothing when another tab was faster', async () => {
      await saveElsewhere({ pins: PINS });
      const link = addCard(20, 'One');
      const { vault } = await run('cardActions', HOME, universes);
      await vi.waitFor(() => {
        hover(link);
        expect(shown()).toContain('Unpin');
      });
      const unpin = byName('Unpin');
      await vault.pins.set([]);
      unpin.click();
      await pause(10);
      expect(toastText()).toBeNull();
    });
  });

  it.each([
    ['Pin', 'pins'],
    ['Hide', 'hidden'],
  ])('can take back "%s"', async (label, cell) => {
    const link = addCard(20, 'One');
    await run('cardActions', HOME, universes);
    hover(link);
    byName(label).click();
    await vi.waitFor(() => expect(toastText()).not.toBeNull());
    byName('Undo').click();
    await vi.waitFor(async () => expect(await stored(cell)).toEqual([]));
  });

  it('hides, and keeps one entry per experience', async () => {
    await saveElsewhere({
      hidden: [
        { universeId: 9, placeId: 90, name: 'Older' },
        { universeId: 200, placeId: 21, name: 'Old name' },
      ],
    });
    const link = addCard(20, 'One');
    await run('cardActions', HOME, universes);
    hover(link);
    byName('Hide').click();
    await vi.waitFor(() => expect(toastText()).toBe('One is now hidden from lists'));
    expect(await stored('hidden')).toEqual([
      { universeId: 200, placeId: 20, name: 'One' },
      { universeId: 9, placeId: 90, name: 'Older' },
    ]);
  });

  describe('everything of a creator', () => {
    const MADE = 'games /v2/users/3/games';
    const details = {
      id: 210,
      rootPlaceId: 21,
      name: 'One',
      creator: { id: 3, name: 'Maker', type: 'User' },
      playing: 1,
      visits: 1,
      maxPlayers: 1,
      created: '2025-01-01T00:00:00Z',
      updated: '2025-01-01T00:00:00Z',
    };
    const hideOne = async (made: unknown) => {
      hover(addCard(20, 'One'));
      const { roblox } = await run('cardActions', HOME, { ...universes, 'games /v1/games': { data: [details] }, [MADE]: made });
      hover(addCard(21, 'Two'));
      byName('Hide').click();
      await vi.waitFor(() => expect(toastText()).toMatch(/^Two is now hidden/));
      return roblox;
    };

    it('can be hidden right after one of them, and comes back with Undo', async () => {
      const games = [4, 9].map((visits) => ({ rootPlace: { id: visits * 10 }, placeVisits: visits }));
      const roblox = await hideOne({ data: games });
      expect(roblox.to(MADE)).toEqual([]);
      byName('Hide all by Maker').click();
      await vi.waitFor(() => expect(toastText()).toBe('Everything by Maker is hidden'));
      const rules = (await stored('rules')) as { makers: object[] };
      expect(rules.makers).toEqual([{ id: 3, type: 'User', name: 'Maker', places: [90, 40], at: expect.any(Number) }]);
      byName('Undo').click();
      await vi.waitFor(async () => expect(await stored('rules')).toEqual({ words: [], makers: [] }));
    });

    it('says so when Roblox does not say what they made', async () => {
      await hideOne(status(400));
      byName('Hide all by Maker').click();
      await vi.waitFor(() => expect(toastText()).toBe('Something went wrong. Try again in a moment.'));
      expect(await stored('rules')).toBeUndefined();
    });
  });

  it('keeps at most 500 entries', async () => {
    const full = Array.from({ length: 500 }, (_, index) => ({ universeId: index + 1, placeId: index + 1, name: `${index}` }));
    await saveElsewhere({ pins: full });
    const link = addCard(9999, 'New');
    await run('cardActions', HOME, universes);
    hover(link);
    byName('Pin').click();
    await vi.waitFor(() => expect(toastText()).toBe('Pinned New'));
    const pins = (await stored('pins')) as { universeId: number }[];
    expect(pins).toHaveLength(500);
    expect([pins[0]?.universeId, pins[499]?.universeId]).toEqual([99990, 499]);
  });

  it('saves the card that was pressed, even when the pointer has moved on', async () => {
    const one = addCard(20, 'One');
    const two = addCard(30, 'Two');
    let answer: (value: unknown) => void = () => undefined;
    await run('cardActions', HOME, { [UNIVERSE]: () => new Promise((resolve) => (answer = resolve)) });
    hover(one);
    byName('Pin').click();
    await vi.waitFor(() => expect(answer.name).not.toBe(''));
    hover(two);
    answer({ universeId: 200 });
    await vi.waitFor(() => expect(toastText()).toBe('Pinned One'));
    expect(await stored('pins')).toEqual([{ universeId: 200, placeId: 20, name: 'One' }]);
  });

  it.each([
    ['Roblox fails', status(500)],
    ['the place belongs to no experience', { universeId: null }],
    ['the answer makes no sense', { universeId: 'x' }],
  ])('saves nothing and says so when %s', async (_, answer) => {
    const link = addCard(20, 'One');
    await run('cardActions', HOME, { [UNIVERSE]: answer });
    hover(link);
    byName('Pin').click();
    await vi.waitFor(() => expect(toastText()).toBe('Something went wrong. Try again in a moment.'));
    expect(await stored('pins')).toBeUndefined();
  });

  it('keeps a hostile name as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const link = addCard(20, name);
    await run('cardActions', HOME, universes);
    hover(link);
    byName('Pin').click();
    await vi.waitFor(() => expect(toastText()).toBe(`Pinned ${name}`));
    expect($$('.rn-toast img')).toHaveLength(0);
    expect(await stored('pins')).toEqual([{ universeId: 200, placeId: 20, name }]);
  });

  it('takes its buttons away when turned off', async () => {
    const link = addCard(20, 'One');
    await run('cardActions', HOME);
    hover(link);
    await turnOff();
    expect($$('.rn-card-actions')).toHaveLength(0);
    hover(addElsewhere());
    hover(link);
    expect($$('.rn-card-actions')).toHaveLength(0);
  });

  // actions.ts: the catch around ofPlace also catches the abort, so switching the feature off
  // (or changing one of its options) while a request is running reports a failure.
  it('says nothing when it is turned off while a pin is being looked up', async () => {
    const link = addCard(20, 'One');
    const { roblox } = await run('cardActions', HOME, { [UNIVERSE]: () => new Promise(() => undefined) });
    hover(link);
    byName('Pin').click();
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    await turnOff();
    await new Promise((resolve) => setTimeout(resolve));
    expect(textOf(document.querySelector('.rn-toast'))).toBe('');
  });
});
