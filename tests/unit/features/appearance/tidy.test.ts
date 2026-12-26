import { beforeEach, describe, expect, it, vi } from 'vitest';
import { partsOf, placeName } from '../../../../src/features/appearance/tidy.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';

const MENU = '<ul id="settings-popover-menu"><li><a class="rbx-menu-item">Settings</a></li></ul>';
const section = (title: string, more = '') => `<div class="section" data-of="${title}"><h2>${title}</h2><p>x</p>${more}</div>`;
const content = (html: string) => page(`${MENU}<div id="content">${html}</div><footer id="footer-container"></footer>`);
const part = (title: string) => $(`[data-of="${title}"]`);
const tidied = () => $$('.rn-tidied').map((element) => element.dataset['of']);
const ALWAYS = ['Links at the bottom of the page', 'Recommendations', 'Ads and sponsored items'];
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
  const ids = (html: string) => {
    names(html);
    return Object.fromEntries(
      [...partsOf($('#content'))].map(([name, part]) => [name, part.map((element) => element.id || element.localName)]),
    );
  };

  it('are the title and what belongs to it, however deep the title is', () => {
    expect(
      ids(
        `<div class="column"><div id="a"><div class="container-header"><h2>About</h2><a href="/x">See All</a></div><p>text</p></div>
        <div id="b"><div><div><h3>Passes (1,234+)</h3><span></span></div></div><p>text</p></div></div>`,
      ),
    ).toEqual({ About: ['a'], Passes: ['b'] });
  });

  it('are no more than that, also when the page has no other title yet', () => {
    expect(ids('<div id="page"><div id="list">list</div><div id="news"><h2>News</h2><p>text</p></div></div>')).toEqual({
      News: ['news'],
    });
  });

  it('are what follows a title, up to the next line of the same kind, without what RoNoscez puts there', () => {
    const line = (id: string, title: string) => `<div class="settings-header" id="${id}"><h2>${title}</h2></div>`;
    expect(
      ids(
        `<h1>Settings</h1><div>${line('a', 'Account')}<div id="a1">name</div><div class="rn">ours</div><div id="a2">mail</div>
        ${line('b', 'Personal')}<div id="b1">day</div></div>`,
      ),
    ).toEqual({ Account: ['a', 'a1', 'a2'], Personal: ['b', 'b1'] });
  });

  it('are not everything below a title, when that has parts of its own', () => {
    const inside = (id: string, title: string) =>
      `<div class="setting"><div class="container-header" id="${id}"><h3>${title}</h3></div><div id="${id}1"><p>x</p><h3>Hint</h3></div></div>`;
    expect(
      ids(
        `<h1>Settings</h1><div><div class="settings-header"><h2>Account info</h2></div>${inside('a', 'Login')}${inside('b', 'Personal')}</div>`,
      ),
    ).toEqual({ Login: ['a', 'a1'], Personal: ['b', 'b1'] });
  });

  it('keep what is listed in them, whatever titles that has', () => {
    const post = (title: string) => `<div class="post"><h2>${title}</h2><p>text</p></div>`;
    expect(
      ids(
        `<div class="column"><div id="top" class="posts-header"><h2>Posts</h2></div><div id="posts">${post('One')}${post('Two')}</div></div>`,
      ),
    ).toEqual({ Posts: ['top', 'posts'] });
  });

  it('never take the title of the page along', () => {
    expect(ids('<div class="column"><h1>Page</h1><div id="a"><h2>About</h2><p>text</p></div></div>')).toEqual({ About: ['a'] });
    expect(ids('<div><div class="header"><h2>Above</h2></div><div><h1>Page</h1><p>text</p></div></div>')).toEqual({});
  });

  it.each([
    ['a title with nothing around it', '<h2>Line</h2>'],
    ['a title without words', '<div><h2> </h2></div>'],
    ['a title that is all there is', '<div><div><h2>Line</h2></div></div>'],
    ['what the page is built around', '<div><h2>All</h2><div class="rbx-tabs-horizontal"></div></div>'],
    ['what Roblox says when there is no such page', '<div class="request-error-page-content"><h3>Sorry</h3><p>404</p></div>'],
    ['a title in a card of a list', '<ul><li><div><h2>Card</h2></div></li></ul>'],
    ['a title in a link', '<div><a href="/x"><h3>Card</h3></a></div>'],
    ['a title of ours', '<div class="rn"><div><h2>Ours</h2></div></div>'],
    ['a title in a window', '<div role="dialog"><div><h2>Window</h2></div></div>'],
    ['what is paid for', '<div class="sponsored-row"><h2>For you</h2></div>'],
    ['what has paid places in it', '<div><h2>For you</h2><p>x</p><div data-testid="sponsored-tile"></div></div>'],
    ['what says that it is paid for', '<div><h2>Sponsored experiences</h2><p>x</p></div>'],
  ])('do not include %s', (_, html) => {
    expect(names(html)).toEqual([]);
  });

  it('can have a big title too, when it is not the first one', () => {
    expect(names('<div><h1>Red Hat</h1></div><div><h1>Reviews</h1><p>x</p></div>')).toEqual(['Reviews']);
  });

  it.each(['item-list-container-recommendations', 'item-recommendations-container'])(
    'do not offer #%s, which has a switch for every page',
    (id) => {
      expect(names(`<div id="${id}"><h2>Recommended</h2><p>x</p></div><div><h2>About</h2><p>x</p></div>`)).toEqual(['About']);
    },
  );

  it('do not offer "People Also Join" of an experience, which that switch covers too', () => {
    const also = '<div id="about"><div class="games-detail container-list"><h2>People Also Join</h2><p>x</p></div></div>';
    expect(names(`${also}<div><h2>About</h2><p>x</p></div>`)).toEqual(['About']);
  });

  it('are listed once for one title', () => {
    expect(names('<div id="a"><h2>Twice</h2><p>x</p></div><div id="b"><h2>Twice</h2><p>x</p></div>')).toEqual(['Twice']);
  });

  it('keep a hostile title as text, and a very long one short', () => {
    expect(names('<div><h2>&lt;img src=x onerror=alert(1)&gt;</h2><p>x</p></div>')).toEqual(['<img src=x onerror=alert(1)>']);
    expect(names(`<div><h2>${'a'.repeat(300)}</h2><p>x</p></div>`)).toEqual(['a'.repeat(200)]);
  });
});

