import { beforeEach, describe, expect, it, vi } from 'vitest';
import { around } from '../../../../src/features/appearance/sidebar.ts';
import { $, $$, byName, page, run, signIn } from '../../../support/feature.ts';

const HOME = 'https://www.roblox.com/home';
const HTML = `<div id="header"><div class="rbx-navbar-header"><div><div class="navbar-header"></div></div></div></div>
  <div class="left-nav"></div>
  <div id="container-main"><p>page</p></div><footer id="footer-container"><p>end</p></footer>`;
const html = document.documentElement;
const menu = () => $('.left-nav').getAttribute('data-rn-menu');
const toggle = () => byName('Menu on the left');
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(options = {}, content = HTML, me = 7) {
  if (me) signIn(me);
  page(content);
  return run('sideBar', HOME, {}, options);
}

/** Every element says where it is, depending on whether the menu is folded. */
function measured() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(document.documentElement.hasAttribute('data-rn-folded') ? 80 : 289),
  );
  const animate = vi.fn((_frames: unknown, _timing: unknown) => ({ cancel: () => undefined }));
  Element.prototype.animate = animate as never;
  return animate;
}

describe('the menu on the left', () => {
  it('has a button before the logo that folds it, and remembers', async () => {
    const { vault, errors } = await open();
    await vi.waitFor(() => expect(toggle().getAttribute('aria-expanded')).toBe('true'));
    expect(toggle().closest('.rn-fold')?.nextElementSibling).toBe($('.navbar-header'));
    expect(menu()).toBe('open');
    const resized = vi.fn();
    addEventListener('resize', resized, { once: true });
    toggle().click();
    expect(html.hasAttribute('data-rn-folded')).toBe(true);
    expect(menu()).toBe('peek');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    await vi.waitFor(async () => expect((await vault.view.get()).folded).toBe(true));
    await vi.waitFor(() => expect(resized).toHaveBeenCalled());
    toggle().click();
    expect(html.hasAttribute('data-rn-folded')).toBe(false);
    expect(menu()).toBe('open');
    expect(errors).toEqual([]);
  });

  it('is left alone on a page that runs from right to left, where Roblox builds it another way', async () => {
    html.lang = 'ar';
    const { errors } = await open();
    await settle();
    expect(document.querySelector('.rn-fold')).toBeNull();
    expect(menu()).toBeNull();
    expect(errors).toEqual([]);
    html.lang = '';
  });

  it('starts folded when it was left so, also a menu that comes later', async () => {
    await chrome.storage.local.set({ view: { folded: true } });
    await open({ peek: false }, '');
    await vi.waitFor(() => expect(html.hasAttribute('data-rn-folded')).toBe(true));
    page(HTML);
    await vi.waitFor(() => expect(menu()).toBe('folded'));
  });

  it('has no button when signed out, because there is no menu', async () => {
    await open({}, HTML.replace('<div class="left-nav"></div>', ''), 0);
    await settle();
    expect($$('.rn')).toHaveLength(0);
  });

  it('has it on pages that do not say who is signed in', async () => {
    await open({}, HTML, 0);
    await vi.waitFor(() => toggle());
  });

  describe('how many tiles fit', () => {
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 5)));
    // The menu of the test before counts once more when it ends.
    beforeEach(frames);
    function counting() {
      const resized = vi.fn();
      addEventListener('resize', resized);
      return { resized, done: () => removeEventListener('resize', resized) };
    }

    it.each([
      [true, 'complete', 1],
      [true, 'loading', 0],
      [false, 'complete', 0],
    ] as const)('is counted again when it starts (folded: %s, page: %s)', async (folded, state, times) => {
      await chrome.storage.local.set({ view: { folded } });
      vi.spyOn(document, 'readyState', 'get').mockReturnValue(state);
      const { resized, done } = counting();
      await open();
      await vi.waitFor(() => toggle());
      await frames();
      await frames();
      expect(resized).toHaveBeenCalledTimes(times);
      done();
    });

    it.each([
      [true, 1],
      [false, 0],
    ])('is counted again when it ends, without the marks (folded: %s)', async (folded, times) => {
      await chrome.storage.local.set({ view: { folded } });
      vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
      const { stop } = await open();
      await vi.waitFor(() => toggle());
      const marked: boolean[] = [];
      const look = () => marked.push(html.hasAttribute('data-rn-folded'));
      addEventListener('resize', look);
      stop();
      await frames();
      await frames();
      expect(marked).toEqual(Array(times).fill(false));
      removeEventListener('resize', look);
    });
  });

  it('follows another tab', async () => {
    const { vault } = await open();
    await vi.waitFor(() => toggle());
    await vault.view.update((view) => ({ ...view, folded: true }));
    expect(menu()).toBe('peek');
  });

  it('stays folded when Roblox builds the page anew and wipes the mark', async () => {
    await chrome.storage.local.set({ view: { folded: true } });
    await open();
    await vi.waitFor(() => expect(html.hasAttribute('data-rn-folded')).toBe(true));
    html.removeAttribute('data-rn-folded');
    await vi.waitFor(() => expect(html.hasAttribute('data-rn-folded')).toBe(true));
  });

  it('lets the page and the footer slide', async () => {
    const animate = measured();
    await open();
    await vi.waitFor(() => toggle());
    toggle().click();
    expect(animate.mock.contexts).toEqual([$('#container-main'), $('#footer-container > p')]);
    expect(animate.mock.calls[0]?.[0]).toEqual([{ translate: '209px 0px' }, { translate: '0px 0px' }]);
  });

  it('lets the links slide too on the newer pages, where they have no name', async () => {
    const animate = measured();
    await open({}, HTML.replace(/<footer.*$/s, '<div><div><footer class="x"><nav></nav></footer></div></div>'));
    await vi.waitFor(() => toggle());
    toggle().click();
    expect(animate.mock.contexts).toEqual([$('#container-main'), $('footer.x')]);
  });

  it('moves the list of communities on its own, so that it stays in place', async () => {
    const animate = measured();
    await open(
      {},
      `${HTML.replace('<p>page</p>', '<div class="content"><i class="groups-list-sidebar"></i><b></b></div><u></u>')}`,
    );
    await vi.waitFor(() => toggle());
    toggle().click();
    expect((animate.mock.contexts as Element[]).map((part) => part.tagName)).toEqual(['I', 'B', 'U', 'P']);
  });

  it('works on a page without any of it', async () => {
    const animate = measured();
    const { vault } = await open({}, '');
    await settle();
    await vault.view.update((view) => ({ ...view, folded: true }));
    expect(html.hasAttribute('data-rn-folded')).toBe(true);
    expect(animate).not.toHaveBeenCalled();
  });

  it('leaves nothing behind, also when it ends while it starts', async () => {
    const first = await open();
    await vi.waitFor(() => toggle());
    toggle().click();
    first.stop();
    expect(html.hasAttribute('data-rn-folded')).toBe(false);
    expect(menu()).toBeNull();
    expect($$('.rn')).toHaveLength(0);
    (await run('sideBar', HOME)).stop();
    await settle();
    expect(menu()).toBeNull();
  });
});

it('finds everything around an element, up to the one it is in', () => {
  page('<div id="a"><div id="b"><i id="c"></i><i id="d"></i></div><i id="e"></i></div>');
  expect(around($('#c'), $('#a')).map((part) => part.id)).toEqual(['c', 'd', 'e']);
  expect(around(document.createElement('i'), $('#a'))).toHaveLength(1);
});
