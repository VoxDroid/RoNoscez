import { afterEach, describe, expect, it, vi } from 'vitest';
import { FEATURE_IDS, type FeatureId } from '../../../src/catalog.ts';
import type { Context } from '../../../src/core/runtime.ts';
import type { FakeChrome } from '../../support/chrome.ts';
import { $, $$, page } from '../../support/feature.ts';
import { FakeRoblox, status } from '../../support/roblox.ts';
import { textFiles } from '../../support/texts.ts';

type Fake = (context: Context<FeatureId>) => void | Promise<void>;

/** Loads the content script with made-up features, or with the real ones. */
async function load(fakes?: Partial<Record<FeatureId, Fake>>, settings: Record<string, unknown> = {}): Promise<void> {
  await chrome.storage.local.set({ settings });
  vi.resetModules();
  if (fakes) {
    const features = Object.fromEntries(FEATURE_IDS.map((id) => [id, fakes[id] ?? (() => undefined)]));
    vi.doMock('../../../src/features/index.ts', () => ({ features }));
  } else vi.doUnmock('../../../src/features/index.ts');
  await import('../../../src/content.ts');
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

afterEach(() => {
  // The script runs for as long as the tab lives, or until its extension is gone.
  document.body.replaceChildren();
  vi.stubGlobal('chrome', { ...chrome, runtime: {} });
  document.dispatchEvent(new Event('visibilitychange'));
  vi.doUnmock('../../../src/features/index.ts');
  // Left there on purpose when the script leaves, so the next test would still see it.
  document.documentElement.removeAttribute('data-rn-streamer');
});

describe('the content script', () => {
  it('runs the features that the saved settings ask for', async () => {
    page('<ul id="settings-popover-menu"></ul>');
    await load(undefined, { declutter: { on: true, counts: true } });
    await vi.waitFor(() => expect($('#settings-popover-menu .rn-menu-entry')).not.toBeNull());
    expect(document.documentElement.getAttribute('data-rn-declutter')).toBe('download robux counts');
    expect(document.documentElement.hasAttribute('data-rn-streamer')).toBe(false);
  });

  it.each([
    ['says so', 2, 1],
    ['says nothing', 1, 0],
  ])('%s when %i RoNoscez are in the browser', async (_, copies, toasts) => {
    const wait = vi.spyOn(globalThis, 'setTimeout');
    await load({});
    const look = await vi.waitFor(() => {
      const [call] = wait.mock.calls.filter(([, ms]) => ms === 8000);
      if (!call) throw new Error('It does not look');
      return call[0] as () => void;
    });
    page('<section class="rn rn-panel"><header><h2 id="rn-badges-title">Badges</h2></header></section>'.repeat(copies));
    look();
    expect($$('.rn-toast')).toHaveLength(toasts);
    if (toasts) expect($('.rn-toast').textContent).toContain('RoNoscez is installed twice.');
  });

  it('tells the toolbar window what kind of page this is, and nothing else', async () => {
    history.replaceState(null, '', '/catalog/12/Hat');
    await load({});
    const { onMessage } = chrome.runtime as unknown as FakeChrome['runtime'];
    const answer = vi.fn();
    onMessage.ask('something else', answer);
    expect(answer).not.toHaveBeenCalled();
    onMessage.ask('ronoscez:page', answer);
    expect(answer).toHaveBeenCalledExactlyOnceWith('item');
  });

  it('gives each feature the page that the address names', async () => {
    history.replaceState(null, '', '/games/123/Name');
    const seen = vi.fn();
    await load({ experienceFacts: (context) => seen(context.page) });
    await vi.waitFor(() => expect(seen).toHaveBeenCalledExactlyOnceWith({ kind: 'experience', id: 123 }));
  });

  it('keeps the pages from fading into each other unless that is on', async () => {
    await load({});
    const skipTransition = vi.fn();
    await vi.waitFor(() => {
      dispatchEvent(Object.assign(new Event('pageswap'), { viewTransition: { skipTransition } }));
      expect(skipTransition).toHaveBeenCalled();
    });
  });

  it('ends the fade on a new page once the header is there', async () => {
    await load({});
    page('<div id="header"><ul class="navbar-right"><li>x</li></ul></div>');
    Object.defineProperty($('li'), 'offsetHeight', { value: 40 });
    const skipTransition = vi.fn();
    const finished = new Promise(() => undefined);
    dispatchEvent(Object.assign(new Event('pagereveal'), { viewTransition: { skipTransition, finished } }));
    await vi.waitFor(() => expect(skipTransition).toHaveBeenCalled());
  });

  it.each([
    ['comes back to the page', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['goes on to another page', () => window.dispatchEvent(new PopStateEvent('popstate'))],
    ['wants to save something', (save: () => void) => save()],
  ])('leaves when the extension was updated and somebody %s, and says so once', async (_, act) => {
    const whole = chrome;
    const orphan = () => vi.stubGlobal('chrome', { ...whole, runtime: {} });
    // The scripts of the tests before this one are still around, and leave first.
    orphan();
    document.dispatchEvent(new Event('visibilitychange'));
    document.body.replaceChildren();
    vi.stubGlobal('chrome', whole);
    vi.stubGlobal('navigation', undefined);
    history.replaceState(null, '', '/games/1');
    const stop = vi.fn();
    let save = () => undefined as unknown;
    await load({
      experienceFacts: ({ signal, vault }) => {
        signal.addEventListener('abort', stop);
        save = () => vault.pins.set([]).catch(() => undefined);
      },
    });
    await vi.waitFor(() => expect(save()).toBeDefined());
    // Words that somebody is writing are nowhere else, so everything stays until they are done.
    page('<div class="rn"><textarea></textarea></div>');
    $('textarea').focus();
    orphan();
    vi.spyOn(chrome.storage.local, 'set').mockImplementation(() => Promise.reject(new Error('Extension context invalidated.')));
    act(save);
    await vi.waitFor(() => expect($$('.rn-toast')).toHaveLength(1));
    expect(stop).not.toHaveBeenCalled();
    $('textarea').blur();
    act(save);
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
    expect($('.rn-toast').textContent).toBe('RoNoscez was updated or turned off. Load this page again to go on with it.');
    $('.rn-toast').remove();
    document.dispatchEvent(new Event('visibilitychange'));
    await save();
    expect(document.querySelector('.rn-toast')).toBeNull();
    vi.restoreAllMocks();
  });

  it('stays, and says so every time, while there are words that could not be saved', async () => {
    history.replaceState(null, '', '/games/1');
    const stop = vi.fn();
    await load({ experienceFacts: ({ signal }) => signal.addEventListener('abort', stop) });
    await settle();
    page('<div class="rn rn-unsaved"></div>');
    vi.stubGlobal('chrome', { ...chrome, runtime: {} });
    for (let time = 0; time < 2; time++) {
      document.dispatchEvent(new Event('visibilitychange'));
      expect($$('.rn-toast').at(-1)?.textContent).toBe(
        'RoNoscez was updated and cannot save your note any more. Copy it, then load this page again.',
      );
      for (const note of $$('.rn-toast')) note.remove();
    }
    expect(stop).not.toHaveBeenCalled();
    $('.rn-unsaved').classList.remove('rn-unsaved');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(stop).toHaveBeenCalledOnce();
  });

  it.each([
    [true, 'balance names alerts'],
    [false, null],
  ])('keeps what streamer mode covers when it leaves after an update (on: %s)', async (on, covered) => {
    await load(undefined, { declutter: { on: true }, streamerMode: { on } });
    const marks = () => ['data-rn-declutter', 'data-rn-streamer'].map((name) => document.documentElement.getAttribute(name));
    await vi.waitFor(() => expect(marks()).toEqual(['download robux', covered]));
    vi.stubGlobal('chrome', { ...chrome, runtime: {} });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(marks()).toEqual([null, covered]);
  });

  it('says so when something could not be saved', async () => {
    history.replaceState(null, '', '/games/1');
    await load({
      experienceFacts: async ({ vault }) => {
        vi.spyOn(chrome.storage.local, 'set').mockImplementationOnce(() => Promise.reject(new Error('full')));
        await vault.pins.set([]);
      },
    });
    await vi.waitFor(() =>
      expect(document.querySelector('.rn-toast')?.textContent).toBe('This could not be saved. Reload the page and try again.'),
    );
  });

  it.each([true, false])('knows a private window (%s)', async (inIncognitoContext) => {
    history.replaceState(null, '', '/games/1');
    Object.assign(chrome, { extension: { inIncognitoContext } });
    const saved = vi.fn();
    await load({
      experienceFacts: async ({ vault }) => {
        await vault.items.update(() => [{ id: 1, type: 'Asset', name: 'Hat', at: 1 }]);
        saved((await vault.items.get()).length);
      },
    });
    await vi.waitFor(() => expect(saved).toHaveBeenCalledExactlyOnceWith(inIncognitoContext ? 0 : 1));
  });

  it('follows Roblox to the next page through the Navigation API', async () => {
    const navigation = new EventTarget();
    vi.stubGlobal('navigation', navigation);
    history.replaceState(null, '', '/games/1');
    const start = vi.fn<(id: number) => void>();
    const stop = vi.fn<(id: number) => void>();
    await load({
      experienceFacts: ({ page: where, signal }) => {
        const { id } = where as { id: number };
        start(id);
        signal.addEventListener('abort', () => stop(id));
      },
    });
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());

    navigation.dispatchEvent(new Event('currententrychange'));
    expect(start).toHaveBeenCalledOnce();

    history.pushState(null, '', '/games/2');
    navigation.dispatchEvent(new Event('currententrychange'));
    expect(stop.mock.calls).toEqual([[1]]);
    expect(start.mock.calls).toEqual([[1], [2]]);
  });

  it('follows the back button where there is no Navigation API', async () => {
    vi.stubGlobal('navigation', undefined);
    const seen = vi.fn();
    await load({ profileFacts: (context) => seen(context.page) });
    await settle();
    expect(seen).not.toHaveBeenCalled();
    history.pushState(null, '', '/users/9/profile');
    dispatchEvent(new PopStateEvent('popstate'));
    expect(seen).toHaveBeenCalledExactlyOnceWith({ kind: 'profile', id: 9 });
  });

  it('reports a feature that throws and keeps the others running', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const broken = new Error('broken');
    const late = new Error('late');
    const fine = vi.fn();
    await load({
      cardPeek: () => {
        throw broken;
      },
      palette: async () => {
        throw late;
      },
      settingsLink: fine,
    });
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(2));
    expect(warn).toHaveBeenCalledWith('[RoNoscez] cardPeek stopped:', broken);
    expect(warn).toHaveBeenCalledWith('[RoNoscez] palette stopped:', late);
    expect(fine).toHaveBeenCalledOnce();
  });

  it('asks Roblox with the cookie and the token of the page', async () => {
    document.head.insertAdjacentHTML('beforeend', '<meta name="csrf-token" data-token="abc123">');
    const roblox = new FakeRoblox({ 'apis /profile-insights-api/v1/multiProfileInsights': { userInsights: [] } });
    const spy = vi.fn(roblox.fetch);
    vi.stubGlobal('fetch', spy);
    const done = vi.fn();
    await load({ settingsLink: async ({ api }) => done(await api.users.insight(5)) });
    await vi.waitFor(() => expect(done).toHaveBeenCalledExactlyOnceWith(null));
    expect(spy.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(roblox.calls[0]?.headers['x-csrf-token']).toBe('abc123');
  });

  it('sends no token when the page has none', async () => {
    const roblox = new FakeRoblox({ 'apis /profile-insights-api/v1/multiProfileInsights': { userInsights: [] } });
    vi.stubGlobal('fetch', roblox.fetch);
    const done = vi.fn();
    await load({ settingsLink: async ({ api }) => done(await api.users.insight(5)) });
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(roblox.calls[0]?.headers).not.toHaveProperty('x-csrf-token');
  });

  it('waits a moment before it asks a troubled server again', async () => {
    let answers = 0;
    const roblox = new FakeRoblox({
      'users /v1/users/*': () =>
        answers++ === 0 ? status(500) : { id: 5, name: 'a', displayName: 'A', created: '2020-01-01T00:00:00Z' },
    });
    vi.stubGlobal('fetch', roblox.fetch);
    vi.useFakeTimers();
    const done = vi.fn();
    await load({ settingsLink: async ({ api }) => done((await api.users.get(5)).name) });
    await vi.advanceTimersByTimeAsync(999);
    expect(roblox.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(roblox.calls).toHaveLength(2);
    expect(done).toHaveBeenCalledExactlyOnceWith('a');
  });

  describe('in another language', () => {
    const GERMAN = { language: 'de', close: 'Schließen' };
    const ARABIC = { language: 'ar', close: 'إغلاق' };
    const html = document.documentElement;
    const LOCALE = 'locale /v1/locales/user-locale';
    const kept = (language: string, all: object) => ({ texts: { language, version: '0.1.0', all } });
    /** Loads the script with a feature that notes the word for "Close" each time it starts. */
    async function words(language: string, values: Record<string, unknown> = {}) {
      html.lang = language;
      history.replaceState(null, '', '/games/1');
      await chrome.storage.local.set(values);
      const said: string[] = [];
      const gone = vi.fn();
      await load({
        experienceFacts: async ({ signal }) => {
          const { t } = await import('../../../src/core/i18n.ts');
          said.push(t('close'));
          signal.addEventListener('abort', gone);
        },
      });
      return { said, gone };
    }
    afterEach(() => {
      html.lang = '';
      document.head.querySelector('meta[name="user-data"]')?.remove();
    });

    it('speaks the one of the page', async () => {
      const { said } = await words('de', kept('de', GERMAN));
      await vi.waitFor(() => expect(said).toEqual(['Schließen']));
      expect(html.hasAttribute('data-rn-dir')).toBe(false);
    });

    it('says nothing about it when the language could not be remembered', async () => {
      vi.spyOn(chrome.storage.local, 'set').mockImplementation(async (values) => {
        if ('spoken' in (values as object)) throw new Error('full');
      });
      const { said } = await words('en');
      await vi.waitFor(() => expect(said).toEqual(['Close']));
      expect(document.querySelector('.rn-toast')).toBeNull();
    });

    it.each([
      ['Arabic on an Arabic page', 'ar', '', 'rtl'],
      ['English on an Arabic page', 'ar', 'en', 'ltr'],
      ['Arabic on an English page', 'en', 'ar', 'rtl'],
    ])('turns its parts around: %s', async (_, language, chosen, way) => {
      const { said } = await words(language, { language: chosen, ...kept('ar', ARABIC) });
      await vi.waitFor(() => expect(said).toHaveLength(1));
      expect(html.getAttribute('data-rn-dir')).toBe(way);
    });

    it('starts over when somebody chooses another one, and only then', async () => {
      const { said, gone } = await words('en', kept('de', GERMAN));
      await vi.waitFor(() => expect(said).toEqual(['Close']));
      await chrome.storage.local.set({ language: 'en' });
      await settle();
      expect(said).toEqual(['Close']);
      await chrome.storage.local.set({ language: 'de' });
      await vi.waitFor(() => expect(said).toEqual(['Close', 'Schließen']));
      expect(gone).toHaveBeenCalledOnce();
      await chrome.storage.local.set({ language: '' });
      await vi.waitFor(() => expect(said).toEqual(['Close', 'Schließen', 'Close']));
      expect(gone).toHaveBeenCalledTimes(2);
    });

    it('keeps what streamer mode covers while the texts of the other language are on their way', async () => {
      await chrome.storage.local.set(kept('de', GERMAN));
      await load(undefined, { streamerMode: { on: true, balance: false } });
      await vi.waitFor(() => expect(html.getAttribute('data-rn-streamer')).toBe('names alerts'));
      // The new start reads the settings last, and here it never gets them.
      const read = chrome.storage.local.get.bind(chrome.storage.local);
      const waiting = vi.fn();
      vi.spyOn(chrome.storage.local, 'get').mockImplementation(((key: string) => {
        if (key !== 'settings') return read(key);
        waiting();
        return new Promise(() => undefined);
      }) as never);
      await chrome.storage.local.set({ language: 'de' });
      await vi.waitFor(() => expect(waiting).toHaveBeenCalled());
      expect(html.getAttribute('data-rn-streamer')).toBe('names alerts');
      vi.restoreAllMocks();
    });

    it('covers nothing when streamer mode was turned off while the texts were on their way', async () => {
      await chrome.storage.local.set(kept('de', GERMAN));
      await load(undefined, { streamerMode: { on: true } });
      await vi.waitFor(() => expect(html.hasAttribute('data-rn-streamer')).toBe(true));
      // The new start reads the settings last, and gets them when this test says so.
      const read = chrome.storage.local.get.bind(chrome.storage.local);
      let arrive: () => void = () => undefined;
      const waiting = vi.fn();
      vi.spyOn(chrome.storage.local, 'get').mockImplementation(((key: string) => {
        if (key !== 'settings') return read(key);
        waiting();
        return new Promise((resolve) => (arrive = () => resolve(read(key))));
      }) as never);
      await chrome.storage.local.set({ language: 'de' });
      await vi.waitFor(() => expect(waiting).toHaveBeenCalled());
      await chrome.storage.local.set({ settings: {} });
      vi.restoreAllMocks();
      arrive();
      await vi.waitFor(() => expect(html.getAttribute('data-rn-streamer')).toBeNull());
    });

    it('does not miss a second choice while the texts of the first one are on their way', async () => {
      let arrive = (_: unknown) => {};
      vi.spyOn(chrome.runtime, 'sendMessage').mockImplementation(((message: { texts: string }) =>
        message.texts === 'de' ? Promise.resolve(GERMAN) : new Promise((resolve) => (arrive = resolve))) as never);
      const { said } = await words('en');
      await vi.waitFor(() => expect(said).toEqual(['Close']));
      await chrome.storage.local.set({ language: 'fil' });
      await vi.waitFor(() => expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ texts: 'fil' }));
      await chrome.storage.local.set({ language: 'de' });
      arrive({ language: 'fil', close: 'Isara' });
      await vi.waitFor(() => expect(said.at(-1)).toBe('Schließen'));
    });

    it('waits with that while there are words that could not be saved', async () => {
      const { said } = await words('en', kept('de', GERMAN));
      await vi.waitFor(() => expect(said).toEqual(['Close']));
      page('<div class="rn rn-unsaved"></div>');
      await chrome.storage.local.set({ language: 'de' });
      await settle();
      expect(said).toEqual(['Close']);
      document.body.replaceChildren();
    });

    it('asks Roblox for the one of the account where the page is English', async () => {
      const roblox = new FakeRoblox({ [LOCALE]: { supportedLocale: { locale: 'ru_ru' } } });
      vi.stubGlobal('fetch', roblox.fetch);
      document.head.insertAdjacentHTML('beforeend', '<meta name="user-data" data-userid="7">');
      const { said } = await words('en', kept('ru', { language: 'ru', close: 'Закрыть' }));
      await vi.waitFor(() => expect(said).toEqual(['Close', 'Закрыть']));
      await settle();
      expect(roblox.calls).toHaveLength(1);
    });

    it('goes on in English when Roblox does not say', async () => {
      const roblox = new FakeRoblox({ [LOCALE]: status(403) });
      vi.stubGlobal('fetch', roblox.fetch);
      document.head.insertAdjacentHTML('beforeend', '<meta name="user-data" data-userid="7">');
      const { said } = await words('en');
      await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
      await settle();
      expect(said).toEqual(['Close']);
    });

    it('gets the texts from the background script the first time', async () => {
      textFiles({ de: GERMAN });
      vi.spyOn(chrome.runtime, 'sendMessage').mockResolvedValue(GERMAN as never);
      const { said } = await words('de');
      await vi.waitFor(() => expect(said).toEqual(['Schließen']));
      expect(chrome.runtime.sendMessage).toHaveBeenCalledExactlyOnceWith({ texts: 'de' });
    });
  });
});