describe('tidy pages', () => {
  const entry = () => byName('Tidy this page', $('#settings-popover-menu'));
  const open = () => {
    entry().click();
    return $<HTMLDialogElement>('dialog');
  };
  const labels = (dialog: Element) => $$('.rn-row strong', dialog).map(textOf);
  const now = (dialog: Element) => $$('.rn-row strong + p', dialog).map(textOf);
  const everywhere = () => document.documentElement.getAttribute('data-rn-tidy');

  it('offers the parts of the page in the menu behind the gear, and hides what is turned off', async () => {
    content(`${section('About') + section('Recommended')}<div data-of="gone"><h2 data-unseen>Unseen</h2></div>`);
    const { errors } = await run('tidyPages', '/games/1/x');
    const dialog = open();
    expect(labels(dialog)).toEqual([...ALWAYS, 'About', 'Recommended']);
    expect($$('.rn-group-title', dialog).map(textOf)).toEqual(['On every page', 'On pages like this one']);
    expect(now(dialog)).toEqual(['Shown', 'Shown', 'Shown', 'Shown', 'Shown']);

    byName('Show Recommended', dialog).click();
    expect(tidied()).toEqual(['Recommended']);
    expect(now(dialog)).toEqual(['Shown', 'Shown', 'Shown', 'Shown', 'Hidden']);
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

  it('does not send anybody to a button on Home that is not there', async () => {
    content(section('Continue'));
    await run('tidyPages', '/home');
    const dialog = open();
    expect(labels(dialog)).toEqual(ALWAYS);
    expect($$('.rn-group-title', dialog).map(textOf)).toEqual(['On every page']);
    expect($$('.rn-lead', dialog)).toHaveLength(0);
  });

  it('leaves the rows of Home to the place that arranges them', async () => {
    content(section('Continue'));
    await run('tidyPages', '/home', {}, {}, ['homeRows']);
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

  it('has the switch for ads, which is the one of the settings', async () => {
    content(section('Ads', '<div class="native-ad"></div>'));
    const { vault } = await run('tidyPages', '/games/1/x');
    const ads = byName('Show Ads and sponsored items', open());
    expect(ads.getAttribute('aria-checked')).toBe('true');
    expect(textOf(ads.closest('li') as Element)).toContain('Roblox’s rules do not allow blocking ads.');
    ads.click();
    await vi.waitFor(async () => expect((await vault.settings.get())['hideAds']).toEqual({ on: true }));
    ads.click();
    await vi.waitFor(async () => expect((await vault.settings.get())['hideAds']).toBeUndefined());
  });

  it('follows the switch of the settings while the window is open', async () => {
    content(section('About'));
    const { vault } = await run('tidyPages', '/games/1/x');
    const ads = byName('Show Ads and sponsored items', open());
    const turn = (on: boolean) => vault.settings.update((saved) => ({ ...saved, hideAds: { on } }));
    await turn(true);
    await vi.waitFor(() => expect(ads.getAttribute('aria-checked')).toBe('false'));
    expect(textOf(ads.closest('li') as Element)).toContain('Hidden');
    byName('Close').click();
    await turn(false);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(ads.getAttribute('aria-checked')).toBe('false');
  });

  it('offers and hides parts with ads too when somebody hides ads', async () => {
    await chrome.storage.local.set({ tidy: { experience: ['Ads'] } });
    content(section('Ads', '<div class="native-ad"></div>'));
    await run('tidyPages', '/games/1/x', {}, {}, ['hideAds']);
    await vi.waitFor(() => expect(tidied()).toEqual(['Ads']));
    const dialog = open();
    expect(labels(dialog)).toEqual([...ALWAYS, 'Ads']);
    expect(byName('Show Ads and sponsored items', dialog).getAttribute('aria-checked')).toBe('false');
  });

  it('brings a hidden part with an ad back once ads are allowed', async () => {
    await chrome.storage.local.set({ tidy: { experience: ['Ads'] } });
    content(section('Ads', '<div class="native-ad"></div>'));
    const { vault } = await run('tidyPages', '/games/1/x', {}, {}, ['hideAds']);
    await vi.waitFor(() => expect(tidied()).toEqual(['Ads']));
    await vault.settings.update((saved) => ({ ...saved, hideAds: { on: false } }));
    await vi.waitFor(() => expect(tidied()).toEqual([]));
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

  it.each([
    ['puts new words there', (title: Element) => (title.textContent = 'Your private servers')],
    ['changes the words that are there', (title: Element) => ((title.firstChild as Text).data = 'Your private servers')],
    ['changes a word deeper in', (title: Element) => (title.innerHTML = '<span>Your private servers</span>')],
  ])('hides a part whose title gets its name later, when Roblox %s', async (_, rename) => {
    await chrome.storage.local.set({ tidy: { experience: ['Your private servers'] } });
    content(section('Private servers'));
    const { stop } = await run('tidyPages', '/games/1/x');
    await frame();
    expect(tidied()).toEqual([]);
    rename($('h2', part('Private servers')));
    await vi.waitFor(() => expect(tidied()).toEqual(['Private servers']));
    // And back, should Roblox call it something else after all.
    $('h2', part('Private servers')).textContent = 'Servers';
    await vi.waitFor(() => expect(tidied()).toEqual([]));
    stop();
    $('h2', part('Private servers')).textContent = 'Your private servers';
    await frame();
    expect(tidied()).toEqual([]);
  });

  it('does not watch the words of the titles that RoNoscez wrote', async () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    content(`${section('About')}<div class="rn"><h2 id="ours">Ours</h2></div>`);
    await run('tidyPages', '/games/1/x');
    const watched = observe.mock.calls.filter(([, options]) => options?.characterData).map(([title]) => title);
    expect(watched).toEqual([$('h2', part('About'))]);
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
