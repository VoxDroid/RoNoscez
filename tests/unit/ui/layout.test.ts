import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Child, h } from '../../../src/core/dom.ts';
import { ApiError, type ApiFailure } from '../../../src/core/http.ts';
import { button } from '../../../src/ui/controls.ts';
import { empty, fact, facts, failure, loadInto, moreList, panel, pill, skeleton } from '../../../src/ui/layout.ts';
import { robux } from '../../../src/ui/robux.ts';
import { $, $$, byName, textOf } from '../../support/feature.ts';

const HOSTILE = '<img src=x onerror=alert(1)>';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const apiError = (kind: ApiFailure) => new ApiError(kind, 'https://games.roblox.com/v1/games');

describe('panel', () => {
  it('is a section named by its heading', () => {
    const { root, body, actions, detail } = panel(HOSTILE, 'badges');
    expect(root.tagName).toBe('SECTION');
    expect(root.className).toBe('rn rn-panel rn-badges');
    expect(root.getAttribute('aria-labelledby')).toBe('rn-badges-title');
    expect($('#rn-badges-title', root).textContent).toBe(HOSTILE);
    expect(root.querySelector('img')).toBeNull();
    for (const part of [body, actions, detail]) expect(root.contains(part)).toBe(true);
  });
});

describe('facts', () => {
  it('lists labels with their values and skips what is missing', () => {
    const list = facts({ label: 'Rating', value: '91%', hint: '10 likes' }, null, { label: HOSTILE, value: 7, icon: 'clock' });
    expect($$('dt', list).map(textOf)).toEqual(['Rating', HOSTILE]);
    expect($$('dd', list).map(textOf)).toEqual(['91%', '7']);
    expect($$('.rn-fact', list).map((entry) => entry.getAttribute('title'))).toEqual(['10 likes', null]);
    expect($$('svg', list)).toHaveLength(1);
    expect(list.querySelector('img')).toBeNull();
  });

  it('can be empty', () => {
    expect(facts().outerHTML).toBe('<dl class="rn-facts" lang="en-US"></dl>');
    expect(facts(null, null).children).toHaveLength(0);
  });

  it('gives what is long the room of two', () => {
    const long = (value: Child) => fact({ label: 'l', value }).classList.contains('rn-long');
    expect([long('10 months ago'), long('59 minutes ago!')]).toEqual([false, true]);
    expect([long(robux(1_000_000)), long(robux(10_000_000))]).toEqual([false, true]);
    expect([long(12_345_678_901), long(h('b', {}, 'something very long'))]).toEqual([false, false]);
  });

  it('gives a long number to copy the room to stay in one piece', () => {
    const number = (value: Child) => fact({ label: 'l', value }).classList.contains('rn-number');
    expect([number(button({ label: '1234567890' })), number(button({ label: '12345678901' }))]).toEqual([false, true]);
    expect(number(h('b', {}, '12345678901'))).toBe(false);
  });

  it('takes a node as a value', () => {
    const value = h('a', { href: '/x' }, 'link');
    expect($('dd', fact({ label: 'l', value })).firstChild).toBe(value);
  });
});

describe('pill, skeleton and empty', () => {
  it('makes a pill, with an icon and a hint when given', () => {
    expect(pill('Owned').outerHTML).toBe('<span class="rn-pill">Owned</span>');
    const full = pill('Slow', 'warning', '20 fps');
    expect(full.title).toBe('20 fps');
    expect(full.querySelector('svg')).not.toBeNull();
    expect(textOf(full)).toBe('Slow');
  });

  it('shows placeholders that say what they are', () => {
    const rows = skeleton(3);
    expect(rows.className).toBe('rn-skeleton rn-skeleton-row');
    expect(rows.getAttribute('role')).toBe('status');
    expect(rows.getAttribute('aria-label')).toBe('Loading');
    expect(rows.children).toHaveLength(3);
    expect(skeleton(0, 'tile').className).toBe('rn-skeleton rn-skeleton-tile');
    expect(skeleton(0).children).toHaveLength(0);
  });

  it('says in words that there is nothing', () => {
    const box = empty(HOSTILE);
    expect(textOf($('p', box))).toBe(HOSTILE);
    expect(box.querySelector('img')).toBeNull();
    expect($('svg', box).getAttribute('width')).toBe('40');
    expect($('svg', empty('x', 'clock')).innerHTML).not.toBe($('svg', box).innerHTML);
  });
});

