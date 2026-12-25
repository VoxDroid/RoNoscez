import { beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf, placeName } from '../../../../src/features/appearance/tidy.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';

const MENU = '<ul id="settings-popover-menu"><li><a class="rbx-menu-item">Settings</a></li></ul>';
const section = (title: string, more = '') => `<div class="section" data-of="${title}"><h2>${title}</h2><p>x</p>${more}</div>`;
const content = (html: string) => page(`${MENU}<div id="content">${html}</div><footer id="footer-container"></footer>`);
const part = (title: string) => $(`[data-of="${title}"]`);
const tidied = () => $$('.rn-tidied').map((element) => element.dataset['of']);
const ALWAYS = ['Links at the bottom of the page', 'Recommendations'];
const saved = async () => (await chrome.storage.local.get('tidy'))['tidy'];
const frame = () => new Promise((resolve) => setTimeout(resolve, 40));
const names = (html: string) => {
  document.body.innerHTML = `<div id="content">${html}</div>`;
  return [...partsOf($('#content')).keys()];
};

beforeEach(() => {
  // Nothing has a size in the made-up browser, so say what can be seen.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (this.hasAttribute('data-unseen') ? [] : [{}]) as unknown as DOMRectList;
  });
});

describe('the name that the parts of a page are saved under', () => {
  it.each([
    ['https://www.roblox.com/de/upgrades/robux', 'other:upgrades'],
    ['https://www.roblox.com/games/1/x', 'experience'],
    ['https://www.roblox.com/games/2/y', 'experience'],
    ['https://www.roblox.com/home', 'home'],
    ['https://www.roblox.com/my/messages#!/inbox', 'other:messages'],
    ['https://www.roblox.com/', 'other:'],
  ])('of %s is %s', (address, name) => {
    expect(placeName(address)).toBe(name);
  });
});

describe('the parts of a page', () => {
  it('are as much around a title as has no other title in it', () => {
    content(
      `<div class="column"><div id="a"><div><h2>About</h2></div><p>text</p></div><div id="b"><h3>Passes (1,234+)</h3></div></div>`,
    );
    const parts = partsOf($('#content'));
    expect([...parts]).toEqual([
      ['About', $('#a')],
      ['Passes', $('#b')],
    ]);
  });

  it('never take the title of the page along', () => {
    content('<div class="column"><h1>Page</h1><div id="a"><h2>About</h2></div></div>');
    expect(partsOf($('#content')).get('About')).toBe($('#a'));
  });

  it.each([
    ['a title with nothing around it', '<h2>Line</h2>'],
    ['a title without words', '<div><h2> </h2></div>'],
    ['a title in a card of a list', '<ul><li><div><h2>Card</h2></div></li></ul>'],
    ['a title in a link', '<div><a href="/x"><h3>Card</h3></a></div>'],
    ['a title of ours', '<div class="rn"><div><h2>Ours</h2></div></div>'],
    ['a title in a window', '<div role="dialog"><div><h2>Window</h2></div></div>'],
    ['what is paid for', '<div class="sponsored-row"><h2>For you</h2></div>'],
    ['what has paid places in it', '<div><h2>For you</h2><div data-testid="sponsored-tile"></div></div>'],
    ['what says that it is paid for', '<div><h2>Sponsored experiences</h2></div>'],
  ])('do not include %s', (_, html) => {
    expect(names(html)).toEqual([]);
  });

  it('can have a big title too, when it is not the first one', () => {
    expect(names('<div><h1>Red Hat</h1></div><div><h1>Reviews</h1></div>')).toEqual(['Reviews']);
  });

  it.each(['item-list-container-recommendations', 'item-recommendations-container'])(
    'do not offer #%s, which has a switch for every page',
    (id) => {
      expect(names(`<div id="${id}"><h2>Recommended</h2></div><div><h2>About</h2></div>`)).toEqual(['About']);
    },
  );

  it('are listed once for one title', () => {
    expect(names('<div id="a"><h2>Twice</h2></div><div id="b"><h2>Twice</h2></div>')).toEqual(['Twice']);
  });

  it('keep a hostile title as text, and a very long one short', () => {
    expect(names('<div><h2>&lt;img src=x onerror=alert(1)&gt;</h2></div>')).toEqual(['<img src=x onerror=alert(1)>']);
    expect(names(`<div><h2>${'a'.repeat(300)}</h2></div>`)).toEqual(['a'.repeat(200)]);
  });
});

