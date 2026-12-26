import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../locales/en.json' with { type: 'json' };
import { CATALOG, FEATURE_IDS, SECTIONS } from '../../../src/catalog.ts';
import { speak } from '../../../src/core/i18n.ts';
import { createVault, exportVault } from '../../../src/core/vault.ts';
import { LANGUAGE_NAMES } from '../../../src/options/languages.ts';
import { start } from '../../../src/options/options.ts';
import type { FakeChrome, FakeStorage } from '../../support/chrome.ts';
import { $, $$, byName, choose, textOf } from '../../support/feature.ts';
import { textFiles } from '../../support/texts.ts';

const HOSTILE = '<img src=x onerror=alert(1)>';
const VIEWS = [...SECTIONS, 'privacy'];

const stored = () => (chrome.storage.local as unknown as FakeStorage).values;
const vault = () => createVault(chrome.storage.local);

async function open(hash = '', seed: Record<string, unknown> = {}, query = ''): Promise<void> {
  await chrome.storage.local.set(seed);
  history.replaceState(null, '', `https://www.roblox.com/options.html${query}${hash}`);
  // happy-dom reports a "hashchange" for this too, a moment later. It has to be over before the page listens.
  await settle();
  await start(document.body);
}

/** Goes to another part of the page, as a link does. */
async function go(hash: string): Promise<void> {
  location.hash = hash;
  await settle();
}

/** Lets events and the reads from the fake storage finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

const heading = () => textOf(document.querySelector('main h2'));
const titles = () => $$('main .setting h3').map(textOf);
const current = () => $$('nav a[aria-current=page]').map(textOf);
const toastText = () => textOf(document.querySelector('.rn-toast'));

async function search(value: string): Promise<void> {
  const box = byName<HTMLInputElement>('Search settings');
  box.value = value;
  box.dispatchEvent(new Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 140));
}

/** The block of the setting with this title. */
function setting(title: string): HTMLElement {
  const found = $$('main .setting').find((block) => textOf(block.querySelector('h3')) === title);
  if (!found) throw new Error(`No setting "${title}" in ${titles().join(', ')}`);
  return found;
}

describe('the settings page', () => {
  it('draws the brand, a search box, the sections and the first section', async () => {
    await open();
    expect(document.title).toBe('RoNoscez · Settings');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.classList.contains('popup')).toBe(false);
    expect(textOf($('h1'))).toBe('RoNoscez');
    expect($('nav').getAttribute('aria-label')).toBe('Settings');
    expect($$('nav a').map((link) => [textOf(link), link.getAttribute('href')])).toEqual([
      ['Experiences', '#experiences'],
      ['Servers', '#servers'],
      ['Finding things', '#home'],
      ['People', '#profiles'],
      ['Marketplace', '#marketplace'],
      ['Communities', '#communities'],
      ['Look', '#appearance'],
      ['Your data', '#privacy'],
    ]);
    expect(current()).toEqual(['Experiences']);
    expect(heading()).toBe('Experiences');
    expect(titles()).toEqual([
      'At a glance',
      'Badges',
      'Passes',
      'Friends who played',
      'Products sold inside',
      'Places',
      'Live numbers',
      'Events',
      'Badge details',
      'Peek at badges',
    ]);
    expect(textOf($('.colophon'))).toBe(
      `RoNoscez 0.1.0 is free and open source. It is not made by or connected to Roblox. Privacy policy · Source codeLanguageSame as Roblox${Object.values(LANGUAGE_NAMES).join('')}`,
    );
    expect($$<HTMLAnchorElement>('.colophon a').map((link) => [textOf(link), link.href])[0]).toEqual([
      '0.1.0',
      'https://github.com/VoxDroid/RoNoscez/releases/tag/v0.1.0',
    ]);
    expect($$<HTMLAnchorElement>('.colophon a').map(({ href }) => href)).toEqual([
      'https://github.com/VoxDroid/RoNoscez/releases/tag/v0.1.0',
      'https://github.com/VoxDroid/RoNoscez/blob/main/PRIVACY.md',
      'https://github.com/VoxDroid/RoNoscez',
    ]);
  });

  it('is narrower in the toolbar window', async () => {
    await open('', {}, '?popup');
    expect(document.documentElement.classList.contains('popup')).toBe(true);
  });

  it.each(VIEWS)('shows the %s view for its address, with its explanation', async (view) => {
    await open(`#${view}`);
    expect(textOf($('.section-head p'))).not.toMatch(/^$|^section_/);
    expect($$('nav a[aria-current=page]').map((link) => link.getAttribute('href'))).toEqual([`#${view}`]);
    expect($$('.colophon')).toHaveLength(1);
  });

  it('shows every feature in exactly one section, with a switch', async () => {
    await open();
    const seen: string[] = [];
    for (const view of SECTIONS) {
      await go(`#${view}`);
      seen.push(...$$('main .setting > .line [role=switch]').map((control) => control.getAttribute('aria-label') ?? ''));
    }
    expect(seen).toHaveLength(FEATURE_IDS.length);
    expect(seen.filter((name) => name === '' || name.startsWith('f_'))).toEqual([]);
  });

  it('follows the address and falls back to the first section', async () => {
    await open('#servers');
    expect(titles()).toEqual(['Better server list', 'Quick join', 'Private server details']);
    await go('#privacy');
    expect(heading()).toBe('Your data');
    await go('#<img>');
    expect(heading()).toBe('Experiences');
    expect(current()).toEqual(['Experiences']);
  });
});

