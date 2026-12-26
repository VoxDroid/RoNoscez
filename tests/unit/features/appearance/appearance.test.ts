import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVault } from '../../../../src/core/vault.ts';
import { betweenPages, FADE } from '../../../../src/features/appearance/marks.ts';
import { readableOn, themeRule } from '../../../../src/features/appearance/theme.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';

const html = () => document.documentElement;

describe('settings link', () => {
  const MENU = '<ul id="settings-popover-menu"><li><a class="rbx-menu-item">Settings</a></li></ul>';

  it('adds an entry to the end of the gear menu that opens the settings', async () => {
    page(MENU);
    const send = vi.spyOn(chrome.runtime, 'sendMessage');
    const { errors } = await run('settingsLink', '/home');
    const entry = $('#settings-popover-menu > li:last-child > button');
    expect(textOf(entry)).toBe('RoNoscez settings');
    expect(entry.className).toBe('rbx-menu-item rn-menu-entry');
    expect(entry.getAttribute('type')).toBe('button');
    expect(send).not.toHaveBeenCalled();
    entry.click();
    expect(send).toHaveBeenCalledExactlyOnceWith('ronoscez:settings');
    expect(errors).toEqual([]);
  });

  it('adds it each time Roblox draws the menu again, and only once per menu', async () => {
    await run('settingsLink', '/games/1/x');
    expect($$('.rn-menu-entry')).toHaveLength(0);
    page(MENU);
    await vi.waitFor(() => expect($$('.rn-menu-entry')).toHaveLength(1));
    const old = $('#settings-popover-menu');
    old.remove();
    page(MENU);
    await vi.waitFor(() => expect($$('#settings-popover-menu .rn-menu-entry')).toHaveLength(1));
    // Otherwise every menu that was ever opened would stay in memory.
    expect(old.querySelector('.rn-menu-entry')).toBeNull();
  });

  it('also knows the newer menu, but only the one behind the gear', async () => {
    const newer = (href: string) => `<div class="nav-foundation-menu" role="menu"><a role="menuitem" href="${href}">x</a></div>`;
    page(newer('https://www.roblox.com/upgrades/robux') + newer('https://www.roblox.com/my/account'));
    const send = vi.spyOn(chrome.runtime, 'sendMessage');
    await run('settingsLink', '/home');
    expect($$('.rn-nav-entry')).toHaveLength(1);
    const entry = $('.nav-foundation-menu:last-child > .rn-nav-entry');
    expect(entry.getAttribute('role')).toBe('menuitem');
    entry.click();
    expect(send).toHaveBeenCalledExactlyOnceWith('ronoscez:settings');
  });

  describe('and the switch for streamer mode', () => {
    const newer = `<div class="nav-foundation-menu" role="menu"><a role="menuitem" href="https://www.roblox.com/my/account">x</a></div>`;
    const entry = () => byName('Streamer mode');
    const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
    const saved = async () => (await chrome.storage.local.get('settings'))['settings'] as Record<string, object> | undefined;

    it('is not there for somebody who never used it', async () => {
      page(MENU);
      await run('settingsLink', '/home');
      await settle();
      expect(() => entry()).toThrow();
    });

    it('turns it on and off, says which it is, and stays after it was turned off', async () => {
      await chrome.storage.local.set({ streamed: true });
      page(MENU);
      const { errors } = await run('settingsLink', '/home');
      await vi.waitFor(() => expect(entry().getAttribute('aria-pressed')).toBe('false'));
      expect(entry().querySelector('svg')).not.toBeNull();
      entry().click();
      await vi.waitFor(() => expect(entry().getAttribute('aria-pressed')).toBe('true'));
      expect((await saved())?.['streamerMode']).toEqual({ on: true });
      entry().click();
      await vi.waitFor(() => expect(entry().getAttribute('aria-pressed')).toBe('false'));
      expect((await saved())?.['streamerMode']).toBeUndefined();
      expect($$('.rn-menu-entry').map(textOf)).toEqual(['RoNoscez settings', 'Streamer mode']);
      expect(errors).toEqual([]);
    });

    it('ends where it began after two quick presses, and goes on after one that could not be saved', async () => {
      await chrome.storage.local.set({ streamed: true });
      page(MENU);
      const { errors } = await run('settingsLink', '/home');
      await vi.waitFor(() => expect(entry().getAttribute('aria-pressed')).toBe('false'));
      entry().click();
      entry().click();
      await settle();
      expect((await saved())?.['streamerMode']).toBeUndefined();
      expect(entry().getAttribute('aria-pressed')).toBe('false');
      vi.spyOn(chrome.storage.local, 'set').mockRejectedValueOnce(new Error('full'));
      entry().click();
      entry().click();
      await vi.waitFor(() => expect(entry().getAttribute('aria-pressed')).toBe('true'));
      expect(errors).toEqual([]);
    });

    it('is a box to tick in the newer menu, ticked while the mode is on', async () => {
      page(newer);
      await run('settingsLink', '/home', {}, {}, ['streamerMode']);
      await vi.waitFor(() => expect(entry().getAttribute('aria-checked')).toBe('true'));
      expect(entry().getAttribute('role')).toBe('menuitemcheckbox');
      expect(entry().hasAttribute('aria-pressed')).toBe(false);
    });

    it('is there for who changed only what it covers', async () => {
      // What is saved when the page starts, which the helper would otherwise write anew.
      const save = chrome.storage.local.set.bind(chrome.storage.local);
      vi.spyOn(chrome.storage.local, 'set').mockImplementation((values) => {
        const { settings } = values as { settings?: object };
        return save(settings ? { settings: { ...settings, streamerMode: { balance: false } } } : values);
      });
      page(MENU);
      await run('settingsLink', '/home');
      await vi.waitFor(() => expect(entry().getAttribute('aria-pressed')).toBe('false'));
    });

    it('comes as soon as the mode is turned on for the first time', async () => {
      page(MENU);
      const { vault } = await run('settingsLink', '/home');
      await settle();
      await vault.settings.update((all) => ({ ...all, streamerMode: { on: true } }));
      await vi.waitFor(() => expect(entry().getAttribute('aria-pressed')).toBe('true'));
      await vault.settings.update((all) => ({ ...all, streamerMode: { on: false } }));
      expect(entry().getAttribute('aria-pressed')).toBe('false');
      expect($$('.rn-menu-entry')).toHaveLength(2);
    });

    it('is remembered by the mode itself', async () => {
      const { vault } = await run('streamerMode', '/home');
      await vi.waitFor(async () => expect(await vault.streamed.get()).toBe(true));
    });

    it('goes on quietly when that cannot be saved, since nobody asked for it', async () => {
      const write = chrome.storage.local.set.bind(chrome.storage.local);
      vi.spyOn(chrome.storage.local, 'set').mockImplementation((values) =>
        'streamed' in values ? Promise.reject(new Error('full')) : write(values),
      );
      const failed = vi.fn();
      const { errors } = await run('streamerMode', '/home');
      await expect(createVault(chrome.storage.local, { failed }).streamed.set(true)).rejects.toThrow('full');
      await settle();
      expect(failed).not.toHaveBeenCalled();
      expect(errors).toEqual([]);
      expect(html().getAttribute('data-rn-streamer')).toBe('balance names alerts');
    });

    it('comes to no menu after the end', async () => {
      await chrome.storage.local.set({ streamed: true });
      page(MENU);
      const { stop } = await run('settingsLink', '/home');
      stop();
      await settle();
      expect($$('.rn-menu-entry')).toHaveLength(0);
    });

    it('stands next to the other entries without pushing them about', async () => {
      await chrome.storage.local.set({ streamed: true });
      page(MENU);
      const move = vi.spyOn($('#settings-popover-menu'), 'append');
      await run('settingsLink', '/home', {}, {}, ['tidyPages']);
      await vi.waitFor(() => entry());
      // Something else changes in the page, and every entry is looked at.
      for (let turn = 0; turn < 3; turn++) {
        page('<p></p>');
        await settle();
      }
      expect(move).toHaveBeenCalledTimes(3);
      expect($$('#settings-popover-menu button').map(textOf)).toEqual(['Tidy this page', 'RoNoscez settings', 'Streamer mode']);
    });
  });

  it('has the entry of Tidy pages first also after that was switched off and on', async () => {
    await chrome.storage.local.set({ streamed: true });
    page(MENU);
    const { vault } = await run('settingsLink', '/home', {}, {}, ['tidyPages']);
    const ours = () => $$('#settings-popover-menu button').map(textOf);
    const all = ['Tidy this page', 'RoNoscez settings', 'Streamer mode'];
    await vi.waitFor(() => expect(ours()).toEqual(all));
    await vault.settings.update((saved) => ({ ...saved, tidyPages: { on: false } }));
    await vi.waitFor(() => expect(ours()).toEqual(all.slice(1)));
    await vault.settings.update((saved) => ({ ...saved, tidyPages: { on: true } }));
    await vi.waitFor(() => expect(ours()).toEqual(all));
  });

  it('takes its entry away when it stops', async () => {
    page(MENU);
    const { stop } = await run('settingsLink', '/home');
    stop();
    expect($$('#settings-popover-menu li')).toHaveLength(1);
    expect($$('.rn-menu-entry')).toHaveLength(0);
  });
});