describe('tidy pages', () => {
  const entry = () => byName('Tidy this page', $('#settings-popover-menu'));
  const open = () => {
    entry().click();
    return $<HTMLDialogElement>('dialog');
  };
  const labels = (dialog: Element) => $$('.rn-row strong', dialog).map(textOf);
  const now = (dialog: Element) => $$('.rn-row p', dialog).map(textOf);
  const everywhere = () => document.documentElement.getAttribute('data-rn-tidy');

  it('offers the parts of the page in the menu behind the gear, and hides what is turned off', async () => {
    content(`${section('About') + section('Recommended')}<div data-of="gone"><h2 data-unseen>Unseen</h2></div>`);
    const { errors } = await run('tidyPages', '/games/1/x');
    const dialog = open();
    expect(labels(dialog)).toEqual([...ALWAYS, 'About', 'Recommended']);
    expect($$('.rn-group-title', dialog).map(textOf)).toEqual(['On every page', 'On pages like this one']);
    expect(now(dialog)).toEqual(['Shown', 'Shown', 'Shown', 'Shown']);

    byName('Show Recommended', dialog).click();
    expect(tidied()).toEqual(['Recommended']);
    expect(now(dialog)).toEqual(['Shown', 'Shown', 'Shown', 'Hidden']);
    await vi.waitFor(async () => expect(await saved()).toEqual({ experience: ['Recommended'] }));

    byName('Show About', dialog).click();
    byName('Show Recommended', dialog).click();
    expect(tidied()).toEqual(['About']);
    await vi.waitFor(async () => expect(await saved()).toEqual({ experience: ['About'] }));
    expect(errors).toEqual([]);
  });

  it('keeps what is hidden on the list, although it cannot be seen', async () => {
    await chrome.storage.local.set({ tidy: { experience: ['About'] } });
    content(section('About'));
    $('h2', part('About')).setAttribute('data-unseen', '');
    await run('tidyPages', '/games/1/x');
    await vi.waitFor(() => expect(tidied()).toEqual(['About']));
    const dialog = open();
    expect(labels(dialog)).toEqual([...ALWAYS, 'About']);
    expect(byName('Show About', dialog).getAttribute('aria-checked')).toBe('false');
  });

  it('hides the links at the bottom, and what Roblox recommends, on every page', async () => {
    content('');
    const { stop } = await run('tidyPages', '/trades');
    await frame();
    const dialog = open();
    byName('Show Links at the bottom of the page', dialog).click();
    expect(everywhere()).toBe('footer');
    await vi.waitFor(async () => expect(await saved()).toEqual({ everywhere: ['footer'] }));
    byName('Show Recommendations', dialog).click();
    expect(everywhere()).toBe('footer recommended');
    history.pushState(null, '', '/home');
    dispatchEvent(new PopStateEvent('popstate'));
    await frame();
    expect(everywhere()).toBe('footer recommended');
    stop();
    expect(everywhere()).toBeNull();
  });

  it('keeps what another tab changed for other pages, and what was chosen before everything was read', async () => {
    await chrome.storage.local.set({ tidy: { profile: ['Badges'], experience: ['Old'] } });
    content(section('About'));
    let answer = () => undefined as unknown;
    const get = chrome.storage.local.get.bind(chrome.storage.local);
    const slow = vi
      .spyOn(chrome.storage.local, 'get')
      .mockImplementation(((key: string) =>
        key === 'tidy' ? new Promise((resolve) => (answer = () => resolve(get(key)))) : get(key)) as never);
    await run('tidyPages', '/games/1/x');
    const dialog = open();
    const first = answer;
    slow.mockRestore();
    byName('Show About', dialog).click();
    await vi.waitFor(async () => expect(await saved()).toEqual({ profile: ['Badges'], experience: ['About'] }));
    first();
    await frame();
    expect(tidied()).toEqual(['About']);
  });

  it('says so when a page has nothing to leave out', async () => {
    page(MENU);
    await run('tidyPages', '/trades');
    const dialog = open();
    expect(labels(dialog)).toEqual(ALWAYS);
    expect(textOf($('.rn-lead', dialog))).toBe('This page has no other parts that can be hidden.');
  });

  it('leaves the rows of Home to the place that arranges them', async () => {
    content(section('Continue'));
    await run('tidyPages', '/home');
    const dialog = open();
    expect(labels(dialog)).toEqual(ALWAYS);
    expect(textOf($('.rn-lead', dialog))).toBe(
      'The other rows of Home have a place of their own: press Arrange rows at the top of that page.',
    );
  });

  it('does not offer what is paid for, and never hides it, whatever is saved', async () => {
    await chrome.storage.local.set({ tidy: { experience: ['Ads'] } });
    content(section('Ads', '<div class="native-ad"></div>'));
    await run('tidyPages', '/games/1/x');
    await frame();
    expect(tidied()).toEqual([]);
    expect(labels(open())).toEqual(ALWAYS);
  });

  it('brings a hidden part back when something paid for arrives in it', async () => {
    await chrome.storage.local.set({ tidy: { experience: ['Recommended'] } });
    content(section('Recommended'));
    await run('tidyPages', '/games/1/x');
    await vi.waitFor(() => expect(tidied()).toEqual(['Recommended']));
    part('Recommended').insertAdjacentHTML('beforeend', '<div class="sponsored-tile"></div>');
    await vi.waitFor(() => expect(tidied()).toEqual([]));
  });

  it('hides parts that come later, follows Roblox to other pages and other tabs, and cleans up', async () => {
    await chrome.storage.local.set({ tidy: { experience: ['About'], 'other:messages': ['News'] } });
    content('');
    const { vault, stop, errors } = await run('tidyPages', '/games/1/x');
    $('#content').insertAdjacentHTML('beforeend', section('About') + section('News'));
    await vi.waitFor(() => expect(tidied()).toEqual(['About']));
    history.pushState(null, '', '/my/messages');
    dispatchEvent(new PopStateEvent('popstate'));
    await vi.waitFor(() => expect(tidied()).toEqual(['News']));
    await vault.tidy.set({ 'other:messages': ['About', 'News'] });
    await vi.waitFor(() => expect(tidied()).toEqual(['About', 'News']));
    await vault.tidy.set({});
    await vi.waitFor(() => expect(tidied()).toEqual([]));
    await vault.tidy.set({ 'other:messages': ['News'] });
    await vi.waitFor(() => expect(tidied()).toEqual(['News']));
    stop();
    expect(tidied()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('does nothing more when it is turned off before the next picture', async () => {
    content(section('About'));
    const { vault, stop } = await run('tidyPages', '/games/1/x');
    await frame();
    await vault.tidy.set({ experience: ['About'] });
    stop();
    await frame();
    expect(tidied()).toEqual([]);
  });

  it('does nothing when it is turned off while it still reads what is saved', async () => {
    await chrome.storage.local.set({ tidy: { experience: ['About'] } });
    content(section('About'));
    const get = chrome.storage.local.get.bind(chrome.storage.local);
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    vi.spyOn(chrome.storage.local, 'get').mockImplementation((async (key: string) => {
      if (key === 'tidy') await held;
      return get(key);
    }) as never);
    const { stop, errors } = await run('tidyPages', '/games/1/x');
    stop();
    answer();
    await frame();
    expect(tidied()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('writes a hostile title as text', async () => {
    content(section('&lt;img id="bad"&gt;'));
    await run('tidyPages', '/games/1/x');
    const dialog = open();
    expect(labels(dialog).at(-1)).toBe('<img id="bad">');
    expect(dialog.querySelector('img')).toBeNull();
  });
});