describe('switches and options', () => {
  it('saves only what differs from the defaults', async () => {
    await open();
    const flip = byName('Badges');
    flip.click();
    await vi.waitFor(() => expect(stored()['settings']).toEqual({ experienceBadges: { on: false } }));
    flip.click();
    await vi.waitFor(() => expect(stored()['settings']).toEqual({}));
  });

  it('keeps the last of two quick presses', async () => {
    await open();
    const flip = byName('Passes');
    flip.click();
    flip.click();
    flip.click();
    await settle();
    expect(stored()['settings']).toEqual({ experiencePasses: { on: false } });
    expect(flip.getAttribute('aria-checked')).toBe('false');
  });

  it('hides the options of a feature that is off', async () => {
    await open('#appearance');
    const colors = setting('Colors');
    const options = $('.options', colors);
    expect(options.hidden).toBe(true);
    byName('Colors', colors).click();
    expect(options.hidden).toBe(false);
    byName('Colors', colors).click();
    expect(options.hidden).toBe(true);
    expect(setting('Settings link').querySelector('.options')).toBeNull();
  });

  it('shows what was saved', async () => {
    await open('#servers', {
      settings: { serverBrowser: { sort: 'most', remember: false }, quickJoin: { on: false } },
    });
    const browser = setting('Better server list');
    // The attribute, not `.value`: happy-dom reads the wrong one when the third option is preselected.
    expect(byName<HTMLSelectElement>('Show first', browser).value).toBe('most');
    expect(byName('Remember the servers I join', browser).getAttribute('aria-checked')).toBe('false');
    expect(byName('Quick join').getAttribute('aria-checked')).toBe('false');
    expect($('.options', setting('Quick join')).hidden).toBe(true);
  });

  it('saves a chosen value, a switched option and a colour', async () => {
    await open('#servers');
    const browser = setting('Better server list');
    expect($$('select option', browser).map(textOf)).toEqual(['Best connection', 'Fewest players', 'Most players']);
    choose('Show first', 'fewest', browser);
    byName('Remember the servers I join', browser).click();
    await vi.waitFor(() => expect(stored()['settings']).toEqual({ serverBrowser: { sort: 'fewest', remember: false } }));

    await go('#appearance');
    const accent = byName<HTMLInputElement>('Accent color');
    expect(accent.type).toBe('color');
    expect(accent.value).toBe('#335fff');
    accent.value = '#ff0000';
    accent.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(stored()['settings']).toMatchObject({ theme: { accent: '#ff0000' } }));
  });

  describe('what somebody paid for their Robux', () => {
    const rate = () => byName<HTMLInputElement>('Your own price for 1,000 Robux');
    const write = (value: string) => {
      rate().value = value;
      rate().dispatchEvent(new Event('change'));
    };

    it('shows the example as it is written, with its sign and every figure', async () => {
      await open('#marketplace', { settings: { realMoney: { on: true } } });
      expect(rate().placeholder).toBe(en.f_realMoney_o_rate_hint);
    });

    it('is a short text, and only asked while the feature is on', async () => {
      await open('#marketplace');
      expect($('.options', setting('Real money')).hidden).toBe(true);
      byName('Real money').click();
      expect($('.options', setting('Real money')).hidden).toBe(false);
      expect([rate().type, rate().getAttribute('maxlength'), rate().value]).toEqual(['text', '20', '']);
    });

    it('is saved without the spaces around it, and forgotten when emptied', async () => {
      await open('#marketplace', { settings: { realMoney: { on: true } } });
      write('  PHP 699  ');
      await vi.waitFor(() => expect(stored()['settings']).toEqual({ realMoney: { on: true, rate: 'PHP 699' } }));
      write('   ');
      await vi.waitFor(() => expect(stored()['settings']).toEqual({ realMoney: { on: true } }));
    });

    it('says what it comes to, for what was saved and for what is being written', async () => {
      await open('#marketplace', { settings: { realMoney: { on: true, rate: 'PHP 699' } } });
      const comes = () => textOf($(`#${rate().getAttribute('aria-describedby')}`, rate().parentElement as HTMLElement));
      const marked = () => [rate().hasAttribute('data-wrong'), rate().getAttribute('aria-invalid')];
      const type = (value: string) => {
        rate().value = value;
        rate().dispatchEvent(new Event('input'));
      };
      expect(comes()).toBe('1,000 Robux ≈ PHP 699.00');
      type('9,99 €');
      expect(comes()).toBe('1,000 Robux ≈ 9.99 €');
      type('¥1,500');
      expect(comes()).toBe('1,000 Robux ≈ ¥1,500');
      expect(marked()).toEqual([false, 'false']);
      type('cheap');
      expect(comes()).toBe('');
      expect(marked()).toEqual([true, 'true']);
      // Nothing is not wrong.
      type('  ');
      expect(marked()).toEqual([false, 'false']);
      expect(comes()).toBe('Known as soon as you open Roblox');
      // It is read with the field, left to right in every language, and not at every key.
      const result = $(`#${rate().getAttribute('aria-describedby')}`);
      expect([result.getAttribute('dir'), result.getAttribute('role')]).toEqual(['ltr', null]);
    });

    it('can be left to Roblox, in its currency or in another one', async () => {
      const PESOS = { at: 1, price: { code: 'PHP', robux: 1000, amount: 680 } };
      await open('#marketplace', { settings: { realMoney: { on: true } }, price: PESOS });
      const comes = () => textOf($(`#${rate().getAttribute('aria-describedby')}`));
      const list = byName<HTMLSelectElement>('Currency');
      expect([list.value, textOf(list.options[0])]).toEqual(['auto', 'As on Roblox (PHP)']);
      expect([...list.options].map(textOf)).toContain('EUR · Euro');
      expect(comes()).toBe('1,000 Robux ≈ ₱680.00');
      list.value = 'JPY';
      list.dispatchEvent(new Event('change'));
      expect(comes()).toMatch(/^1,000 Robux ≈ ¥[\d,]+$/);
      await vi.waitFor(() => expect(stored()['settings']).toEqual({ realMoney: { on: true, currency: 'JPY' } }));
      // Another tab found out what it is today.
      await chrome.storage.local.set({ price: { at: 2, price: { ...PESOS.price, code: 'JPY', amount: 1500 } } });
      await vi.waitFor(() => expect(comes()).toBe('1,000 Robux ≈ ¥1,500'));
    });

    it('minds nobody who is looking at something else when Roblox says another price', async () => {
      await open('#privacy');
      const before = $('main').textContent;
      await chrome.storage.local.set({ price: { at: 2, price: { code: 'PHP', robux: 1000, amount: 680 } } });
      await settle();
      expect($('main').textContent).toBe(before);
    });

    it('keeps the list usable for a bare number, which is money in the chosen currency', async () => {
      await open('#marketplace', { settings: { realMoney: { on: true, rate: '9.99' } } });
      const list = () => byName<HTMLSelectElement>('Currency');
      const comes = () => textOf($(`#${rate().getAttribute('aria-describedby')}`));
      expect(list().disabled).toBe(false);
      list().value = 'USD';
      list().dispatchEvent(new Event('change'));
      expect(comes()).toBe('1,000 Robux ≈ $9.99');
    });

    it('leaves the currency alone while an own price names another', async () => {
      await open('#marketplace', { settings: { realMoney: { on: true, rate: 'PHP 699' } } });
      const list = () => byName<HTMLSelectElement>('Currency');
      const type = (value: string) => {
        rate().value = value;
        rate().dispatchEvent(new Event('input'));
      };
      expect(list().disabled).toBe(true);
      type('');
      expect(list().disabled).toBe(false);
      type('cheap');
      expect(list().disabled).toBe(false);
      type('9,99 €');
      expect(list().disabled).toBe(true);
    });

    it('is saved a moment after typing too, for whoever closes the window then', async () => {
      await open('#marketplace', { settings: { realMoney: { on: true } } });
      const set = vi.spyOn(chrome.storage.local, 'set');
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const type = async (value: string, wait: number) => {
        rate().value = value;
        rate().dispatchEvent(new Event('input'));
        await vi.advanceTimersByTimeAsync(wait);
      };
      await type('PHP 6', 299);
      await type(' PHP 699 ', 299);
      expect(set).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      vi.useRealTimers();
      await vi.waitFor(() => expect(stored()['settings']).toEqual({ realMoney: { on: true, rate: 'PHP 699' } }));
      expect(set).toHaveBeenCalledOnce();
    });

    it('shows what was saved, as text', async () => {
      await open('#marketplace', { settings: { realMoney: { on: true, rate: '"><b>9</b>' } } });
      expect(rate().value).toBe('"><b>9</b>');
      expect($('main').querySelector('.options b')).toBeNull();
    });
  });

  describe('looking for friends while Roblox is closed', () => {
    const name = 'Also look while Roblox is closed. Roblox may then show you as online for as long as your browser is open.';
    const permissions = () => (chrome as unknown as FakeChrome).permissions;

    it('asks for the permission it needs, and only for that one', async () => {
      const request = vi.spyOn(permissions(), 'request');
      await open('#profiles');
      byName(name).click();
      await vi.waitFor(() => expect(stored()['settings']).toEqual({ lastOnline: { background: true } }));
      expect(request).toHaveBeenCalledExactlyOnceWith({ origins: ['https://friends.roblox.com/*'] });
      expect(byName(name).getAttribute('aria-checked')).toBe('true');
      byName(name).click();
      await vi.waitFor(() => expect(stored()['settings']).toEqual({}));
      expect(request).toHaveBeenCalledOnce();
    });

    it('goes off together with the feature, because the permission goes back', async () => {
      await open('#profiles', { settings: { lastOnline: { background: true } } });
      expect(byName(name).getAttribute('aria-checked')).toBe('true');
      byName('Last online').click();
      expect(byName(name).getAttribute('aria-checked')).toBe('false');
    });

    it('stays off when the browser cannot ask', async () => {
      vi.spyOn(permissions(), 'request').mockRejectedValue(new Error('not allowed here'));
      await open('#profiles');
      byName(name).click();
      await vi.waitFor(() => expect(byName(name).getAttribute('aria-checked')).toBe('false'));
    });

    it('is turned on in a tab, because the question can close the toolbar window', async () => {
      await open('?popup#profiles');
      const link = byName<HTMLAnchorElement>('Turn on in a tab');
      expect([link.getAttribute('href'), link.target]).toEqual(['/options.html#profiles', '_blank']);
    });

    it('stays off when the answer is no', async () => {
      permissions().answer = false;
      await open('#profiles');
      byName(name).click();
      await vi.waitFor(() => expect(byName(name).getAttribute('aria-checked')).toBe('false'));
      await settle();
      expect(stored()['settings'] ?? {}).toEqual({});
    });
  });

  it.each([
    ['the words next to a switch', () => $('.line > div', setting('Peek'))],
    ['its part of the picture', () => $('.sketch [data-feature=cardPeek]')],
  ])('keeps a half-typed word when %s are pressed', async (_, what) => {
    await open('#home');
    const field = byName<HTMLInputElement>('A word in the name');
    field.focus();
    field.value = 'tycoon simul';
    // A press on what takes no focus leaves it on the page as a whole.
    field.blur();
    what().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => expect(stored()['settings']).toEqual({ cardPeek: { on: false } }));
    await settle();
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe('tycoon simul');
    expect(document.activeElement).toBe(byName('Peek'));
  });

  it.each(['rubbish', 42, [1], { theme: 'on' }, { theme: { on: 'yes', accent: 'red}body{}' } }])(
    'falls back to the defaults when the saved settings are %j',
    async (value) => {
      await open('#appearance', { settings: value });
      expect(byName('Colors').getAttribute('aria-checked')).toBe('false');
      expect(byName('Settings link').getAttribute('aria-checked')).toBe('true');
      expect(byName<HTMLInputElement>('Accent color').value).toBe('#335fff');
    },
  );

  it('marks the page while hiding is off, so that the choice of a Hide button is left out', async () => {
    await open('#home', { settings: { hiddenExperiences: { on: false } } });
    const off = () => document.documentElement.classList.contains('no-hiding');
    const line = () => byName('Hide', setting('Card buttons')).closest('.line') as HTMLElement;
    expect([off(), line().classList.contains('needs-hiding')]).toEqual([true, true]);
    expect(byName('Play', setting('Card buttons')).closest('.needs-hiding')).toBeNull();
    byName('Hidden experiences').click();
    await vi.waitFor(() => expect(off()).toBe(false));
    // Somebody else turns it off, while the keyboard is on a switch here and nothing is drawn anew.
    byName('Peek').focus();
    await vault().settings.set({ hiddenExperiences: { on: false } });
    await settle();
    expect(off()).toBe(true);
  });

  it('draws again when a setting changes somewhere else', async () => {
    await open();
    await chrome.storage.local.set({ settings: { experienceBadges: { on: false } } });
    await vi.waitFor(() => expect(byName('Badges').getAttribute('aria-checked')).toBe('false'));
  });

  it('does not draw again under someone who is using a control', async () => {
    await open();
    const flip = byName('Badges');
    flip.focus();
    await chrome.storage.local.set({ settings: { experiencePasses: { on: false } } });
    await settle();
    expect(flip.isConnected).toBe(true);
    expect(byName('Passes').getAttribute('aria-checked')).toBe('true');
  });

  it('does draw again when the focused window is another one', async () => {
    await open();
    byName('Badges').focus();
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    await chrome.storage.local.set({ settings: { experiencePasses: { on: false } } });
    await vi.waitFor(() => expect(byName('Passes').getAttribute('aria-checked')).toBe('false'));
  });
});