describe('ads', () => {
  it('are left out by a mark on the page for as long as it is on', async () => {
    const { stop } = await run('hideAds', 'https://www.roblox.com/home');
    expect(document.documentElement.hasAttribute('data-rn-no-ads')).toBe(true);
    stop();
    expect(document.documentElement.hasAttribute('data-rn-no-ads')).toBe(false);
  });
});

describe('declutter and streamer mode', () => {
  it.each([
    ['declutter', 'data-rn-declutter', 'download robux'],
    ['streamerMode', 'data-rn-streamer', 'balance names alerts'],
  ] as const)('%s lists its switched-on options on <html> and cleans up', async (id, attribute, words) => {
    const { stop, errors } = await run(id, '/home');
    expect(html().getAttribute(attribute)).toBe(words);
    stop();
    expect(html().hasAttribute(attribute)).toBe(false);
    expect(errors).toEqual([]);
  });

  it('follows its options while running', async () => {
    const { vault } = await run('declutter', '/home', {}, { download: false, robux: false, counts: true });
    expect(html().getAttribute('data-rn-declutter')).toBe('counts');
    await vault.settings.set({ declutter: { on: true, download: false, robux: false } });
    expect(html().getAttribute('data-rn-declutter')).toBe('');
    await vault.settings.set({ declutter: { on: false } });
    expect(html().hasAttribute('data-rn-declutter')).toBe(false);
  });

  it('ignores options that are not true or false', async () => {
    await run('streamerMode', '/home', {}, { balance: 'no"><img>' as unknown as boolean, names: false });
    // Rubbish falls back to the default, which is "on".
    expect(html().getAttribute('data-rn-streamer')).toBe('balance alerts');
  });
});

