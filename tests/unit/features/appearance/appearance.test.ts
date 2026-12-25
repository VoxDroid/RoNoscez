import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { standStill } from '../../../../src/features/appearance/marks.ts';
import { readableOn, themeRule } from '../../../../src/features/appearance/theme.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';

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

  it('takes its entry away when it stops', async () => {
    page(MENU);
    const { stop } = await run('settingsLink', '/home');
    stop();
    expect($$('#settings-popover-menu li')).toHaveLength(1);
    expect($$('.rn-menu-entry')).toHaveLength(0);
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
    const { vault } = await run('declutter', '/home', {}, { download: false, robux: false, footer: true });
    expect(html().getAttribute('data-rn-declutter')).toBe('footer');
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
    standStill(stop.signal);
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

describe('theme', () => {
  const style = () => document.querySelector('html > style')?.textContent;

  it('changes the accent tokens of Roblox, and nothing about the background', async () => {
    const { stop, errors } = await run('theme', '/home');
    expect(style()).toBe(
      'body.rbx-body{--color-action-emphasis-background:#335fff!important;' +
        '--color-action-emphasis-foreground:#ffffff!important;--color-system-emphasis:#335fff!important}',
    );
    stop();
    expect(document.querySelector('style')).toBeNull();
    expect(errors).toEqual([]);
  });

  it('makes dark mode black when asked to', async () => {
    await run('theme', '/home', {}, { accent: '#ffee00', black: true });
    expect(style()).toContain('--color-action-emphasis-foreground:#111216!important');
    expect(style()).toContain(
      'body.rbx-body.dark-theme{background:#000!important;--color-surface-0:#000!important;' +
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