describe('search', () => {
  it('finds settings in every section by title or explanation, whatever the case', async () => {
    await open();
    await search('  SERVER ');
    expect(titles()).toEqual(expect.arrayContaining(['Better server list', 'Quick join']));
    expect(titles()).not.toContain('Badges');
    expect(current()).toEqual([]);
    expect(document.querySelector('.section-head')).toBeNull();
    expect($$('.colophon')).toHaveLength(1);
    await search('ctrl+k');
    expect(titles()).toEqual(['Quick search']);
  });

  it('finds a setting by one of its options', async () => {
    await open();
    await search('remember the servers');
    expect(titles()).toEqual(['Better server list', 'Quick join']);
  });

  it.each([
    ['fewest players', ['Better server list']],
    ['quiet server', ['Quick join']],
    ['best connection', ['Better server list', 'Quick join']],
    ['word in the name', ['Hidden experiences']],
  ])('finds "%s", which is written on a setting', async (words, found) => {
    await open();
    await search(words);
    expect(titles()).toEqual(found);
  });

  it('says that nothing matches, with the words as they were typed', async () => {
    await open();
    await search(HOSTILE);
    expect(textOf($('main .rn-empty p'))).toBe(`No setting matches “${HOSTILE}”.`);
    expect($('main').querySelector('img')).toBeNull();
    expect(titles()).toEqual([]);
    // Also for those who do not see it.
    const said = () => textOf($('[role=status].rn-hidden'));
    expect(said()).toBe(`No setting matches “${HOSTILE}”.`);
    await search('streamer');
    expect(said()).toMatch(/^\d+ settings? found$/);
  });

  it('gives the section back when the box is emptied', async () => {
    await open('#home');
    await search('badge');
    await search('');
    expect(heading()).toBe('Finding things');
    expect(current()).toEqual(['Finding things']);
  });

  it('lets the found settings be changed', async () => {
    await open();
    await search('streamer');
    byName('Streamer mode').click();
    await vi.waitFor(() => expect(stored()['settings']).toEqual({ streamerMode: { on: true } }));
  });

  it('is cleared by choosing another section', async () => {
    await open();
    await search('server');
    await go('#communities');
    expect(byName<HTMLInputElement>('Search settings').value).toBe('');
    expect(titles()).toEqual([
      'Community details',
      'Peek at communities',
      'Your communities',
      'Requests waiting',
      'Find a member',
      'Ranks',
      'Friends in a community',
    ]);
    expect(current()).toEqual(['Communities']);
  });

  // The link of the section one is already on does not change the address, so
  // no "hashchange" follows and the results stay.
  it('gives the section back when its own link is pressed', async () => {
    await open('#servers');
    await search('badge');
    byName<HTMLAnchorElement>('Servers').click();
    await settle();
    expect(heading()).toBe('Servers');
  });
});

describe('what is no feature but is looked for all the same', () => {
  const elsewhere = () => $$<HTMLAnchorElement>('main .elsewhere a');
  const empty = () => $$('main .rn-empty');

  it.each([
    'backup',
    'delete everything',
    'spending',
    'YOUR DATA',
    'start over',
    'watched',
    'favorite friends and labels',
    'folders and order',
    'friends list',
    'last online',
    'hidden experiences',
  ])('offers the way to your data for "%s"', async (words) => {
    await open('#servers');
    await search(words);
    expect(elsewhere().map((link) => [textOf(link), link.getAttribute('href')])).toEqual([['Your data', '#privacy']]);
    expect(empty()).toEqual([]);
    // Those who do not see it hear the same, and not that there is nothing.
    const found = titles().length;
    expect(textOf($('[role=status].rn-hidden'))).toBe(found ? `${found} setting${found > 1 ? 's' : ''} found` : 'Your data');
  });

  it('offers it above the settings that fit too', async () => {
    await open('#servers');
    await search('pinned experiences');
    expect(elsewhere()).toHaveLength(1);
    expect(titles().length).toBeGreaterThan(0);
    expect($('main').firstElementChild?.className).toBe('elsewhere');
    await go('#privacy');
    expect(heading()).toBe('Your data');
  });

  it('leads out of the search also from your data itself, where the address stays the same', async () => {
    await open('#privacy');
    await search('backup');
    elsewhere()[0]?.click();
    await settle();
    expect(byName<HTMLInputElement>('Search settings').value).toBe('');
    expect(heading()).toBe('Your data');
    expect(elsewhere()).toEqual([]);
  });

  it('does not offer it for other words', async () => {
    await open('#servers');
    await search('zzz');
    expect(elsewhere()).toEqual([]);
    expect(empty()).toHaveLength(1);
  });
});

describe('the toolbar window', () => {
  /** The tab behind the window, and what its page answers. */
  function behind(answer: () => Promise<unknown>) {
    const query = vi.fn(async () => [{ id: 7 }]);
    const sendMessage = vi.fn(answer);
    Object.assign(chrome.tabs, { query, sendMessage });
    return { query, sendMessage };
  }

  it.each([
    ['item', 'Marketplace'],
    ['marketplace', 'Marketplace'],
    ['profile', 'People'],
    ['friends', 'People'],
    ['home', 'Finding things'],
    ['charts', 'Finding things'],
    ['experience', 'Experiences'],
    ['community', 'Communities'],
    // As much for servers as for the Marketplace.
    ['inventory', 'Marketplace'],
    // Nothing is for this page in particular.
    ['other', 'Experiences'],
  ])('opens at the section for the page behind it: %s', async (kind, section) => {
    const { query, sendMessage } = behind(async () => kind);
    await open('', {}, '?popup');
    await settle();
    expect(heading()).toBe(section);
    expect(current()).toEqual([section]);
    expect(query).toHaveBeenCalledExactlyOnceWith({ active: true, currentWindow: true });
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(7, 'ronoscez:page');
  });

  it('opens as ever when the tab is no page of Roblox, or there is none', async () => {
    behind(async () => Promise.reject(new Error('Receiving end does not exist.')));
    await open('', {}, '?popup');
    await settle();
    expect(heading()).toBe('Experiences');
    Object.assign(chrome.tabs, { query: async () => [] });
    await open('', {}, '?popup');
    await settle();
    expect(heading()).toBe('Experiences');
  });

  it('keeps the section that its address names', async () => {
    const { query } = behind(async () => 'item');
    await open('#servers', {}, '?popup');
    await settle();
    expect(heading()).toBe('Servers');
    expect(query).not.toHaveBeenCalled();
  });

  it('asks nobody in a tab', async () => {
    const { query } = behind(async () => 'item');
    await open();
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    ['has had the time to read', () => vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 301)],
    ['has scrolled', () => (document.body.scrollTop = 40)],
  ])('keeps its section when the answer comes and somebody %s', async (_, meanwhile) => {
    let answer: (kind: string) => void = () => undefined;
    behind(() => new Promise((resolve) => (answer = resolve)));
    await open('', {}, '?popup');
    meanwhile();
    const before = $('main').firstElementChild;
    answer('item');
    await settle();
    expect($('main').firstElementChild).toBe(before);
    expect(location.hash).toBe('');
    document.body.scrollTop = 0;
  });

  it.each([
    ['chose a section', async () => go('#servers'), 'Servers'],
    ['is on a switch', async () => byName('Badges').focus(), 'Experiences'],
    ['is searching', async () => search('badge'), undefined],
  ])('does not wait for the answer, and leaves alone whoever %s before it', async (_, act, section) => {
    let answer: (kind: string) => void = () => undefined;
    behind(() => new Promise((resolve) => (answer = resolve)));
    await open('', {}, '?popup');
    expect(heading()).toBe('Experiences');
    await act();
    const before = $('main').firstElementChild;
    answer('item');
    await settle();
    expect($('main').firstElementChild).toBe(before);
    expect(document.querySelector('main h2')?.textContent).toBe(section);
  });
});

