import { describe, expect, it, vi } from 'vitest';
import { createVault } from '../../../../src/core/vault.ts';
import { friendsOn } from '../../../../src/features/home/playing.ts';
import type { FakeStorage } from '../../../support/chrome.ts';
import { $, $$, byName, page, run as runOnly, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { addCard, addElsewhere, hover, joins, saveElsewhere, toastText } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const UNIVERSE = 'apis /universes/v1/places/*/universe';

/** The universe of place 20 is 200, and so on. */
const universes = {
  [UNIVERSE]: (call: { url: URL }) => ({ universeId: Number(call.url.pathname.split('/')[4]) * 10 }),
};

/** With hiding and the pins switched on, because Hide and Pin are only there for those. */
const run = (id: 'cardActions', where: string, routes = {}, options = {}) =>
  runOnly(id, where, routes, options, ['hiddenExperiences', 'pins']);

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
    hover(addElsewhere());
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

    it('shows not even the ground of the bar when the only button that is on has nothing to do', async () => {
      const link = addCard(20, 'One');
      // Only "Hide" is left, and hiding is off.
      await runOnly('cardActions', HOME, {}, { play: false, pin: false });
      link.focus();
      expect(bar().hidden).toBe(true);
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
    expect(roblox.to(UNIVERSE).map((call) => call.url.pathname)).toEqual(['/universes/v1/places/20/universe']);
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
      name: 'Two',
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
      const games = [9, 4].map((id) => ({ rootPlace: { id: id * 10 } }));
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

describe('what the buttons are for', () => {
  const GAMES = 'games /v1/games';
  const made = (name: string) => ({
    data: [
      {
        id: 200,
        rootPlaceId: 20,
        name,
        creator: { id: 3, name: 'Maker', type: 'User' },
        playing: 1,
        visits: 1,
        maxPlayers: 1,
        created: '2025-01-01T00:00:00Z',
        updated: '2025-01-01T00:00:00Z',
      },
    ],
  });
  const shown = () => $$('button:not([hidden])', bar()).map((button) => button.getAttribute('aria-label'));

  it.each([
    ['a small picture without a name', '<a href="https://www.roblox.com/games/20/Name"><img></a>'],
    [
      'a private server, which is not the experience',
      '<a href="https://www.roblox.com/games/20#!/game-instances" title="My server"><img></a>',
    ],
  ])('leaves %s alone', async (_, html) => {
    page(html);
    await run('cardActions', HOME);
    hover($('a'));
    expect($$('.rn-card-actions')).toEqual([]);
  });

  it.each([
    ['Pin', 'pins', 'Pinned The real name'],
    ['Hide', 'hidden', 'The real name is now hidden from lists'],
  ])('saves the name that Roblox has for it with "%s", whatever the card says', async (label, cell, said) => {
    const link = addCard(20, 'A card says more');
    await run('cardActions', HOME, { ...universes, [GAMES]: made('The real name') });
    hover(link);
    byName(label).click();
    await vi.waitFor(() => expect(toastText()).toBe(said));
    expect(await stored(cell)).toEqual([{ universeId: 200, placeId: 20, name: 'The real name' }]);
  });

  it('saves nothing when it is turned off while the name is being asked for', async () => {
    const link = addCard(20, 'One');
    let answer: (value: unknown) => void = () => undefined;
    const { roblox } = await run('cardActions', HOME, {
      ...universes,
      [GAMES]: () => new Promise((resolve) => (answer = resolve)),
    });
    hover(link);
    byName('Pin').click();
    await vi.waitFor(() => expect(roblox.to(GAMES)).toHaveLength(1));
    await turnOff();
    answer(made('One'));
    await pause(10);
    expect(await stored('pins')).toBeUndefined();
  });

  it('offers no Hide on a tile in Pinned, which stays there hidden or not', async () => {
    page('<div class="rn-pins"></div>');
    const link = addCard(20, 'One', $('.rn-pins'));
    await run('cardActions', HOME);
    hover(link);
    expect(shown()).toEqual(['Play', 'Pin']);
  });

  it('offers no Pin while the pins are off, only Unpin for what is pinned', async () => {
    await saveElsewhere({ pins: [{ universeId: 200, placeId: 20, name: 'One' }] });
    const link = addCard(20, 'One');
    const other = addCard(30, 'Two');
    await runOnly('cardActions', HOME, universes, {}, ['hiddenExperiences']);
    hover(other);
    expect(shown()).toEqual(['Play', 'Hide']);
    await vi.waitFor(() => {
      hover(addElsewhere());
      hover(link);
      expect(shown()).toEqual(['Play', 'Unpin', 'Hide']);
    });
    // Pin is not there to take the focus, so it goes back to the card.
    byName('Unpin').focus();
    byName('Unpin').click();
    await vi.waitFor(() => expect(shown()).toEqual(['Play', 'Hide']));
    expect(document.activeElement).toBe(link);
  });

  describe('once the card is gone', () => {
    const PINNED = [1, 2, 3].map((id) => ({ universeId: id, placeId: id * 10, name: `Pin ${id}` }));
    /** Draws the pins anew with each change, as the row on Home does. */
    const row = ({ vault }: Awaited<ReturnType<typeof run>>) => {
      const draw = (list: { placeId: number; name: string }[]) => {
        document.querySelector('#row')?.remove();
        page('<div id="row"></div>');
        for (const { placeId, name } of list) addCard(placeId, name, $('#row'));
      };
      draw(PINNED);
      vault.pins.onChange(draw, new AbortController().signal);
    };
    const card = (placeId: number) => $<HTMLAnchorElement>(`a[href*="/games/${placeId}/"]`);
    const unpinOf = async (placeId: number) => {
      await vi.waitFor(() => {
        hover(addElsewhere());
        card(placeId).focus();
        hover(card(placeId));
        expect(shown()).toContain('Unpin');
      });
      return byName('Unpin');
    };

    it.each([
      ['the one that took its place', 20, 30],
      ['the one before it, when it was the last', 30, 20],
    ])('goes, and the keyboard goes on to %s', async (_, pressed, next) => {
      await saveElsewhere({ pins: PINNED });
      // The listener of the row comes after that of the buttons, as on Home.
      row(await run('cardActions', HOME, universes));
      const unpin = await unpinOf(pressed);
      unpin.focus();
      unpin.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(card(next)));
      // The buttons are about the card with the focus now.
      expect(bar().hidden).toBe(false);
      expect(bar().getAttribute('aria-label')).toBe(`Pin ${next / 10}`);
    });

    it('keeps its place for the keyboard when the row is drawn before the buttons hear of it', async () => {
      await saveElsewhere({ pins: PINNED });
      const vault = createVault((chrome.storage.local as unknown as FakeStorage).area);
      row({ vault } as Awaited<ReturnType<typeof run>>);
      await run('cardActions', HOME, universes);
      const unpin = await unpinOf(20);
      unpin.focus();
      unpin.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(card(30)));
    });

    it('goes, and leaves a mouse where it is', async () => {
      await saveElsewhere({ pins: PINNED });
      row(await run('cardActions', HOME, universes));
      (await unpinOf(20)).click();
      await vi.waitFor(() => expect(bar().hidden).toBe(true));
      expect(document.activeElement).toBe(document.body);
    });

    it('goes when a card is hidden where it stands, and the focus moves past it', async () => {
      const one = addCard(20, 'One');
      const two = addCard(30, 'Two');
      await run('cardActions', HOME, universes);
      one.focus();
      byName('Hide').focus();
      // As the style of "Hidden experiences" does it.
      $('#card-20').style.display = 'none';
      await vi.waitFor(() => expect(document.activeElement).toBe(two));
      expect(bar().getAttribute('aria-label')).toBe('Two');
    });

    it('goes without a new home for the focus when no card is left', async () => {
      const link = addCard(20, 'One');
      await run('cardActions', HOME, universes);
      link.focus();
      byName('Hide').focus();
      link.closest('ul')?.remove();
      await vi.waitFor(() => expect(bar().hidden).toBe(true));
    });
  });

  describe('Play on a tile of "Friends are playing"', () => {
    const PRESENCE = 'presence /v1/presence/users';
    const at = (userId: number, gameId: string | null, extra: Record<string, unknown> = {}) => ({
      userId,
      userPresenceType: 2,
      placeId: 21,
      rootPlaceId: 20,
      gameId,
      ...extra,
    });
    const tile = () => {
      const link = addCard(20, 'One');
      friendsOn.set(link, [1, 2, 3]);
      return link;
    };
    const press = async (answer: unknown) => {
      const link = tile();
      const joined = joins();
      const running = await run('cardActions', HOME, { [PRESENCE]: answer });
      hover(link);
      byName('Join').click();
      await vi.waitFor(() => expect(joined).toHaveLength(1));
      return { joined, ...running };
    };

    it('is called Join, and joins the server where most of them are', async () => {
      const { joined, roblox } = await press({ userPresences: [at(1, 'a'), at(2, 'b'), at(3, 'b')] });
      expect(joined).toEqual([{ placeId: 21, serverId: 'b' }]);
      expect(roblox.to(PRESENCE)[0]?.body).toEqual({ userIds: [1, 2, 3] });
      const other = addCard(30, 'Two');
      hover(other);
      expect(byName('Play').title).toBe('Play');
    });

    it('takes the place of the tile when Roblox names no place', async () => {
      const { joined } = await press({ userPresences: [at(1, 'a', { placeId: null })] });
      expect(joined).toEqual([{ placeId: 20, serverId: 'a' }]);
    });

    it.each([
      ['they are somewhere else by now', { userPresences: [at(1, 'a', { rootPlaceId: 90 })] }],
      ['they are only in Studio', { userPresences: [at(1, 'a', { userPresenceType: 3 })] }],
      ['Roblox keeps the server to itself', { userPresences: [at(1, null)] }],
      ['Roblox does not answer', status(500)],
    ])('starts the experience as usual when %s', async (_, answer) => {
      expect((await press(answer)).joined).toEqual([{ placeId: 20, serverId: null }]);
    });

    /** Presses Join while Roblox has not yet said where the friends are. */
    const wait = async () => {
      const link = tile();
      const joined = joins();
      const answers: ((value: unknown) => void)[] = [];
      const running = await run('cardActions', HOME, {
        [PRESENCE]: () => new Promise((resolve) => answers.push(resolve)),
      });
      hover(link);
      byName('Join').click();
      await vi.waitFor(() => expect(answers).toHaveLength(1));
      const busy = () => $('[aria-label="Join"], [aria-label="Play"]').getAttribute('aria-busy');
      return { link, joined, answers, busy, ...running };
    };

    it('starts Roblox once, however often it is pressed while it waits, and shows that it does', async () => {
      const { link, joined, answers, busy } = await wait();
      expect(busy()).toBe('true');
      byName('Join').click();
      // The other cards are not waiting for anything.
      hover(addCard(30, 'Two'));
      expect(busy()).toBeNull();
      hover(link);
      expect(busy()).toBe('true');
      byName('Join').click();
      answers[0]?.({ userPresences: [at(1, 'a')] });
      await vi.waitFor(() => expect(joined).toHaveLength(1));
      await pause(10);
      expect(answers).toHaveLength(1);
      expect(joined).toEqual([{ placeId: 21, serverId: 'a' }]);
      expect(busy()).toBeNull();
      // Once it is done, a press counts again.
      byName('Join').click();
      await vi.waitFor(() => expect(answers).toHaveLength(2));
    });

    it('starts only what was pressed last', async () => {
      const { joined, answers } = await wait();
      hover(addCard(30, 'Two'));
      byName('Play').click();
      answers[0]?.({ userPresences: [at(1, 'a')] });
      await pause(10);
      expect(joined).toEqual([{ placeId: 30, serverId: null }]);
    });

    it('does not wait long for where the friends are', async () => {
      const limit = new AbortController();
      const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
      const { joined } = await wait();
      expect(timeout).toHaveBeenCalledWith(3000);
      expect(joined).toEqual([]);
      limit.abort();
      await vi.waitFor(() => expect(joined).toEqual([{ placeId: 20, serverId: null }]));
    });

    it('joins nothing once turned off', async () => {
      const link = tile();
      const joined = joins();
      let answer: (value: unknown) => void = () => undefined;
      const { roblox } = await run('cardActions', HOME, { [PRESENCE]: () => new Promise((resolve) => (answer = resolve)) });
      hover(link);
      byName('Join').click();
      await vi.waitFor(() => expect(roblox.to(PRESENCE)).toHaveLength(1));
      await turnOff();
      answer({ userPresences: [] });
      await pause(10);
      expect(joined).toEqual([]);
    });
  });

  describe('a visit', () => {
    const play = async (also: 'freshUpdates'[], routes: Record<string, unknown> = universes) => {
      const link = addCard(20, 'One');
      const joined = joins();
      const { roblox, errors } = await runOnly('cardActions', HOME, routes, {}, also);
      hover(link);
      byName('Play').click();
      await vi.waitFor(() => expect(joined).toHaveLength(1));
      await pause(10);
      return { roblox, errors };
    };

    it('is noted by playing from a card, so that the update is no news any more', async () => {
      await saveElsewhere({ visits: { 3: 5 } });
      await play(['freshUpdates']);
      expect(await stored('visits')).toEqual({ 3: 5, 200: expect.any(Number) });
    });

    it('is not noted while "New updates" is off', async () => {
      const { roblox } = await play([]);
      expect(roblox.calls).toEqual([]);
      expect(await stored('visits')).toBeUndefined();
    });

    it('is left out quietly when Roblox does not say what the place belongs to', async () => {
      const { errors } = await play(['freshUpdates'], { [UNIVERSE]: status(500) });
      expect(await stored('visits')).toBeUndefined();
      expect(errors).toEqual([]);
    });
  });

  describe('pinning while a folder is open', () => {
    const open = async (shelves: unknown[], shelf = 'Games', settings = {}) => {
      await saveElsewhere({
        shelves,
        view: { folded: false, communities: 'name', shelf },
        pins: [{ universeId: 9, placeId: 90, name: 'Older' }],
      });
      const link = addCard(20, 'One');
      const running = await run('cardActions', HOME, universes);
      if (Object.keys(settings).length > 0) await running.vault.settings.update((saved) => ({ ...saved, ...settings }));
      hover(link);
      byName('Pin').click();
      await vi.waitFor(() => expect(toastText()).toBe('Pinned One'));
      return running;
    };
    const folder = (name: string, ids: number[]) => ({ name, ids, closed: false });
    const offers = () => $$('.rn-toast button').map(textOf);

    it('offers to put it in there, where it can be seen', async () => {
      const { vault } = await open([folder('Games', [9]), folder('Work', [])]);
      expect(offers()).toEqual(['Put in Games', 'Undo']);
      byName('Put in Games').click();
      await vi.waitFor(async () => expect((await vault.shelves.get())[0]?.ids).toEqual([9, 200]));
    });

    it.each([
      ['no folder is open', [folder('Games', [9])], ''],
      ['the open one is gone', [folder('Work', [9])], 'Games'],
      ['nothing pinned is in it, so the row shows all', [folder('Games', [7])], 'Games'],
      ['it is in there already', [folder('Games', [9, 200])], 'Games'],
    ])('offers only Undo when %s', async (_, shelves, shelf) => {
      await open(shelves, shelf);
      expect(offers()).toEqual(['Undo']);
    });

    it('offers only Undo when folders are switched off', async () => {
      await open([folder('Games', [9])], 'Games', { pins: { on: true, folders: false } });
      expect(offers()).toEqual(['Undo']);
    });
  });
});