describe('failure', () => {
  it.each<[ApiFailure, string, boolean]>([
    ['network', 'Roblox could not be reached. Check your connection.', true],
    ['busy', 'Roblox asks for a short break. Try again in a moment.', true],
    ['server', 'Something went wrong. Try again in a moment.', true],
    ['signedOut', 'Sign in to Roblox to see this.', false],
    ['forbidden', 'Roblox does not share this with you.', false],
    ['missing', 'Roblox has nothing here.', false],
    ['shape', 'Roblox changed how this works. An update of RoNoscez will fix it.', false],
  ])('explains "%s" and offers to retry only when that can help', (kind, words, canRetry) => {
    const retry = vi.fn();
    const box = failure(apiError(kind), retry);
    expect(box.getAttribute('role')).toBe('alert');
    expect(textOf($('p', box))).toBe(words);
    expect($$('button', box).map(textOf)).toEqual(canRetry ? ['Try again'] : []);
    box.querySelector('button')?.click();
    expect(retry).toHaveBeenCalledTimes(canRetry ? 1 : 0);
  });

  it.each([new Error('secret path C:/x'), 'a string', undefined, null])('gives plain words for %s', (error) => {
    const box = failure(error, () => undefined);
    expect(textOf($('p', box))).toBe('Something went wrong. Try again in a moment.');
    expect($$('button', box)).toHaveLength(1);
  });

  it('has no button when there is no way to retry', () => {
    expect($$('button', failure(apiError('network')))).toEqual([]);
  });
});