describe('another section', () => {
  it('starts at its top, also in the toolbar window where the body scrolls', async () => {
    await open('#servers');
    const up = vi.spyOn(window, 'scrollTo');
    document.body.scrollTop = 200;
    await go('#profiles');
    expect(up).toHaveBeenCalledWith(0, 0);
    expect(document.body.scrollTop).toBe(0);
  });
});

describe('words that hide experiences', () => {
  const field = () => byName<HTMLInputElement>('A word in the name');
  const words = () => $$('.hiding .word').map(textOf);
  const rules = () => stored()['rules'];
  const maker = { id: 3, type: 'User', name: 'Maker', places: [20], at: 5 };

  it('are added with the button or Enter, without doubles, and taken away again', async () => {
    await open('#home', { rules: { words: [], makers: [maker] } });
    expect(field().maxLength).toBe(50);
    await vi.waitFor(() => expect(words()).toEqual(['By Maker']));
    field().value = '  Brainrot ';
    // Enter also ends a word in Japanese, Chinese and Korean, before it is finished.
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    expect(field().value).not.toBe('');
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() => expect(words()).toEqual(['Brainrot', 'By Maker']));
    expect(field().value).toBe('');
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    field().value = 'BRAINROT';
    $<HTMLButtonElement>('.hiding .written button').click();
    await vi.waitFor(() => expect(words()).toEqual(['BRAINROT', 'By Maker']));
    field().value = '   ';
    $<HTMLButtonElement>('.hiding .written button').click();
    await settle();
    expect(rules()).toEqual({ words: ['BRAINROT'], makers: [maker] });
    byName('Remove BRAINROT').click();
    expect(document.activeElement).toBe(field());
    await vi.waitFor(() => expect(words()).toEqual(['By Maker']));
    // The second half of a double click would take what moved under the pointer.
    byName('Remove By Maker').dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true }));
    await settle();
    expect(words()).toEqual(['By Maker']);
    byName('Remove By Maker').click();
    await vi.waitFor(() => expect(words()).toEqual([]));
  });

  it('are only there while hiding is on, and among your data', async () => {
    await open('#home', { settings: { hiddenExperiences: { on: false } }, rules: { words: ['tycoon'], makers: [maker] } });
    expect($('.options', setting('Hidden experiences')).hidden).toBe(true);
    await go('#privacy');
    const list = () => $$('.entries li', setting('Hidden experiences')).map((entry) => textOf(entry));
    expect(list()).toEqual(['“tycoon”', 'By Maker']);
    byName('Remove “tycoon”').click();
    await vi.waitFor(() => expect(list()).toEqual(['By Maker']));
    byName('Remove By Maker').click();
    await vi.waitFor(() => expect(rules()).toEqual({ words: [], makers: [] }));
  });
});