describe('going from page to page', () => {
  function swap(viewTransition: { skipTransition: () => void } | null): void {
    dispatchEvent(Object.assign(new Event('pageswap'), { viewTransition }));
  }

  it('fades only while that is on', async () => {
    const stop = new AbortController();
    const skipTransition = vi.fn();
    betweenPages(stop.signal);
    swap({ skipTransition });
    expect(skipTransition).toHaveBeenCalledOnce();

    const running = await run('motion', '/home');
    swap({ skipTransition });
    expect(skipTransition).toHaveBeenCalledOnce();
    running.stop();

    const without = await run('motion', '/home', {}, { pages: false });
    swap({ skipTransition });
    expect(skipTransition).toHaveBeenCalledTimes(2);
    without.stop();

    // A page that has no fade to begin with.
    swap(null);
    stop.abort();
    swap({ skipTransition });
    expect(skipTransition).toHaveBeenCalledTimes(2);
  });
});

describe('arriving on a new page', () => {
  let stop: AbortController;
  let skipTransition: ReturnType<typeof vi.fn<() => void>>;
  let done: () => void;
  let failed: () => void;
  let under: Element | null;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'performance'] });
    stop = new AbortController();
    skipTransition = vi.fn<() => void>();
    under = null;
    document.elementFromPoint = vi.fn(() => under);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-shown') ? 40 : 0;
    });
    betweenPages(stop.signal);
  });

  afterEach(() => {
    stop.abort();
    Reflect.deleteProperty(document, 'elementFromPoint');
  });

  function reveal(): void {
    const finished = new Promise<void>((resolve, reject) => {
      done = resolve;
      failed = () => reject(new Error('skipped'));
    });
    dispatchEvent(Object.assign(new Event('pagereveal'), { viewTransition: { skipTransition, finished } }));
  }
  const header = () => page('<div id="header"><ul class="navbar-right"><li data-shown>x</li></ul></div>');
  const menu = () => page('<div class="left-nav"><a href="/home" data-shown>Home</a></div>');
  const pass = (time: number) => vi.advanceTimersByTimeAsync(time);
  function press(on: Element = html(), init: MouseEventInit = {}, trusted = true): void {
    const event = new MouseEvent('click', { bubbles: true, clientX: 30, clientY: 40, ...init });
    if (!trusted) Object.defineProperty(event, 'isTrusted', { value: false });
    on.dispatchEvent(event);
  }
  function link(): () => number {
    page('<a href="#there"><span id="in">there</span></a>');
    under = $('#in');
    const clicked = vi.fn((event: Event) => event.preventDefault());
    $('a[href="#there"]').addEventListener('click', clicked);
    return () => clicked.mock.calls.length;
  }

  it('shows the new page once the header is there, but not before the fade is over', async () => {
    header();
    reveal();
    await pass(FADE - 10);
    expect(skipTransition).not.toHaveBeenCalled();
    await pass(100);
    expect(skipTransition).toHaveBeenCalledOnce();
    done();
    await pass(1000);
    expect(skipTransition).toHaveBeenCalledOnce();
  });

  it('waits for a header that is late', async () => {
    reveal();
    await pass(800);
    expect(skipTransition).not.toHaveBeenCalled();
    header();
    await pass(100);
    expect(skipTransition).toHaveBeenCalledOnce();
  });

  it('also waits for the menu of somebody who is signed in', async () => {
    signIn();
    header();
    reveal();
    await pass(600);
    expect(skipTransition).not.toHaveBeenCalled();
    menu();
    await pass(100);
    expect(skipTransition).toHaveBeenCalledOnce();
  });

  it.each(['done', 'failed'])('stops looking once the transition is over (%s)', async (how) => {
    reveal();
    if (how === 'done') done();
    else failed();
    await pass(100);
    header();
    await pass(1000);
    expect(skipTransition).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops looking when it is stopped itself, and hears of no page after that', async () => {
    header();
    reveal();
    stop.abort();
    await pass(1000);
    reveal();
    await pass(1000);
    expect(skipTransition).not.toHaveBeenCalled();
  });

  it('has nothing to do on a page without a transition', async () => {
    dispatchEvent(Object.assign(new Event('pagereveal'), { viewTransition: null }));
    await pass(1000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends the transition at a press, and passes the press on to the link under the pointer', async () => {
    const clicks = link();
    reveal();
    press();
    expect(skipTransition).toHaveBeenCalledOnce();
    await pass(50);
    expect(clicks()).toBe(1);
    expect(document.elementFromPoint).toHaveBeenCalledExactlyOnceWith(30, 40);
    // Only the first one was held back.
    press();
    await pass(50);
    expect(clicks()).toBe(1);
  });

  it.each([
    ['a button', '<button id="on">Buy</button>'],
    ['a link that leads nowhere', '<a id="on">x</a>'],
    ['nothing', ''],
  ])('does not pass a press on to %s', async (_, markup) => {
    page(markup);
    const clicked = vi.fn();
    under = document.querySelector('#on');
    under?.addEventListener('click', clicked);
    reveal();
    press();
    await pass(50);
    expect(skipTransition).toHaveBeenCalledOnce();
    expect(clicked).not.toHaveBeenCalled();
  });

  it.each(['ctrlKey', 'metaKey', 'shiftKey'])('does not open in this tab what was asked for elsewhere (%s)', async (key) => {
    const clicks = link();
    reveal();
    press(html(), { [key]: true });
    await pass(50);
    expect(skipTransition).toHaveBeenCalledOnce();
    expect(clicks()).toBe(0);
  });

  it('leaves alone a press that reached its element, as from the keyboard', async () => {
    const clicks = link();
    page('<button id="other">x</button>');
    reveal();
    press($('#other'), { clientX: 0, clientY: 0 });
    await pass(50);
    expect(skipTransition).not.toHaveBeenCalled();
    expect(clicks()).toBe(0);
  });

  it('is not misled by a press that a script made', async () => {
    const clicks = link();
    reveal();
    press(html(), {}, false);
    await pass(50);
    expect(skipTransition).not.toHaveBeenCalled();
    press();
    await pass(50);
    expect(clicks()).toBe(1);
  });

  it('leaves presses alone once the transition is over', async () => {
    const clicks = link();
    reveal();
    done();
    await pass(10);
    press();
    await pass(50);
    expect(clicks()).toBe(0);
    expect(skipTransition).not.toHaveBeenCalled();
  });
});