describe('loadInto', () => {
  function target() {
    const into = h('div', {}, 'old');
    document.body.append(into);
    return into;
  }

  it('shows a placeholder first and then the content', async () => {
    const into = target();
    const work = deferred<string>();
    const done = loadInto({ into, signal: new AbortController().signal, load: () => work.promise, show: (value) => value });
    expect(into.getAttribute('aria-busy')).toBe('true');
    expect($('[role=status]', into).children).toHaveLength(3);
    work.resolve(HOSTILE);
    await done;
    expect(into.textContent).toBe(HOSTILE);
    expect(into.children).toHaveLength(0);
    expect(into.hasAttribute('aria-busy')).toBe(false);
  });

  it('can have its own placeholder', () => {
    const into = target();
    void loadInto({
      into,
      signal: new AbortController().signal,
      load: () => new Promise<never>(() => undefined),
      show: () => null,
      waiting: () => 'one moment',
    });
    expect(into.textContent).toBe('one moment');
  });

  it('says what went wrong and loads again on "Try again"', async () => {
    const into = target();
    const load = vi.fn().mockRejectedValueOnce(apiError('network')).mockResolvedValueOnce('there');
    await loadInto({ into, signal: new AbortController().signal, load, show: (value: string) => value });
    expect(into.hasAttribute('aria-busy')).toBe(false);
    expect(textOf($('[role=alert] p', into))).toBe('Roblox could not be reached. Check your connection.');
    const retry = byName('Try again', into);
    retry.click();
    // The button gives way to the placeholder at once, so it cannot be pressed again.
    expect(retry.isConnected).toBe(false);
    await vi.waitFor(() => expect(into.textContent).toBe('there'));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('turns a mistake in drawing into a message too', async () => {
    const into = target();
    await loadInto({
      into,
      signal: new AbortController().signal,
      load: async () => 1,
      show: () => {
        throw new TypeError('bad');
      },
    });
    expect($('[role=alert]', into)).not.toBeNull();
    expect(into.hasAttribute('aria-busy')).toBe(false);
  });

  it.each(['resolves', 'rejects'])('writes nothing when it is stopped and the request then %s', async (outcome) => {
    const into = target();
    const work = deferred<string>();
    const controller = new AbortController();
    const show = vi.fn((value: string) => value);
    const done = loadInto({ into, signal: controller.signal, load: () => work.promise, show });
    controller.abort();
    if (outcome === 'resolves') work.resolve('late');
    else work.reject(apiError('server'));
    await done;
    expect(show).not.toHaveBeenCalled();
    expect(into.querySelector('[role=alert]')).toBeNull();
    expect(into.textContent).toBe('');
    expect(into.hasAttribute('aria-busy')).toBe(false);
  });
});

describe('moreList', () => {
  const link = (name: string) => h('a', { href: '#' }, name);
  const names = (root: Element) => $$('li', root).map(textOf);
  const list = (count: number, step: number, row = link) => {
    const root = moreList(
      Array.from({ length: count }, (_, index) => `n${index}`),
      row,
      step,
      'rn-rows',
    );
    document.body.append(root);
    return root;
  };

  it('shows nothing and no button for an empty list', () => {
    const root = list(0, 5);
    expect($('ul', root).children).toHaveLength(0);
    expect(root.querySelector('button')).toBeNull();
  });

  it('has no button when everything fits, and takes no focus', () => {
    const root = list(5, 5);
    expect(names(root)).toEqual(['n0', 'n1', 'n2', 'n3', 'n4']);
    expect(root.querySelector('button')).toBeNull();
    expect(document.activeElement).toBe(document.body);
    expect($('ul', root).className).toBe('rn-rows');
  });

  it('grows step by step, moves focus to the first new row and removes its button at the end', () => {
    const root = list(5, 2);
    expect(names(root)).toEqual(['n0', 'n1']);
    expect(document.activeElement).toBe(document.body);
    const more = byName('Show more', root);
    expect(more.classList.contains('rn-wide')).toBe(true);
    more.click();
    expect(names(root)).toEqual(['n0', 'n1', 'n2', 'n3']);
    expect(textOf(document.activeElement)).toBe('n2');
    more.click();
    expect(names(root)).toEqual(['n0', 'n1', 'n2', 'n3', 'n4']);
    expect(textOf(document.activeElement)).toBe('n4');
    expect(more.isConnected).toBe(false);
  });

  it('adds nothing twice when the gone button is pressed again', () => {
    const root = list(3, 2);
    const more = byName('Show more', root);
    more.click();
    more.click();
    expect(names(root)).toEqual(['n0', 'n1', 'n2']);
  });

  it('starts with as many as were open before, and goes on in steps', () => {
    const names9 = Array.from({ length: 9 }, (_, index) => `n${index}`);
    const root = moreList(names9, link, 2, 'rn-rows', 5);
    document.body.append(root);
    expect(names(root)).toHaveLength(5);
    expect(document.activeElement).toBe(document.body);
    byName('Show more', root).click();
    expect(names(root)).toHaveLength(7);
    expect(textOf(document.activeElement)).toBe('n5');
    expect(moreList(names9, link, 2, 'rn-rows', 20).querySelector('button')).toBeNull();
  });

  it('copes with rows that cannot take focus', () => {
    const root = list(3, 2, (name) => h('span', {}, name) as unknown as HTMLAnchorElement);
    byName('Show more', root).click();
    expect(names(root)).toEqual(['n0', 'n1', 'n2']);
  });
});

describe('moreList with tiles', () => {
  /** How wide the made-up page is, as the browser would say it: one length for each tile in a line. */
  let columns = 0;
  let watched: { target: Element; report: () => void }[] = [];

  beforeEach(() => {
    columns = 7;
    watched = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        report: () => void;
        constructor(report: () => void) {
          this.report = report;
        }
        observe(target: Element) {
          watched.push({ target, report: this.report });
        }
      },
    );
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(globalThis, 'getComputedStyle').mockImplementation((element) =>
      element.classList.contains('rn-tiles')
        ? ({
            // Out of the page or out of sight, the browser says what the stylesheet says.
            gridTemplateColumns:
              columns && element.isConnected ? Array(columns).fill('128px').join(' ') : 'repeat(auto-fill, minmax(128px, 1fr))',
          } as CSSStyleDeclaration)
        : real(element),
    );
  });

  const link = (name: string) => h('a', { href: '#' }, name);
  const entries = (count: number) => Array.from({ length: count }, (_, index) => `n${index}`);
  const list = (count: number, step: number, className = 'rn-tiles') => {
    const root = moreList(entries(count), link, step, className);
    document.body.append(root);
    return root;
  };
  const visible = (root: Element) => $$('li', root).filter((item) => !item.hidden).length;
  const built = (root: Element) => $$('li', root).length;
  /** The browser says so once the list is in the page, and again whenever its width changes. */
  const widen = (to: number) => {
    columns = to;
    for (const { report } of watched) report();
  };

  it('ends with a full line while there is more, also after the width changes', () => {
    const root = list(40, 12);
    expect(visible(root)).toBe(12);
    widen(7);
    expect([visible(root), built(root)]).toEqual([7, 12]);
    widen(5);
    expect(visible(root)).toBe(10);
    widen(4);
    expect(visible(root)).toBe(12);
    expect(watched.map(({ target }) => target)).toEqual([byName('Show more', root)]);
  });

  it('fills up a first line that would stay short, so that there is never an empty list', () => {
    const root = list(40, 12);
    widen(15);
    expect([visible(root), built(root)]).toEqual([15, 15]);
  });

  it('shows everything once there is no more to come', () => {
    const root = list(13, 12);
    widen(7);
    byName('Show more', root).click();
    expect([visible(root), built(root)]).toEqual([13, 13]);
    expect(root.querySelector('button')).toBeNull();
    // Also when filling the only line takes the last ones.
    const short = list(13, 12);
    widen(15);
    expect(visible(short)).toBe(13);
    expect(short.querySelector('button')).toBeNull();
  });

  it('goes on at the first tile that was not seen before', () => {
    const root = list(40, 12);
    widen(7);
    byName('Show more', root).click();
    expect([visible(root), built(root)]).toEqual([21, 24]);
    expect(textOf(document.activeElement)).toBe('n7');
  });

  it('shows a line more at each press, also where a line is longer than a step', () => {
    const root = list(80, 12);
    widen(15);
    byName('Show more', root).click();
    expect([visible(root), built(root)]).toEqual([30, 30]);
    expect(textOf(document.activeElement)).toBe('n15');
  });

  it('keeps the keyboard in the list when its tile no longer fits a full line', () => {
    const root = list(40, 12);
    widen(6);
    $$('a', root)[3]?.focus();
    widen(5);
    expect(textOf(document.activeElement)).toBe('n3');
    widen(6);
    $$('a', root)[11]?.focus();
    widen(7);
    expect(document.activeElement).toBe(byName('Show more', root));
  });

  it('counts nothing while the list cannot be seen', () => {
    const root = list(40, 12);
    widen(0);
    expect([visible(root), built(root)]).toEqual([12, 12]);
  });

  it('leaves other lists as they are', () => {
    const root = list(40, 12, 'rn-rows');
    byName('Show more', root).click();
    expect([visible(root), built(root)]).toEqual([24, 24]);
    expect(watched).toEqual([]);
  });

  it('watches no list that shows everything', () => {
    list(12, 12);
    expect(watched).toEqual([]);
  });
});