describe('your data', () => {
  const experience = (universeId: number, name: string) => ({ universeId, placeId: universeId * 10, name });
  const seed = () => ({
    pins: [experience(1, 'Pinned one'), experience(2, HOSTILE)],
    hidden: [experience(3, 'Hidden one')],
    'note:profile:5': HOSTILE,
    'note:experience:6': 'fun',
    'note:community:7': 'nice',
    servers: [{ placeId: 10, serverId: 'a', name: 'x', at: 1 }],
    items: [{ id: 9, type: 'Asset', name: 'Hat', at: 2 }],
    friends: [{ userId: 1, at: 1, friends: [{ id: 2, name: 'b' }], changes: [] }],
    seen: { userId: 1, at: 5, asked: 5, people: { '1:2': { at: 5, game: 'Tower', placeId: 3 } } },
  });

  const HISTORY = 'Servers you joined, items you looked at, and when you were last on the page of an experience.';
  const entries = (title: string) => $$('li > span', setting(title)).map(textOf);
  const about = (title: string) => textOf($('.line p', setting(title)));

  it('says that nothing is saved, and offers nothing to clear', async () => {
    await open('#privacy');
    for (const title of ['Pinned experiences', 'Hidden experiences', 'Private notes', 'Watched prices']) {
      expect(about(title)).toBe('Nothing saved.');
      expect(setting(title).querySelector('ul')).toBeNull();
    }
    expect(about('Favorite friends and labels')).toBe('Who your favorites are, and the labels you gave. Nothing saved.');
    expect(about('Recently viewed')).toBe(`${HISTORY} Nothing saved.`);
    expect(about('Friends list')).toBe('The last list that Friend changes compared with, for each account. Nothing saved.');
    expect(about('Last online')).toBe('When your friends were last seen online, and what they were playing. Nothing saved.');
    expect($$('main button').map(textOf)).toEqual(['Load a file', 'Save a file', 'Start over', 'Delete everything']);
  });

  it('lists everything that is kept, with names as text', async () => {
    await open('#privacy', seed());
    expect(entries('Pinned experiences')).toEqual(['Pinned one', HOSTILE]);
    expect(entries('Hidden experiences')).toEqual(['Hidden one']);
    expect(entries('Private notes')).toEqual([`Person 5: ${HOSTILE}`, 'Experience 6: fun', 'Community 7: nice']);
    expect(about('Pinned experiences')).toBe('2 entries');
    expect(about('Hidden experiences')).toBe('1 entry');
    expect(about('Private notes')).toBe('3 entries');
    expect(about('Recently viewed')).toBe(`${HISTORY} 2 entries`);
    expect(about('Friends list')).toBe('The last list that Friend changes compared with, for each account. 1 entry');
    expect($('main').querySelector('li img')).toBeNull();
    expect(byName(`Remove ${HOSTILE}`)).not.toBeNull();
  });

  it('calls an experience that was saved without a name by its number, and leads to it', async () => {
    await open('#privacy', { pins: [experience(1, '')], hidden: [experience(3, '')] });
    for (const title of ['Pinned experiences', 'Hidden experiences']) {
      const number = title === 'Pinned experiences' ? 10 : 30;
      const link = $<HTMLAnchorElement>('li a', setting(title));
      expect([entries(title), link.href, link.target]).toEqual([
        [`Experience ${number}`],
        `https://www.roblox.com/games/${number}`,
        '_blank',
      ]);
    }
    byName('Remove Experience 30').click();
    await vi.waitFor(() => expect(textOf($('.rn-toast > span'))).toBe('Removed: Experience 30'));
    expect(stored()['hidden']).toEqual([]);
  });

  it('removes one entry at a time and draws the list again', async () => {
    await open('#privacy', seed());
    byName('Remove Pinned one').click();
    await vi.waitFor(() => expect(entries('Pinned experiences')).toEqual([HOSTILE]));
    expect(stored()['pins']).toEqual([experience(2, HOSTILE)]);

    byName('Remove Hidden one').click();
    await vi.waitFor(() => expect(about('Hidden experiences')).toBe('Nothing saved.'));
    expect(stored()['hidden']).toEqual([]);

    byName('Remove Experience 6: fun').click();
    await vi.waitFor(() => expect(entries('Private notes')).toHaveLength(2));
    expect(stored()).not.toHaveProperty('note:experience:6');
    expect(stored()).toMatchObject({ 'note:profile:5': HOSTILE, 'note:community:7': 'nice' });
  });

  it('says whose a note is by leading to the page, in a tab of its own', async () => {
    await open('#privacy', seed());
    const links = $$<HTMLAnchorElement>('a', setting('Private notes'));
    expect(links.map((link) => [textOf(link), link.href, link.target, link.rel])).toEqual([
      ['Person 5', 'https://www.roblox.com/users/5/profile', '_blank', 'noopener'],
      ['Experience 6', 'https://www.roblox.com/games/6', '_blank', 'noopener'],
      ['Community 7', 'https://www.roblox.com/communities/7', '_blank', 'noopener'],
    ]);
  });

  /** Presses the Undo of the message. */
  const undo = () => {
    const back = $$<HTMLButtonElement>('.rn-toast button').find((one) => textOf(one) === 'Undo');
    if (!back) throw new Error(`No way back in "${toastText()}"`);
    back.click();
  };
  const maker = { id: 3, type: 'User', name: 'Maker', places: [20], at: 5 };
  const price = { id: 1, type: 'Asset', name: 'Hat', price: 5, at: 1, full: true };
  const kept = () => ({
    ...seed(),
    rules: { words: ['tycoon', 'obby'], makers: [maker] },
    watched: [price, { ...price, type: 'Bundle', name: 'Head' }],
  });

  it.each([
    ['Pinned experiences', 'Pinned one', 'Removed: Pinned one', 'pins'],
    ['Hidden experiences', 'Hidden one', 'Removed: Hidden one', 'hidden'],
    ['Hidden experiences', '“obby”', 'Removed: “obby”', 'rules'],
    ['Hidden experiences', 'By Maker', 'Removed: Maker', 'rules'],
    // The last one: the made-up storage, unlike a browser, lists what is written again at its end.
    ['Private notes', 'Community 7: nice', 'Removed: Private note', 'note:community:7'],
    ['Watched prices', 'Head', 'Removed: Head', 'watched'],
  ])('puts back what was removed from %s, "%s", where it was', async (title, label, said, key) => {
    await open('#privacy', kept());
    const before = structuredClone(stored()[key]);
    const listed = entries(title);
    byName(`Remove ${label}`).click();
    await vi.waitFor(() => expect(entries(title)).toEqual(listed.filter((entry) => entry !== label)));
    expect(textOf($('.rn-toast > span'))).toBe(said);
    // A name is covered in streamer mode, like the list. Of a note, nothing is said that would have to be.
    expect($('.rn-toast').classList.contains('rn-about-person')).toBe(key !== 'note:community:7');
    undo();
    await vi.waitFor(() => expect(entries(title)).toEqual(listed));
    expect(stored()[key]).toEqual(before);
    // The keyboard goes back to it.
    await vi.waitFor(() => expect(document.activeElement).toBe(byName(`Remove ${label}`)));
  });

  const press = (name: string, detail: number) => byName(name).dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));

  it('takes only one entry for a double click on its cross, or a key that is held down', async () => {
    await open('#privacy', kept());
    press('Remove “tycoon”', 1);
    await vi.waitFor(() => expect(entries('Hidden experiences')).not.toContain('“tycoon”'));
    const listed = entries('Hidden experiences');
    // The second half of the click lands on the cross that moved there.
    press('Remove “obby”', 2);
    await settle();
    expect(entries('Hidden experiences')).toEqual(listed);
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true });
    expect(byName('Remove “obby”').dispatchEvent(held)).toBe(false);
  });

  it('does not put a note back over one that was written since', async () => {
    await open('#privacy', seed());
    byName('Remove Experience 6: fun').click();
    await vi.waitFor(() => expect(toastText()).toContain('Removed'));
    await vault().note('experience:6').set('newer');
    undo();
    await vi.waitFor(() => expect(entries('Private notes')).toContain('Experience 6: newer'));
    expect(stored()['note:experience:6']).toBe('newer');
  });

  it('brings it back from another section too, and draws nothing anew there', async () => {
    await open('#privacy', seed());
    byName('Remove Pinned one').click();
    await vi.waitFor(() => expect(toastText()).toContain('Removed'));
    await go('#home');
    const field = byName<HTMLInputElement>('A word in the name');
    field.value = 'half';
    undo();
    await vi.waitFor(() => expect(stored()['pins']).toHaveLength(2));
    await settle();
    expect(field.isConnected).toBe(true);
  });

  it('says nothing about a way back when it could not be removed', async () => {
    await open('#privacy', seed());
    vi.spyOn(chrome.storage.local, 'set').mockRejectedValue(new Error('full'));
    vi.spyOn(chrome.storage.local, 'remove').mockRejectedValue(new Error('full'));
    const refused = 'This could not be saved. Reload the page and try again.';
    byName('Remove Pinned one').click();
    await vi.waitFor(() => expect(toastText()).toBe(refused));
    await settle();
    expect(toastText()).toBe(refused);
    $('.rn-toast').remove();
    byName('Clear', setting('Recently viewed')).click();
    await vi.waitFor(() => expect(toastText()).toBe(refused));
    await settle();
    expect(toastText()).toBe(refused);
    expect(entries('Pinned experiences')).toHaveLength(2);
  });

  it('stays quiet when the way back cannot be saved either', async () => {
    await open('#privacy', seed());
    byName('Remove Pinned one').click();
    await vi.waitFor(() => expect(toastText()).toContain('Removed'));
    vi.spyOn(chrome.storage.local, 'set').mockRejectedValue(new Error('full'));
    undo();
    await vi.waitFor(() => expect(toastText()).toBe('This could not be saved. Reload the page and try again.'));
    expect(stored()['pins']).toHaveLength(1);
  });

  const circles = { 7: { favorites: [2, 3], labels: [{ name: 'School', ids: [2], closed: false }] } };
  const folder = { name: 'A', ids: [1], closed: false };
  const bought = { at: 9, amount: 5, tickets: 0, type: 'Asset', id: 1, name: 'Hat', place: '', universe: 0, who: '' };
  const everything = () => ({
    ...seed(),
    circles,
    visits: { '200': 5 },
    shelves: [folder],
    rows: { order: ['friends'], hidden: [] },
    tidy: { home: ['About'] },
    spent: { userId: 1, at: 5, list: [bought] },
    // As the current version writes it.
    friends: [{ userId: 1, at: 1, named: false, friends: [{ id: 2, name: 'b' }], changes: [] }],
  });

  it.each(['Favorite friends and labels', 'Recently viewed', 'Folders and order', 'Friends list', 'Last online', 'Spending'])(
    'can bring back what "Clear" forgot: %s',
    async (title) => {
      await open('#privacy', everything());
      const before = structuredClone(stored());
      const listed = about(title);
      byName('Clear', setting(title)).click();
      await vi.waitFor(() => expect(about(title)).toContain('Nothing saved.'));
      expect(textOf($('.rn-toast > span'))).toBe(`Removed: ${title}`);
      // No name is in it, so nothing of it has to be covered.
      expect($('.rn-toast').classList.contains('rn-about-person')).toBe(false);
      undo();
      await vi.waitFor(() => expect(about(title)).toBe(listed));
      expect(stored()).toEqual(before);
      // The keyboard goes back to where it was pressed.
      await vi.waitFor(() => expect(document.activeElement).toBe(byName('Clear', setting(title))));
    },
  );

  it('keeps who was seen since "Clear", when the rest comes back', async () => {
    await open('#privacy', seed());
    byName('Clear', setting('Last online')).click();
    await vi.waitFor(() => expect(toastText()).toContain('Removed'));
    const newer = { at: 9, game: null, placeId: null };
    await vault().seen.update((now) => ({ ...now, people: { '1:2': newer, '1:4': newer } }));
    undo();
    await vi.waitFor(() => expect(about('Last online')).toContain('2 entries'));
    expect(stored()['seen']).toMatchObject({ people: { '1:2': newer, '1:4': newer } });
  });

  it('keeps what was noted since "Clear" of the history, and puts the old behind it', async () => {
    const server = (serverId: string, at: number) => ({ placeId: 10, serverId, name: 'x', at });
    const item = (id: number, type: string, at: number) => ({ id, type, name: 'Hat', at });
    await open('#privacy', {
      servers: [server('a', 2), server('b', 1)],
      items: [item(9, 'Asset', 2), item(9, 'Bundle', 1)],
      visits: { '200': 5, '300': 6 },
    });
    byName('Clear', setting('Recently viewed')).click();
    await vi.waitFor(() => expect(toastText()).toContain('Removed'));
    // As a Roblox tab does: one that was there before, and new ones.
    await vault().servers.set([server('c', 9), server('b', 8)]);
    await vault().items.set([item(9, 'Bundle', 9) as never]);
    await vault().visits.set({ '300': 9 });
    undo();
    await vi.waitFor(() => expect(about('Recently viewed')).toContain('7 entries'));
    expect(stored()['servers']).toEqual([server('c', 9), server('b', 8), server('a', 2)]);
    expect(stored()['items']).toEqual([item(9, 'Bundle', 9), item(9, 'Asset', 2)]);
    expect(stored()['visits']).toEqual({ '200': 5, '300': 9 });
  });

  it('does not put anything else back over what was saved since "Clear"', async () => {
    const folder = (name: string) => ({ name, ids: [1], closed: false });
    await open('#privacy', { shelves: [folder('Old')], folders: [folder('Old')] });
    byName('Clear', setting('Folders and order')).click();
    await vi.waitFor(() => expect(toastText()).toContain('Removed'));
    await vault().shelves.set([folder('New')]);
    undo();
    await vi.waitFor(() => expect(stored()['folders']).toEqual([folder('Old')]));
    expect(stored()['shelves']).toEqual([folder('New')]);
  });

  it('brings back what "Clear" forgot from another section too, and draws nothing anew there', async () => {
    await open('#privacy', seed());
    byName('Clear', setting('Friends list')).click();
    await vi.waitFor(() => expect(toastText()).toContain('Removed'));
    await go('#home');
    const field = byName<HTMLInputElement>('A word in the name');
    undo();
    await vi.waitFor(() => expect(stored()['friends']).toHaveLength(1));
    await settle();
    expect(field.isConnected).toBe(true);
  });

  it('marks the page for streamer mode, which covers what is kept', async () => {
    const covered = () => document.documentElement.classList.contains('streamer');
    await open('#privacy', seed());
    expect(covered()).toBe(false);
    await vault().settings.set({ streamerMode: { on: true } });
    await vi.waitFor(() => expect(covered()).toBe(true));
    // Somebody who lets names be seen on Roblox sees them here too.
    await vault().settings.set({ streamerMode: { on: true, names: false } });
    await vi.waitFor(() => expect(covered()).toBe(false));
    await vault().settings.set({ streamerMode: { on: true, balance: false, alerts: false } });
    await vi.waitFor(() => expect(covered()).toBe(true));
    await go('#appearance');
    byName('Streamer mode').click();
    await vi.waitFor(() => expect(covered()).toBe(false));
  });

  it('removes two entries that are pressed one right after the other', async () => {
    await open('#privacy', seed());
    byName('Remove Pinned one').click();
    byName(`Remove ${HOSTILE}`).click();
    await vi.waitFor(() => expect(stored()['pins']).toEqual([]));
  });

  it('clears the history, the friends list and when friends were online', async () => {
    await open('#privacy', seed());
    byName('Clear', setting('Recently viewed')).click();
    await vi.waitFor(() => expect(about('Recently viewed')).toContain('Nothing saved.'));
    expect([stored()['servers'], stored()['items']]).toEqual([undefined, undefined]);
    expect(stored()['friends']).toHaveLength(1);

    byName('Clear', setting('Friends list')).click();
    await vi.waitFor(() => expect(about('Friends list')).toContain('Nothing saved.'));
    expect(stored()['friends']).toBeUndefined();

    expect(about('Last online')).toContain('1 entry');
    byName('Clear', setting('Last online')).click();
    await vi.waitFor(() => expect(about('Last online')).toContain('Nothing saved.'));
    expect(stored()['seen']).toEqual({ userId: 1, at: 5, asked: 5, people: {} });
  });

  it('clears what was ever spent', async () => {
    const bought = { at: 9, amount: 5, tickets: 0, type: 'Asset', id: 1, name: 'Hat', place: '', universe: 0, who: '' };
    await open('#privacy', { spent: { userId: 1, at: 5, list: [bought] } });
    expect(about('Spending')).toContain('1 entry');
    byName('Clear', setting('Spending')).click();
    await vi.waitFor(() => expect(about('Spending')).toContain('Nothing saved.'));
    expect(stored()['spent']).toBeUndefined();
  });

  const watched = (id: number, type: 'Asset' | 'Bundle', name: string) => ({ id, type, name, price: 5, at: 1, full: true });

  it('lists the watched prices, and stops watching only the one that was pressed', async () => {
    await open('#privacy', { watched: [watched(1, 'Asset', 'Hat'), watched(1, 'Bundle', 'Head'), watched(2, 'Asset', HOSTILE)] });
    expect(entries('Watched prices')).toEqual(['Hat', 'Head', HOSTILE]);
    expect(about('Watched prices')).toBe('3 entries');
    expect($('main').querySelector('li img')).toBeNull();
    byName('Remove Head').click();
    await vi.waitFor(() => expect(entries('Watched prices')).toEqual(['Hat', HOSTILE]));
    expect(stored()['watched']).toEqual([watched(1, 'Asset', 'Hat'), watched(2, 'Asset', HOSTILE)]);
    byName('Remove Hat').click();
    await vi.waitFor(() => expect(entries('Watched prices')).toEqual([HOSTILE]));
  });

  it('counts favorites and labels of every account together, and clears them all', async () => {
    const labels = [{ name: 'School', ids: [2], closed: false }];
    const circles = { 7: { favorites: [2, 3], labels }, 8: { favorites: [4], labels: [] } };
    await open('#privacy', { circles, pins: [experience(1, 'Pin')] });
    expect(about('Favorite friends and labels')).toBe('Who your favorites are, and the labels you gave. 4 entries');
    byName('Clear', setting('Favorite friends and labels')).click();
    await vi.waitFor(() => expect(about('Favorite friends and labels')).toContain('Nothing saved.'));
    expect(stored()['circles']).toBeUndefined();
    expect(stored()['pins']).toHaveLength(1);
  });

  it('counts folders, orders and hidden parts, and clears them all', async () => {
    const folder = { name: 'A', ids: [1], closed: false };
    await open('#privacy', {
      shelves: [folder],
      folders: [folder, { ...folder, name: 'B' }],
      rows: { order: ['friends'], hidden: [] },
      menu: { order: [], hidden: ['shop'] },
      tidy: { home: ['About', 'News'], everywhere: ['footer'] },
      pins: [experience(1, 'Pin')],
    });
    const about = () => textOf($('.line p', setting('Folders and order')));
    expect(about()).toBe('Your folders, the order of Home and the menu, and the parts of pages you hid. 8 entries');
    byName('Clear', setting('Folders and order')).click();
    await vi.waitFor(() => expect(about()).toContain('Nothing saved.'));
    expect(Object.keys(stored()).sort()).toEqual(['pins']);
  });

  it('counts an order that nobody changed as nothing', async () => {
    await open('#privacy', { rows: { order: [], hidden: [] }, menu: { order: [], hidden: [] }, tidy: { home: [] } });
    expect(textOf($('.line p', setting('Folders and order')))).toContain('Nothing saved.');
  });

  it('counts the visits to experiences with the history, and clears them with it', async () => {
    await open('#privacy', { visits: { '200': 5, '300': 6 } });
    expect(about('Recently viewed')).toBe(`${HISTORY} 2 entries`);
    byName('Clear', setting('Recently viewed')).click();
    await vi.waitFor(() => expect(about('Recently viewed')).toBe(`${HISTORY} Nothing saved.`));
    expect(stored()['visits']).toBeUndefined();
  });

  it('copes with rubbish in storage', async () => {
    await open('#privacy', {
      pins: 'x',
      hidden: [null, { universeId: -1 }],
      notes: [1],
      servers: {},
      items: 3,
      friends: { userId: 'no' },
    });
    for (const title of ['Pinned experiences', 'Hidden experiences', 'Private notes']) {
      expect(about(title)).toBe('Nothing saved.');
    }
  });

  it('starts over: settings, row order and menu go back, pins stay', async () => {
    const menu = { order: [], hidden: ['Groups'] };
    await open('#privacy', { ...seed(), settings: { theme: { on: true } }, rows: { order: ['a'], hidden: ['b'] }, menu });
    byName('Start over').click();
    await vi.waitFor(() => expect(toastText()).toBe('Settings are back to how they were'));
    expect(stored()['settings']).toEqual({});
    expect(stored()['rows']).toEqual({ order: [], hidden: [] });
    expect(stored()['menu']).toEqual({ order: [], hidden: [] });
    expect(entries('Pinned experiences')).toHaveLength(2);
  });

  it('shows what was saved while the tab was away, once it is looked at again', async () => {
    await open('#privacy');
    const see = (state: DocumentVisibilityState) => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
      document.dispatchEvent(new Event('visibilitychange'));
    };
    await chrome.storage.local.set({ pins: [experience(1, 'Meanwhile')] });
    see('hidden');
    await settle();
    expect(about('Pinned experiences')).toBe('Nothing saved.');
    see('visible');
    await vi.waitFor(() => expect(entries('Pinned experiences')).toEqual(['Meanwhile']));
    // Settings and search results are not drawn anew under somebody.
    await search('pinned');
    const found = $('main').firstElementChild;
    see('visible');
    await settle();
    expect($('main').firstElementChild).toBe(found);
    await go('#home');
    const field = byName<HTMLInputElement>('A word in the name');
    field.value = 'obby';
    see('visible');
    await settle();
    expect(field.isConnected).toBe(true);
  });

  describe('on the way back to Your data', () => {
    const back = () => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const notes = { 'note:profile:5': 'one', 'note:profile:6': 'two' };
    const link = (who: string) => $$<HTMLAnchorElement>('.entries a').find((one) => textOf(one) === who) as HTMLElement;
    const list = () => $('.entries', setting('Private notes'));

    it('leaves everything as it is when nothing was saved meanwhile', async () => {
      await open('#privacy', notes);
      const followed = link('Person 6');
      followed.focus();
      back();
      await settle();
      expect(followed.isConnected).toBe(true);
      expect(document.activeElement).toBe(followed);
    });

    it.each([
      ['a link', () => link('Person 6'), () => link('Person 6')],
      ['a cross', () => byName('Remove Person 6: two'), () => byName('Remove Person 6: two')],
      ['a link below the lists', () => byName('Source code'), () => byName('Source code')],
      ['the language', () => byName('Language'), () => byName('Language')],
    ])('keeps the place of each list and the keyboard on %s', async (_, held, again) => {
      await open('#privacy', notes);
      list().scrollTop = 90;
      const before = held();
      before.focus();
      await chrome.storage.local.set({ pins: [experience(1, 'Meanwhile')] });
      // happy-dom leaves the focus on what is taken out and put in again. A browser does not.
      before.blur();
      before.focus();
      back();
      await vi.waitFor(() => expect(entries('Pinned experiences')).toEqual(['Meanwhile']));
      await settle();
      expect(list().scrollTop).toBe(90);
      expect(document.activeElement).toBe(again());
    });

    it('goes to the top of the list when what had the keyboard is gone', async () => {
      await open('#privacy', notes);
      link('Person 6').focus();
      await chrome.storage.local.remove('note:profile:6');
      back();
      await vi.waitFor(() => expect(document.activeElement).toBe($('main h2')));
    });

    it('draws nothing anew once it has shown what was saved', async () => {
      await open('#privacy', notes);
      await chrome.storage.local.set({ pins: [experience(1, 'Meanwhile')] });
      back();
      await vi.waitFor(() => expect(entries('Pinned experiences')).toEqual(['Meanwhile']));
      const shown = $('main').firstElementChild;
      back();
      await settle();
      expect($('main').firstElementChild).toBe(shown);
    });
  });

  it('keeps the keyboard in the list when what was pressed is gone', async () => {
    await open('#privacy', seed());
    const start = byName('Start over');
    start.focus();
    start.click();
    await vi.waitFor(() => expect(document.activeElement).toBe($('main h2')));
    // Nobody who is busy elsewhere is taken away from there.
    byName('Search settings').focus();
    await go('#home');
    expect(document.activeElement).toBe(byName('Search settings'));
  });

  it('keeps the keyboard among what a search found, when that is drawn anew', async () => {
    await open();
    await search('server');
    const flip = $('main [role=switch]');
    flip.focus();
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    await vault().settings.set({ theme: { on: true } });
    await settle();
    expect(flip.isConnected).toBe(false);
    expect(document.activeElement).toBe($('main [role=switch]'));
    // Nothing is left to go to when nothing is found any more.
    $('main').replaceChildren(Object.assign(document.createElement('button'), { id: 'held' }));
    $('#held').focus();
    byName<HTMLInputElement>('Search settings').value = 'zzzz';
    byName('Search settings').dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 140));
    expect($$('main [role=switch]')).toHaveLength(0);
  });

  it('does not take a double click for a second thought', async () => {
    await open('#privacy', seed());
    const erase = byName('Delete everything');
    erase.dispatchEvent(new MouseEvent('click', { detail: 1 }));
    erase.dispatchEvent(new MouseEvent('click', { detail: 2 }));
    await settle();
    expect(textOf(erase)).toBe('Press again to delete');
    expect(stored()['pins']).toHaveLength(2);
  });

  it('deletes also what another tab was saving, when a language was chosen', async () => {
    await open('#privacy', { ...seed(), language: 'de' });
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    const clear = chrome.storage.local.clear.bind(chrome.storage.local);
    let early = 0;
    vi.spyOn(chrome.storage.local, 'clear').mockImplementation(async () => {
      await clear();
      // A Roblox tab saves a visit just after the first time.
      if (early++ === 0) await chrome.storage.local.set({ visits: { '1': 2 } });
      else expect(reload).not.toHaveBeenCalled();
    });
    const erase = byName('Delete everything');
    erase.click();
    erase.click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(early).toBe(2);
    expect(stored()).toEqual({});
    // The page that starts over says it.
    expect(sessionStorage.getItem('say')).toBe('eraseDone');
    sessionStorage.removeItem('say');
  });

  it('does not say that everything is deleted when it is not', async () => {
    await open('#privacy', seed());
    vi.spyOn(chrome.storage.local, 'clear').mockRejectedValue(new Error('busy'));
    vi.spyOn(chrome.storage.local, 'remove').mockRejectedValue(new Error('busy'));
    const erase = byName('Delete everything');
    erase.click();
    erase.click();
    await vi.waitFor(() => expect(toastText()).toBe('Something went wrong. Try again in a moment.'));
    await settle();
    expect(document.body.inert).toBe(false);
    expect(sessionStorage.getItem('say')).toBeNull();
  });

  it('deletes everything only on the second press', async () => {
    await open('#privacy', { ...seed(), settings: { theme: { on: true } } });
    const erase = byName('Delete everything');
    erase.click();
    await settle();
    expect(textOf(erase)).toBe('Press again to delete');
    expect(erase.classList.contains('danger')).toBe(true);
    expect(stored()['pins']).toHaveLength(2);
    erase.click();
    expect(document.body.inert).toBe(true);
    await vi.waitFor(() => expect(toastText()).toBe('Everything is deleted'));
    expect(document.body.inert).toBe(false);
    expect(stored()).toEqual({});
    expect(about('Pinned experiences')).toBe('Nothing saved.');
    expect(textOf(byName('Delete everything'))).toBe('Delete everything');
    await go('#appearance');
    expect(byName('Colors').getAttribute('aria-checked')).toBe('false');
  });
});