describe('theme', () => {
  const style = () => document.querySelector('html > style')?.textContent;

  it('changes the accent tokens of Roblox, and nothing about the background', async () => {
    const { stop, errors } = await run('theme', '/home');
    const wash = 'color-mix(in srgb,#ffffff 12%,transparent)';
    expect(style()).toBe(
      'body{--color-action-emphasis-background:#335fff!important;' +
        '--color-action-emphasis-foreground:#ffffff!important;--color-system-emphasis:#335fff!important;' +
        '--color-action-soft-emphasis-background:color-mix(in srgb,#335fff 35%,transparent)!important}' +
        'body .MuiButton-containedPrimary:not(.Mui-disabled){background:#335fff!important;color:#ffffff!important}' +
        `body .MuiButton-containedPrimary:not(.Mui-disabled):hover{background-image:linear-gradient(${wash},${wash})!important}`,
    );
    stop();
    expect(document.querySelector('style')).toBeNull();
    expect(errors).toEqual([]);
  });

  it('paints the main buttons that no token reaches, with words that can be read, and leaves those that are off', async () => {
    await run('theme', '/home', {}, { accent: '#ffee00', black: false });
    page(
      '<button class="MuiButton-containedPrimary">Join</button><button class="MuiButton-containedPrimary Mui-disabled"></button>',
    );
    const [on, off] = $$('button').map((button) => getComputedStyle(button));
    expect([on?.background, on?.color]).toEqual(['#ffee00', '#111216']);
    expect([off?.background, off?.color]).not.toContain('#ffee00');
    // Pointed at, it keeps its color, with a wash of the color of its words on top.
    expect(style()).toContain(
      ':not(.Mui-disabled):hover{background-image:linear-gradient(color-mix(in srgb,#111216 12%,transparent),',
    );
  });

  it('makes dark mode black when asked to', async () => {
    await run('theme', '/home', {}, { accent: '#ffee00', black: true });
    expect(style()).toContain('--color-action-emphasis-foreground:#111216!important');
    expect(style()).toContain(
      'body.dark-theme{background:#000!important;--color-surface-0:#000!important;' +
        '--color-surface-100:#0b0b0d!important;--color-surface-200:#131316!important;' +
        '--color-surface-300:#1b1b1f!important;--color-common-navigation-bar:#000!important}',
    );
  });

  it('never puts anything but a colour into the style sheet', async () => {
    await run('theme', '/home', {}, { accent: 'red}body{display:none', black: false });
    expect(style()).toContain('--color-system-emphasis:#335fff!important');
    expect(style()).not.toContain('display:none');
  });

  it('draws the new colour as soon as it is chosen, with one style element', async () => {
    const { vault } = await run('theme', '/home');
    await vault.settings.update((saved) => ({ ...saved, theme: { on: true, accent: '#000000' } }));
    expect($$('style')).toHaveLength(1);
    expect(style()).toContain('--color-system-emphasis:#000000!important');
  });

  it.each([
    ['#000000', '#ffffff'],
    ['#ffffff', '#111216'],
    ['#335fff', '#ffffff'],
    ['#FFEE00', '#111216'],
    ['#0a0a0a', '#ffffff'],
    ['#ff0000', '#111216'],
    ['#0000ff', '#ffffff'],
    ['#00ff00', '#111216'],
  ])('writes on %s in %s', (color, expected) => {
    expect(readableOn(color)).toBe(expected);
  });

  it('always picks the text colour with more contrast', async () => {
    const luminance = (color: string) => {
      const [r = 0, g = 0, b = 0] = (color.match(/[0-9a-f]{2}/gi) ?? []).map((pair) => {
        const share = Number.parseInt(pair, 16) / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (light + 0.05) / (dark + 0.05);
    };
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffff }), (number) => {
        const color = `#${number.toString(16).padStart(6, '0')}`;
        const chosen = readableOn(color);
        const other = chosen === '#ffffff' ? '#111216' : '#ffffff';
        // One percent of slack for the point where both are about as good.
        expect(contrast(color, chosen)).toBeGreaterThanOrEqual(contrast(color, other) * 0.99);
      }),
      { numRuns: 500 },
    );
  });

  it('builds the same rule from the same choice', () => {
    expect(themeRule({ accent: '#123456', black: false })).toBe(themeRule({ accent: '#123456', black: false }));
    expect(themeRule({ accent: '#123456', black: true }).startsWith(themeRule({ accent: '#123456', black: false }))).toBe(true);
  });
});