describe('backup', () => {
  /** Presses "Load a file" and picks this content, or nothing. */
  async function load(content: string | null): Promise<void> {
    let picker: HTMLInputElement | undefined;
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      picker = this;
    });
    const open = byName('Load a file');
    open.click();
    expect(picker).toBeUndefined();
    expect(textOf(open)).toBe('Press again to replace');
    open.click();
    if (!picker) throw new Error('No file was asked for');
    expect(picker.type).toBe('file');
    expect(picker.accept).toBe('.json');
    const files = content === null ? [] : [new File([content], 'backup.json')];
    Object.defineProperty(picker, 'files', { value: files });
    picker.dispatchEvent(new Event('change'));
    await settle();
  }

  const good = (data: Record<string, unknown>) => JSON.stringify({ app: 'RoNoscez', version: 1, data });

  it('saves one file with everything, named after the day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2031-05-04T12:00:00Z'));
    await open('#privacy', { 'note:profile:5': 'hi' });
    const blobs: Blob[] = [];
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:made';
    });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const saved: [string, string | null][] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push([this.download, this.getAttribute('href')]);
    });
    byName('Save a file').click();
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:made'));
    expect(create).toHaveBeenCalledOnce();
    expect(saved).toEqual([['ronoscez-2031-05-04.json', 'blob:made']]);
    expect(blobs[0]?.type).toBe('application/json');
    expect(await blobs[0]?.text()).toBe(await exportVault(vault()));
    expect(JSON.parse((await blobs[0]?.text()) ?? '').data.notes).toEqual({ 'profile:5': 'hi' });
  });

  it('says that it is done when the page had to start over for another language', async () => {
    await open('#privacy');
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    // A page that starts over never gets to forgetting it. This one goes on, and a slow computer takes longer than that.
    const real = globalThis.setTimeout;
    const forgets = vi.spyOn(globalThis, 'setTimeout');
    forgets.mockImplementation(((work: () => void, ms = 0) => (ms === 1000 ? 0 : real(work, ms))) as typeof setTimeout);
    await load(good({ language: 'de' }));
    forgets.mockRestore();
    expect(reload).toHaveBeenCalled();
    expect(sessionStorage.getItem('say')).toBe('backupLoaded');
    document.body.replaceChildren();
    await open('#privacy');
    expect(toastText()).toMatch(/Backup|Sicherung/);
    expect(sessionStorage.getItem('say')).toBeNull();
  });

  it('says that something went wrong when a good file cannot be saved', async () => {
    await open('#privacy');
    vi.spyOn(chrome.storage.local, 'set').mockRejectedValue(new Error('full'));
    await load(good({ pins: [{ universeId: 1, placeId: 2, name: 'x' }] }));
    expect(toastText()).toBe('Something went wrong. Try again in a moment.');
  });

  it('forgets what was to be said a moment later when the page stays', async () => {
    await open('#privacy');
    const wait = vi.spyOn(globalThis, 'setTimeout');
    await load(good({ pins: [] }));
    const forget = wait.mock.calls.find(([, ms]) => ms === 1000)?.[0] as () => void;
    forget();
    expect(sessionStorage.getItem('say')).toBeNull();
  });

  it('loads a backup, shows it and says so', async () => {
    await open('#privacy');
    await load(good({ pins: [{ universeId: 1, placeId: 2, name: HOSTILE }], settings: { theme: { on: true } } }));
    expect(toastText()).toBe('Backup loaded');
    expect($$('li > span', setting('Pinned experiences')).map(textOf)).toEqual([HOSTILE]);
    await go('#appearance');
    expect(byName('Colors').getAttribute('aria-checked')).toBe('true');
  });

  it.each([
    ['not JSON', 'hello <world>'],
    ['empty', ''],
    ['another app', JSON.stringify({ app: 'Other', version: 1, data: {} })],
    ['a newer version', JSON.stringify({ app: 'RoNoscez', version: 2, data: { pins: [] } })],
    ['one bad part', good({ pins: [], notes: 'no' })],
    ['a list', '[]'],
  ])('changes nothing for %s', async (_, content) => {
    const pins = [{ universeId: 1, placeId: 2, name: 'kept' }];
    await open('#privacy', { pins });
    await load(content);
    expect(toastText()).toBe('This file is not a RoNoscez backup. Nothing was changed.');
    expect(stored()).toEqual({ pins });
  });

  it('does nothing when no file is chosen', async () => {
    await open('#privacy', { pins: [] });
    await load(null);
    expect(document.querySelector('.rn-toast')).toBeNull();
    expect(stored()).toEqual({ pins: [] });
  });
});

describe('careful buttons', () => {
  it('goes back to its first text when it is left', async () => {
    await open('#privacy');
    const erase = byName('Delete everything');
    erase.focus();
    erase.click();
    expect(textOf(erase)).toBe('Press again to delete');
    erase.blur();
    expect(textOf(erase)).toBe('Delete everything');
    expect(erase.classList.contains('danger')).toBe(false);
  });

  it('does not take a key that is held down for a second press', async () => {
    await open('#privacy');
    const erase = byName('Delete everything');
    const key = (repeat: boolean) => new KeyboardEvent('keydown', { key: 'Enter', repeat, cancelable: true });
    expect(erase.dispatchEvent(key(false))).toBe(true);
    expect(erase.dispatchEvent(key(true))).toBe(false);
  });

  it('offers to load a file in a tab instead of the toolbar window', async () => {
    await open('#privacy', {}, '?popup');
    const link = byName<HTMLAnchorElement>('Load a file');
    expect([link.tagName, link.getAttribute('href'), link.target]).toEqual(['A', '/options.html#privacy', '_blank']);
  });

  it('carries on at the next entry after one was removed from the keyboard', async () => {
    const pin = (universeId: number) => ({ universeId, placeId: universeId, name: `Pin ${universeId}` });
    await open('#privacy', { pins: [pin(1), pin(2)] });
    byName('Remove Pin 1').click();
    await vi.waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove Pin 2'));
    byName('Remove Pin 2').click();
    await vi.waitFor(() => expect(textOf(document.activeElement)).toBe('Your data'));
  });

  it('goes to the entry before when the last one was removed', async () => {
    const pin = (universeId: number) => ({ universeId, placeId: universeId, name: `Pin ${universeId}` });
    await open('#privacy', { pins: [pin(1), pin(2)] });
    byName('Remove Pin 2').click();
    await vi.waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove Pin 1'));
  });

  it('says so when something could not be saved', async () => {
    await open('#privacy', { pins: [{ universeId: 1, placeId: 1, name: 'Pin' }] });
    vi.spyOn(chrome.storage.local, 'set').mockImplementationOnce(() => Promise.reject(new Error('full')));
    byName('Remove Pin').click();
    await vi.waitFor(() => expect(toastText()).toBe('This could not be saved. Reload the page and try again.'));
    expect(stored()['pins']).toHaveLength(1);
  });
});

describe('the menu at the top', () => {
  /** What the browser would measure: the height of the header, and how far down each link of the menu is. */
  function measure(height: number, rows: () => number) {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.matches('nav a:last-child') ? rows() * 40 : 0;
    });
  }
  const crowded = () => document.body.classList.contains('crowded');

  it('gets a line of its own only as long as its words need more than one', async () => {
    let rows = 1;
    measure(117, () => rows);
    await open();
    expect(crowded()).toBe(true);
    expect(document.body.style.getPropertyValue('--top')).toBe('117px');
    rows = 0;
    dispatchEvent(new Event('resize'));
    expect(crowded()).toBe(false);
  });

  it('is measured again when its letters are there', async () => {
    let rows = 0;
    let loaded = () => {};
    const ready = new Promise<void>((resolve) => {
      loaded = resolve;
    });
    Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } });
    measure(76, () => rows);
    await open();
    expect(crowded()).toBe(false);
    rows = 1;
    loaded();
    await vi.waitFor(() => expect(crowded()).toBe(true));
    Reflect.deleteProperty(document, 'fonts');
  });
});

describe('drawing', () => {
  // "Your data" waits for storage. Whatever is chosen meanwhile is overwritten when it arrives.
  it('does not let a slow view replace the one chosen after it', async () => {
    await open();
    const storage = chrome.storage.local as unknown as FakeStorage;
    const read = storage.get.bind(storage);
    let release = () => {};
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(storage, 'get').mockImplementation(async (key) => {
      await slow;
      return read(key);
    });
    await go('#privacy');
    await go('#servers');
    expect(heading()).toBe('Servers');
    release();
    await settle();
    expect(heading()).toBe('Servers');
  });

  it('has an entry in the navigation for every section of the catalogue', () => {
    const used = new Set(Object.values(CATALOG).map((spec) => spec.section));
    expect([...SECTIONS].filter((section) => !used.has(section))).toEqual([]);
    expect([...used].filter((section) => !SECTIONS.includes(section))).toEqual([]);
  });
});

describe('right after installing', () => {
  const dialog = () => document.querySelector<HTMLDialogElement>('dialog');

  it('says what is read and kept, once', async () => {
    await open('', {}, '?welcome');
    expect(textOf($('dialog h2'))).toBe('Before you start');
    expect($('dialog').textContent).toContain('All of it stays in this browser');
    expect($<HTMLAnchorElement>('dialog a').href).toBe('https://github.com/VoxDroid/RoNoscez/blob/main/PRIVACY.md');
    byName('Fine, keep these').click();
    expect(dialog()).toBeNull();
    expect(stored()).toEqual({});
  });

  it('notes nothing for somebody who does not want that', async () => {
    await open('#profiles', {}, '?welcome');
    byName('Do not keep these').click();
    expect(dialog()).toBeNull();
    await vi.waitFor(() => expect(toastText()).toBe('RoNoscez does not note these.'));
    expect(stored()['settings']).toEqual({
      recentItems: { on: false },
      freshUpdates: { on: false },
      lastOnline: { on: false },
      serverBrowser: { remember: false },
      quickJoin: { remember: false },
    });
    expect(byName('Last online').getAttribute('aria-checked')).toBe('false');
  });

  it.each(['Fine, keep these', 'Do not keep these'])(
    'is not asked again when the page starts over, after "%s"',
    async (answer) => {
      await open('#profiles', {}, '?welcome');
      byName(answer).click();
      await vi.waitFor(() => expect([location.search, location.hash]).toEqual(['', '#profiles']));
    },
  );

  it('is not there at any other time', async () => {
    await open();
    expect(dialog()).toBeNull();
  });
});

describe('the language', () => {
  const ARABIC = { language: 'ar', settings: 'الإعدادات', languageOf: 'اللغة' };
  const list = () => $<HTMLSelectElement>('.colophon select');
  afterEach(() => {
    speak(null);
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('data-rn-dir');
  });

  it('is the one of Roblox, and every other one can be chosen by its own name', async () => {
    await open();
    expect(byName('Language')).toBe(list());
    expect([...list().options].map((option) => option.textContent)).toEqual(['Same as Roblox', ...Object.values(LANGUAGE_NAMES)]);
    expect(list().value).toBe('');
  });

  it('tells capitals apart as the language does while it searches', async () => {
    textFiles({ tr: { language: 'tr', f_experienceBadges: 'IŞIK' } });
    await open('', { language: 'tr' });
    const box = $<HTMLInputElement>('input[type=search]');
    box.value = 'ışık';
    box.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(titles()).toEqual(['IŞIK']));
  });

  it('is the one that Roblox was last seen in, from the side where it starts', async () => {
    textFiles({ ar: ARABIC });
    await open('', { spoken: 'ar' });
    expect(document.title).toBe('RoNoscez · الإعدادات');
    const { lang, dir, dataset } = document.documentElement;
    expect([lang, dir, dataset['rnDir']]).toEqual(['ar', 'rtl', 'rtl']);
    expect(list().value).toBe('');
  });

  it('changes everything on the page when another one is chosen', async () => {
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    await open();
    expect(document.activeElement).not.toBe(list());
    // As with the keys "f" and "r": only the last one counts.
    choose('Language', 'fil');
    choose('Language', 'ar');
    expect(stored()['language']).toBeUndefined();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(stored()['language']).toBe('ar');
    // That loads the page again, and the keyboard is where it was.
    await open();
    expect(document.activeElement).toBe(list());
    document.body.replaceChildren();
    await open();
    expect(document.activeElement).not.toBe(list());
  });

  it.each([
    ['another one comes from a backup or another tab', async () => vault().language.set('fr')],
    ['it goes with everything else', async () => chrome.storage.local.clear()],
  ])('speaks what was chosen elsewhere, when %s', async (_, change) => {
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    await open('', { language: 'de' });
    expect(list().value).toBe('de');
    await change();
    expect(reload).toHaveBeenCalledOnce();
  });
});
