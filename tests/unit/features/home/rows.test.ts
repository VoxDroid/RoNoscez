import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { PAID } from '../../../../src/features/home/card.ts';
import { findRows, rowsParent } from '../../../../src/features/home/rows.ts';
import { type Arrangement, arrangeNames, mergeOrder } from '../../../../src/ui/arrange.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { saveElsewhere } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';

const row = (id: string, title: string, inside = '', attributes = '') =>
  `<div id="${id}" ${attributes}><h2>${title}</h2>${inside}</div>`;
const THREE = row('friends', 'Friends (12)') + row('continue', 'Continue') + row('recommended', 'Recommended For You');

function home(rows = THREE, wrap = (inner: string) => inner): void {
  page(`<div id="HomeContainer">${wrap(rows)}</div>`);
}

function element(html: string): Element {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return holder;
}

/**
 * Adds a row so that the watcher sees it in happy-dom too: the title arrives on its own.
 * (Unlike a browser, happy-dom does not match `#HomeContainer h2` inside a subtree that
 * was added in one piece.)
 */
function drawRow(id: string, title: string): void {
  $('#HomeContainer').insertAdjacentHTML('beforeend', `<div id="${id}"></div>`);
  $(`#${id}`).insertAdjacentHTML('beforeend', `<h2>${title}</h2>`);
}

/** Roblox throws Home away and draws it anew. */
function redrawHome(): void {
  $('#HomeContainer').replaceWith(document.createRange().createContextualFragment('<div id="HomeContainer"></div>'));
  drawRow('friends', 'Friends (12)');
  drawRow('continue', 'Continue');
  drawRow('recommended', 'Recommended For You');
}

const titled = (container: Element) => [...container.children].filter((child) => child.querySelector(':scope > h2'));
/** The titles of the rows that a person sees, from top to bottom. */
function shown(container = $('#friends').parentElement as HTMLElement): string[] {
  return (titled(container) as HTMLElement[])
    .filter((child) => !child.classList.contains('rn-row-off'))
    .sort((a, b) => Number(a.style.order) - Number(b.style.order))
    .map((child) => textOf(child.querySelector('h2')));
}
const off = () => $$('.rn-row-off').map((child) => child.id);
const styled = () => $$('#HomeContainer [style*="order"], #HomeContainer.rn-home-rows, .rn-home-rows, .rn-row-off');
const listed = () => $$('dialog .rn-row strong').map(textOf);
const stored = async () => (await chrome.storage.local.get('rows'))['rows'] as Arrangement | undefined;
const saveRows = (value: unknown) => saveElsewhere({ rows: value });
const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

async function start() {
  const running = await run('homeRows', HOME);
  await vi.waitFor(() => expect($$('.rn-arrange')).toHaveLength(1));
  await frame();
  return running;
}

async function openDialog() {
  const running = await start();
  byName('Arrange rows').click();
  return running;
}

describe('rowsParent', () => {
  it('is Home itself when the rows are its children', () => {
    const container = element(THREE);
    expect(rowsParent(container)).toBe(container);
  });

  it('follows single wrappers down to the rows', () => {
    const container = element(`<div></div><div class="a"><div></div><div class="b">${THREE}</div></div><div></div>`);
    expect(rowsParent(container)).toBe(container.querySelector('.b'));
  });

  it('does not go into a single row', () => {
    const container = element(row('only', 'Continue', '<div><span>card</span></div>'));
    expect(rowsParent(container)).toBe(container);
  });

  it('is Home itself while there are no titles', () => {
    const container = element('<div><div></div></div>');
    expect(rowsParent(container)).toBe(container);
    expect(findRows(container)).toEqual([]);
  });

  it('does not count titles in cards, links and its own parts', () => {
    const container = element(
      `<div><ul><li><h3>Card</h3></li></ul><a href="#"><h2>Link</h2></a><div class="rn"><h2>Pinned</h2></div></div>`,
    );
    expect(rowsParent(container)).toBe(container);
    expect(findRows(container)).toEqual([]);
  });
});

describe('mergeOrder', () => {
  it('puts what is on the page in its new order', () => {
    expect(mergeOrder(['b', 'a'], ['a', 'b'])).toEqual(['b', 'a']);
    expect(mergeOrder(['b', 'a'], [])).toEqual(['b', 'a']);
  });

  it('keeps the place of rows that Roblox has not loaded yet', () => {
    expect(mergeOrder(['c', 'a'], ['a', 'later', 'c'])).toEqual(['c', 'later', 'a']);
    expect(mergeOrder(['new', 'a'], ['x', 'a', 'a', 'y'])).toEqual(['x', 'new', 'y', 'a']);
  });

  it('never loses or doubles a row, and always keeps the order on the page', () => {
    const names = fc.uniqueArray(fc.constantFrom(...'abcdefgh'));
    fc.assert(
      fc.property(names, names, (here, saved) => {
        const merged = mergeOrder(here, saved);
        expect([...merged].sort()).toEqual([...new Set([...here, ...saved])].sort());
        expect(merged.filter((name) => here.includes(name))).toEqual(here);
      }),
    );
  });
});

describe('findRows', () => {
  const names = (html: string) => findRows(element(html)).map((found) => found.name);

  it.each([
    ['Friends (12)', 'Friends'],
    ['Friends (1,000)', 'Friends'],
    ['Friends (200+)', 'Friends'],
    ['  Connections (1.500)  ', 'Connections'],
    ['Favorites', 'Favorites'],
    ['Today’s Picks (new)', 'Today’s Picks (new)'],
  ])('calls the row titled %j %j', (title, name) => {
    expect(names(row('r', title))).toEqual([name]);
  });

  it('reads titles of every kind that Roblox uses', () => {
    const html =
      '<div><h2>Two</h2></div><div><h3>Three</h3></div><div><div data-testid="section-header">Header</div></div><div><p>No title</p></div><div><h2> </h2></div>';
    expect(names(html)).toEqual(['Two', 'Three', 'Header']);
  });

  it('takes rows with the same title for one, in the place of the last', () => {
    const rows = findRows(element(row('a', 'Picks') + row('b', 'Continue') + row('c', 'Picks') + row('d', 'Picks')));
    expect(rows.map((found) => found.name)).toEqual(['Continue', 'Picks']);
    expect(rows[1]?.element.id).toBe('d');
    expect(rows[1]?.also?.map((part) => part.id)).toEqual(['a', 'c']);
    expect(rows[0]?.also).toBeUndefined();
  });

  it.each([
    ['first', row('a', 'Ads', '', 'class="sponsored"') + row('b', 'Ads')],
    ['last', row('a', 'Ads') + row('b', 'Ads', '', 'class="sponsored"')],
  ])('counts the whole row as having ads when the %s part has them', (_, html) => {
    expect(findRows(element(html)).map((found) => found.paid)).toEqual([true]);
  });

  it.each([
    ['its class', row('r', 'Ads', '', 'class="SPONSORED-row"')],
    ['its test id', row('r', 'Ads', '', 'data-testid="sponsored-sort"')],
    ['something inside', row('r', 'Ads', '<div class="game-card-native-ad"></div>')],
    ['a marked tile inside', row('r', 'Ads', '<div data-testid="Sponsored-tile"></div>')],
  ])('knows a row with ads by %s', (_, html) => {
    expect(findRows(element(html))[0]?.paid).toBe(true);
    expect(element(html).querySelector(PAID)).not.toBeNull();
  });

  it('counts other rows as free of ads', () => {
    expect(findRows(element(THREE)).map((found) => found.paid)).toEqual([false, false, false]);
  });

  // rows.ts: the pattern that removes a count also removes a number that belongs to the
  // title, so "Top 100" and "Top 10" become one row called "Top".
  it('keeps a number that is part of the title', () => {
    expect(names(row('a', 'Top 100') + row('b', 'Top 10'))).toEqual(['Top 100', 'Top 10']);
  });
});

describe('what RoNoscez adds below a row', () => {
  it('goes where that row goes', async () => {
    await saveRows({ order: ['Continue', 'Friends'], hidden: [] });
    home(
      `<div class="rn" id="pins"></div>${row('friends', 'Friends (12)')}<section class="rn" id="playing"></section><div class="rn" id="more"></div>${row('continue', 'Continue')}<p id="other"></p><div class="rn" id="last"></div>`,
    );
    await start();
    const order = (id: string) => $(`#${id}`).style.order;
    expect(order('playing')).toBe(order('friends'));
    expect(order('more')).toBe(order('friends'));
    expect(Number(order('friends'))).toBeGreaterThan(Number(order('continue')));
    // Above the first row, and after something that is no row, everything stays.
    expect(Number(order('pins'))).toBeLessThan(Number(order('continue')));
    expect(Number(order('last'))).toBeGreaterThan(Number(order('other')));
  });
});

describe('the rows of RoNoscez', () => {
  const own = (id: string, title: string, place: number) =>
    `<section class="rn" id="${id}" data-rn-row="rn:${id}" style="order: ${place}; --rn-place: ${place}"><h2>${title}</h2></section>`;
  // The box has them in the order in which Roblox answered.
  const box = `<div class="rn rn-stack rn-home-panels">${own('updates', 'New updates', 3)}${own('playing', 'Friends are playing', 1)}</div>`;
  const page3 = `${row('friends', 'Friends (12)')}${box}${row('continue', 'Continue')}`;
  const order = (id: string) => Number($(`#${id}`).style.order);

  it('are arranged one by one, among those of Roblox', async () => {
    home(page3);
    await openDialog();
    expect(listed()).toEqual(['Friends', 'Friends are playing', 'New updates', 'Continue']);
    byName('Move New updates down').click();
    const places = ['friends', 'playing', 'continue', 'updates'].map(order);
    expect(places).toEqual([...places].sort((x, y) => x - y));
    expect(new Set(places).size).toBe(4);
    // In every language it is the same row.
    await vi.waitFor(async () => expect((await stored())?.order).toEqual(['Friends', 'rn:playing', 'Continue', 'rn:updates']));
  });

  it('can be left out, and go back to where they were', async () => {
    home(page3);
    await openDialog();
    byName('Show New updates').click();
    expect(off()).toEqual(['updates']);
    byName('Back to Roblox’s order').click();
    expect(off()).toEqual([]);
    expect([order('playing'), order('updates')]).toEqual([1, 3]);
  });
});

describe('rows that something else keeps off the page', () => {
  /** What the style sheet does, as far as it matters here. */
  const styles = () =>
    document.head.insertAdjacentHTML(
      'beforeend',
      '<style>.rn-row-off, .rn[hidden] { display: none !important } [data-gone] { display: none }</style>',
    );
  const own =
    '<section class="rn" id="updates" data-rn-row="rn:updates" hidden style="--rn-place: 3"><h2>New updates</h2></section>';

  it('are not offered in the window, but keep their place for later', async () => {
    styles();
    home(
      `${row('friends', 'Friends (12)')}${row('recommended', 'Recommended For You', '', 'data-gone')}${own}${row('continue', 'Continue')}`,
    );
    await saveRows({ order: ['Friends', 'Recommended For You', 'rn:updates', 'Continue'], hidden: [] });
    await openDialog();
    expect(listed()).toEqual(['Friends', 'Continue']);
    byName('Move Continue up').click();
    expect(listed()).toEqual(['Continue', 'Friends']);
    await vi.waitFor(async () =>
      expect((await stored())?.order).toEqual(['Continue', 'Recommended For You', 'rn:updates', 'Friends']),
    );
  });

  it('keep their switch when it is this window that left them out', async () => {
    styles();
    home();
    await openDialog();
    byName('Show Continue').click();
    byName('Close').click();
    byName('Arrange rows').click();
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You']);
    expect(byName('Show Continue').getAttribute('aria-checked')).toBe('false');
    expect(off()).toEqual(['continue']);
  });

  it('are offered again once they are back, while the window is open', async () => {
    styles();
    home(THREE.replace('id="continue"', 'id="continue" data-gone'));
    await openDialog();
    expect(listed()).toEqual(['Friends', 'Recommended For You']);
    $('#continue').removeAttribute('data-gone');
    drawRow('late', 'Favorites');
    await vi.waitFor(() => expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You', 'Favorites']));
  });
});

describe('the window while another tab changes the arrangement', () => {
  const checked = () => $$('dialog .rn-toggle').map((control) => control.getAttribute('aria-checked'));

  it('follows it, and the keyboard stays on the same button of the same row', async () => {
    home();
    await openDialog();
    byName('Move Friends down').focus();
    await saveRows({ order: ['Recommended For You', 'Continue', 'Friends'], hidden: ['Continue'] });
    expect(listed()).toEqual(['Recommended For You', 'Continue', 'Friends']);
    expect(checked()).toEqual(['true', 'false', 'true']);
    // Friends is last now, so only the other arrow can still be pressed.
    expect(document.activeElement).toBe(byName('Move Friends up'));
    byName('Show Friends').focus();
    await saveRows({ order: [], hidden: [] });
    expect(document.activeElement).toBe(byName('Show Friends'));
    byName('Close').focus();
    await saveRows({ order: ['Continue', 'Friends'], hidden: [] });
    expect(document.activeElement).toBe(byName('Close'));
    expect(listed()).toEqual(['Continue', 'Friends', 'Recommended For You']);
  });

  it('gives the keyboard to the first button left when its row is gone', async () => {
    home();
    await openDialog();
    byName('Show Continue').focus();
    $('#continue').remove();
    await saveRows({ order: [], hidden: ['Friends'] });
    expect(listed()).toEqual(['Friends', 'Recommended For You']);
    expect(document.activeElement).toBe(byName('Move Friends down'));
  });

  /** A storage that answers later, as the one of a browser does, with whatever another tab saves right after. */
  function slow(after: () => Promise<unknown> = async () => undefined) {
    const set = chrome.storage.local.set.bind(chrome.storage.local);
    const waiting: (() => Promise<unknown>)[] = [];
    vi.spyOn(chrome.storage.local, 'set').mockImplementation(
      (values) =>
        new Promise<void>((done) =>
          waiting.push(() =>
            set(values)
              // The other tab is quick enough to save before this tab hears that its own change is done.
              .then(() => waiting.length === 0 && after())
              .then(() => done()),
          ),
        ),
    );
    return async () => {
      await waiting.shift()?.();
      await frame();
    };
  }

  it('does not jump back while what was pressed quickly is still being saved', async () => {
    home();
    await openDialog();
    const arrive = slow();
    byName('Move Friends down').click();
    byName('Move Friends down').click();
    const last = ['Continue', 'Recommended For You', 'Friends'];
    await arrive();
    expect(listed()).toEqual(last);
    byName('Move Friends up').click();
    expect(listed()).toEqual(['Continue', 'Friends', 'Recommended For You']);
    await arrive();
    await arrive();
    expect(listed()).toEqual(['Continue', 'Friends', 'Recommended For You']);
    expect((await stored())?.order).toEqual(['Continue', 'Friends', 'Recommended For You']);
  });

  it('follows another tab that saved while a change made here was on its way', async () => {
    home();
    await openDialog();
    const theirs = { order: [], hidden: ['Continue'] };
    const set = chrome.storage.local.set.bind(chrome.storage.local);
    const arrive = slow(() => set({ rows: theirs }));
    byName('Move Friends down').click();
    await arrive();
    await vi.waitFor(() => expect(checked()).toEqual(['true', 'false', 'true']));
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You']);
  });

  it('waits while a row is carried, and catches up when it is let go where it was', async () => {
    HTMLElement.prototype.setPointerCapture = () => undefined;
    home();
    await openDialog();
    const held = $('dialog .rn-grip');
    held.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, cancelable: true }));
    await saveRows({ order: [], hidden: ['Continue'] });
    expect(checked()).toEqual(['true', 'true', 'true']);
    held.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
    expect(checked()).toEqual(['true', 'false', 'true']);
  });

  it('shows a row with a paid place again once ads are allowed', async () => {
    home(row('friends', 'Friends') + row('ads', 'Standout', '<a href="/games/1/x?isAd=true">x</a>'));
    await saveRows({ order: [], hidden: ['Standout'] });
    const { vault } = await run('homeRows', HOME, {}, {}, ['hideAds']);
    await vi.waitFor(() => expect(off()).toEqual(['ads']));
    await vault.settings.update((saved) => ({ ...saved, hideAds: { on: false } }));
    await vi.waitFor(() => expect(off()).toEqual([]));
  });
});

describe('dragging a row', () => {
  const grip = (index: number) => $$('dialog .rn-grip')[index] as HTMLElement;
  const send = (target: Element, type: string, clientY: number, button = 0) =>
    target.dispatchEvent(new PointerEvent(type, { clientY, button, pointerId: 1, cancelable: true }));

  /** Rows of 60 px with 4 px between them, because happy-dom does not lay anything out. */
  function layOut(): void {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const index = this.matches('.rn-row') ? [...(this.parentElement?.children ?? [])].indexOf(this) : 0;
      return new DOMRect(0, 100 + index * 64, 500, 60);
    });
    HTMLElement.prototype.setPointerCapture = () => undefined;
  }
  const ways = () => $$('dialog .rn-row').map((entry) => entry.style.translate);

  it('makes room while it is carried, and saves when it is let go', async () => {
    home();
    layOut();
    await openDialog();
    const held = grip(0);
    send(held, 'pointerdown', 130);
    send(held, 'pointermove', 150);
    expect(ways()).toEqual(['0 20px', '0 0px', '0 0px']);
    send(held, 'pointermove', 200);
    expect(ways()).toEqual(['0 70px', '0 -64px', '0 0px']);
    expect($$('dialog .rn-lifted')).toHaveLength(1);
    expect(await stored()).toBeUndefined();
    send(held, 'pointerup', 200);
    expect(listed()).toEqual(['Continue', 'Friends', 'Recommended For You']);
    expect(ways()).toEqual(['', '', '']);
    await vi.waitFor(async () => expect((await stored())?.order).toEqual(['Continue', 'Friends', 'Recommended For You']));
  });

  it('works upwards too', async () => {
    home();
    layOut();
    await openDialog();
    const held = grip(2);
    send(held, 'pointerdown', 258);
    send(held, 'pointermove', 120);
    expect(ways()).toEqual(['0 64px', '0 64px', '0 -138px']);
    send(held, 'pointerup', 120);
    expect(listed()).toEqual(['Recommended For You', 'Friends', 'Continue']);
  });

  it('changes nothing when it is called off, put back, or done with another button', async () => {
    home();
    layOut();
    await openDialog();
    send(grip(0), 'pointerdown', 130);
    send(grip(0), 'pointermove', 260);
    send(grip(0), 'pointercancel', 260);
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You']);
    send(grip(0), 'pointerdown', 130);
    send(grip(0), 'pointerup', 130);
    send(grip(0), 'pointerdown', 130, 2);
    expect($$('dialog .rn-lifted')).toHaveLength(0);
    expect(await stored()).toBeUndefined();
  });
});

describe('what the window says about a row', () => {
  it('is its title, the line below it, and some of its pictures', async () => {
    home(
      '<div id="friends"><div data-testid="section-header"><h2>Standout Games (4)</h2><span>Picked for you</span></div>' +
        ['a', 'b', 'c', 'd'].map((name) => `<img src="https://tr.rbxcdn.com/${name}">`).join('') +
        `<img src="data:,x"></div>${row('continue', 'Continue')}`,
    );
    await openDialog();
    const [first, second] = $$('dialog .rn-row');
    expect(textOf(first?.querySelector('strong') as Element)).toBe('Standout Games');
    expect(textOf(first?.querySelector('p') as Element)).toBe('Picked for you');
    expect([...(first?.querySelectorAll('img') ?? [])].map((image) => image.src.slice(-1))).toEqual(['a', 'b', 'c']);
    expect(second?.querySelector('p, img')).toBeNull();
  });

  it('offers the way back only when something was changed', async () => {
    home();
    await openDialog();
    const back = byName<HTMLButtonElement>('Back to Roblox’s order');
    expect(back.disabled).toBe(true);
    byName('Show Friends').click();
    expect(back.disabled).toBe(false);
    expect($$('dialog .rn-left-out')).toHaveLength(1);
    byName('Show Friends').click();
    expect(back.disabled).toBe(true);
    expect($$('dialog .rn-left-out')).toHaveLength(0);
  });
});

describe('arrangeNames', () => {
  it.each([
    [['A', 'B', 'C'], [], ['A', 'B', 'C']],
    [
      ['A', 'B', 'C'],
      ['A', 'B', 'C'],
      ['A', 'B', 'C'],
    ],
    [
      ['A', 'B', 'C'],
      ['A', 'C'],
      ['A', 'B', 'C'],
    ],
    [
      ['A', 'B'],
      ['Gone', 'Away'],
      ['A', 'B'],
    ],
    [[], ['A'], []],
  ])('leaves %j as it is for the order %j', (names, order, expected) => {
    expect(arrangeNames(names, order)).toEqual(expected);
  });

  const lists = fc
    .uniqueArray(fc.string({ minLength: 1, maxLength: 4 }), { minLength: 2, maxLength: 7 })
    .chain((all) => fc.tuple(fc.subarray(all), fc.shuffledSubarray(all)));

  it('keeps a row that is new to the order where Roblox put it', async () => {
    await fc.assert(
      fc.property(lists, ([names, order]) => {
        const result = arrangeNames(names, order);
        expect(result).toHaveLength(names.length);
        names.forEach((name, index) => {
          if (!order.includes(name)) expect(result[index]).toBe(name);
          else expect(order).toContain(result[index]);
        });
      }),
    );
  });

  // rows.ts: `known.includes(name)` looks at the list that `shift` is emptying, so as soon
  // as two rows change places one of them appears twice and another is lost.
  it('always returns every row exactly once', async () => {
    await fc.assert(
      fc.property(lists, ([names, order]) => {
        expect(arrangeNames(names, order).toSorted()).toEqual(names.toSorted());
      }),
      {
        examples: [
          [
            [
              ['A', 'B'],
              ['B', 'A'],
            ],
          ],
        ],
      },
    );
  });

  it('swaps two rows', () => {
    expect(arrangeNames(['A', 'B'], ['B', 'A'])).toEqual(['B', 'A']);
  });
});

describe('arrange Home', () => {
  it('adds one button above the rows and changes nothing else', async () => {
    home();
    const { errors } = await start();
    expect($('#HomeContainer').firstElementChild).toBe($('.rn-arrange'));
    expect(textOf(byName('Arrange rows'))).toBe('Arrange rows');
    expect(styled()).toHaveLength(0);
    expect($$('[style]')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('waits for Home', async () => {
    await run('homeRows', HOME);
    await frame();
    expect($$('.rn-arrange')).toHaveLength(0);
    home();
    await vi.waitFor(() => expect($$('.rn-arrange')).toHaveLength(1));
  });

  it.each([
    ['direct children', (rows: string) => rows],
    ['a list container', (rows: string) => `<div class="place-list-container">${rows}</div>`],
    ['a page wrapper', (rows: string) => `<div data-testid="home-sdui-page"><div>${rows}</div></div>`],
  ])('hides a saved row when the rows are in %s', async (_, wrap) => {
    await saveRows({ order: [], hidden: ['Continue'] });
    home(THREE, wrap);
    await start();
    await vi.waitFor(() => expect(off()).toEqual(['continue']));
    expect(shown()).toEqual(['Friends (12)', 'Recommended For You']);
    expect($('#friends').parentElement?.classList.contains('rn-home-rows')).toBe(true);
    expect($('#continue').parentElement?.children).toHaveLength(wrap('') === '' ? 4 : 3);
  });

  it('only changes styles, and never moves what Roblox made', async () => {
    await saveRows({ order: [], hidden: ['Friends'] });
    home();
    await start();
    await vi.waitFor(() => expect(off()).toEqual(['friends']));
    expect($$('#HomeContainer > div:not(.rn)').map((child) => child.id)).toEqual(['friends', 'continue', 'recommended']);
  });

  it('lists the rows as they stand, without their counts', async () => {
    home();
    await openDialog();
    expect(textOf($('dialog h2'))).toBe('Arrange rows');
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You']);
    expect(byName('Move Friends up').disabled).toBe(true);
    expect(byName('Move Friends down').disabled).toBe(false);
    expect(byName('Move Continue up').disabled).toBe(false);
    expect(byName('Move Recommended For You down').disabled).toBe(true);
    expect(byName('Show Friends').getAttribute('aria-checked')).toBe('true');
  });

  it('hides and shows a row from the dialog, and remembers it', async () => {
    home();
    await openDialog();
    byName('Show Continue').click();
    expect(byName('Show Continue').getAttribute('aria-checked')).toBe('false');
    expect(off()).toEqual(['continue']);
    await vi.waitFor(async () => expect(await stored()).toEqual({ order: [], hidden: ['Continue'] }));
    byName('Show Friends').click();
    expect(off()).toEqual(['friends', 'continue']);
    byName('Show Continue').click();
    expect(off()).toEqual(['friends']);
    await vi.waitFor(async () => expect(await stored()).toEqual({ order: [], hidden: ['Friends'] }));
  });

  it('takes a row that Roblox adds while the window is open into the list', async () => {
    home();
    await openDialog();
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You']);
    drawRow('late', 'Favorites');
    await vi.waitFor(() => expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You', 'Favorites']));
    byName('Close').click();
    drawRow('later', 'Events');
    await frame();
    await frame();
    expect($$('dialog')).toHaveLength(0);
  });

  it('can hide a row with ads for somebody who hides ads anyway', async () => {
    home(row('friends', 'Friends') + row('ads', 'Standout', '<a href="/games/1/x?isAd=true">x</a>'));
    await saveRows({ order: [], hidden: ['Standout'] });
    const first = await start();
    await frame();
    expect(off()).toEqual([]);
    first.stop();
    await run('homeRows', HOME, {}, {}, ['hideAds']);
    await vi.waitFor(() => expect(off()).toEqual(['ads']));
  });

  it('waits calmly while Roblox has taken Home away', async () => {
    home();
    const { errors } = await start();
    $('#HomeContainer').remove();
    await saveRows({ order: [], hidden: ['Friends'] });
    await frame();
    await frame();
    expect(off()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('shows the saved switches', async () => {
    await saveRows({ order: [], hidden: ['Friends'] });
    home();
    await openDialog();
    expect(byName('Show Friends').getAttribute('aria-checked')).toBe('false');
    expect(byName('Show Continue').getAttribute('aria-checked')).toBe('true');
  });

  it('never hides a row with ads, also when it is saved as hidden', async () => {
    await saveRows({ order: [], hidden: ['Sponsored', 'Picks', 'Continue'] });
    home(
      THREE +
        row('sponsored', 'Sponsored', '', 'data-testid="sponsored-sort"') +
        row('picks', 'Picks', '<div class="native-ad"></div>'),
    );
    await openDialog();
    expect(off()).toEqual(['continue']);
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You', 'Sponsored', 'Picks']);
    expect(() => byName('Show Sponsored')).toThrow();
    expect(() => byName('Show Picks')).toThrow();
    const notes = $$('dialog .rn-row').map((item) => textOf(item.querySelector('p')));
    const paid = 'Has ads in it, so it can move but not be hidden.';
    expect(notes).toEqual(['', '', '', paid, paid]);
    byName('Move Sponsored up').click();
    expect(listed()).toEqual(['Friends', 'Continue', 'Sponsored', 'Recommended For You', 'Picks']);
    await vi.waitFor(async () => expect((await stored())?.order).toEqual(listed()));
    expect($('#sponsored').classList.contains('rn-row-off')).toBe(false);
    expect($('#picks').classList.contains('rn-row-off')).toBe(false);
  });

  it('moves a row in the list and saves the new order', async () => {
    home();
    await openDialog();
    byName('Move Continue up').click();
    expect(listed()).toEqual(['Continue', 'Friends', 'Recommended For You']);
    await vi.waitFor(async () =>
      expect(await stored()).toEqual({ order: ['Continue', 'Friends', 'Recommended For You'], hidden: [] }),
    );
    byName('Move Friends down').click();
    expect(listed()).toEqual(['Continue', 'Recommended For You', 'Friends']);
    await vi.waitFor(async () => expect((await stored())?.order).toEqual(['Continue', 'Recommended For You', 'Friends']));
  });

  it('keeps the keyboard on the row that was moved', async () => {
    home(THREE + row('favorites', 'Favorites'));
    await openDialog();
    const focused = () => document.activeElement?.getAttribute('aria-label');
    byName('Move Friends down').click();
    expect(focused()).toBe('Move Friends down');
    byName('Move Favorites up').click();
    expect(focused()).toBe('Move Favorites up');
    // At the ends the same arrow is off, so the other one takes over.
    byName('Move Friends up').click();
    expect(focused()).toBe('Move Friends down');
    byName('Move Favorites down').click();
    expect(focused()).toBe('Move Favorites up');
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You', 'Favorites']);
  });

  // The three below fail because of arrangeNames (see above).
  it('shows the rows on the page in the order that was chosen', async () => {
    home();
    await openDialog();
    byName('Move Continue up').click();
    expect(shown()).toEqual(['Continue', 'Friends (12)', 'Recommended For You']);
  });

  it('applies a saved order when the page loads', async () => {
    await saveRows({ order: ['Recommended For You', 'Continue', 'Friends'], hidden: [] });
    home();
    await start();
    await vi.waitFor(() => expect($$('.rn-home-rows')).toHaveLength(1));
    expect(shown()).toEqual(['Recommended For You', 'Continue', 'Friends (12)']);
  });

  it('lists the rows in the saved order when the dialog is opened again', async () => {
    await saveRows({ order: ['Continue', 'Friends', 'Recommended For You'], hidden: [] });
    home();
    await openDialog();
    expect(listed()).toEqual(['Continue', 'Friends', 'Recommended For You']);
  });

  it.each([
    ['rows that are not there today', ['Gone', 'Away']],
    ['the order that Roblox has anyway', ['Friends', 'Continue', 'Recommended For You']],
    ['one row only', ['Continue']],
  ])('keeps the page as it is for a saved order of %s', async (_, order) => {
    await saveRows({ order, hidden: [] });
    home();
    await start();
    await vi.waitFor(() => expect($$('.rn-home-rows')).toHaveLength(1));
    expect(shown()).toEqual(['Friends (12)', 'Continue', 'Recommended For You']);
    expect(off()).toEqual([]);
  });

  it('goes back to the order of Roblox and shows every row again', async () => {
    await saveRows({ order: ['Continue', 'Friends'], hidden: ['Friends'] });
    home();
    await openDialog();
    byName('Move Recommended For You up').click();
    byName('Back to Roblox’s order').click();
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You']);
    expect(byName('Show Friends').getAttribute('aria-checked')).toBe('true');
    expect(styled()).toHaveLength(0);
    expect($$('#HomeContainer > div').filter((child) => (child as HTMLElement).style.order)).toHaveLength(0);
    await vi.waitFor(async () => expect(await stored()).toEqual({ order: [], hidden: [] }));
  });

  it('hides a saved row that Roblox adds while the page is scrolled', async () => {
    await saveRows({ order: [], hidden: ['Favorites'] });
    home();
    await start();
    drawRow('favorites', 'Favorites (3)');
    drawRow('more', 'More');
    await vi.waitFor(() => expect(off()).toEqual(['favorites']));
    expect(shown()).toEqual(['Friends (12)', 'Continue', 'Recommended For You', 'More']);
  });

  it('follows what another tab saves', async () => {
    home();
    await start();
    await saveRows({ order: [], hidden: ['Friends'] });
    await saveRows({ order: [], hidden: ['Continue'] });
    await vi.waitFor(() => expect(off()).toEqual(['continue']));
    await saveRows({ order: [], hidden: [] });
    await vi.waitFor(() => expect(styled()).toHaveLength(0));
  });

  it.each([
    ['text', 'nonsense'],
    ['a half', { order: ['Continue'] }],
  ])('ignores a damaged saved value: %s', async (_, value) => {
    await saveRows(value);
    home();
    const { errors } = await start();
    expect(styled()).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('keeps hostile titles as text', async () => {
    const title = '<img src=x onerror=alert(1)>';
    home(THREE + row('bad', '&lt;img src=x onerror=alert(1)&gt;'));
    await openDialog();
    expect(listed().at(-1)).toBe(title);
    expect(byName(`Show ${title}`)).toBeDefined();
    expect($$('dialog img')).toHaveLength(0);
  });

  it('removes its button, its dialog and its styles when turned off', async () => {
    await saveRows({ order: [], hidden: ['Continue'] });
    home();
    await openDialog();
    expect(off()).toEqual(['continue']);
    await saveElsewhere({ settings: { homeRows: { on: false } } });
    expect($$('.rn-arrange')).toHaveLength(0);
    expect($$('dialog')).toHaveLength(0);
    expect(styled()).toHaveLength(0);
    expect($$<HTMLElement>('#HomeContainer > div').map((child) => child.style.order)).toEqual(['', '', '']);
    await saveRows({ order: [], hidden: ['Friends'] });
    await frame();
    expect(styled()).toHaveLength(0);
  });

  it('applies nothing when it ends before the next frame', async () => {
    home();
    const { stop } = await start();
    void saveRows({ order: [], hidden: ['Friends'] });
    stop();
    await frame();
    expect(styled()).toHaveLength(0);
  });

  it('puts its button back when Roblox draws Home again', async () => {
    home();
    await start();
    redrawHome();
    await vi.waitFor(() => expect($('#HomeContainer').firstElementChild?.classList.contains('rn-arrange')).toBe(true));
    expect($$('.rn-arrange')).toHaveLength(1);
  });

  // rows.ts: `home` is looked up once. After Roblox replaces #HomeContainer the old element,
  // which is no longer in the page, is the one that gets arranged and listed.
  it('arranges the rows again after Roblox draws Home again', async () => {
    await saveRows({ order: [], hidden: ['Continue'] });
    home();
    await start();
    await vi.waitFor(() => expect(off()).toEqual(['continue']));
    redrawHome();
    await frame();
    await frame();
    expect(off()).toEqual(['continue']);
  });
});

describe('a row that Roblox split in two', () => {
  const FIRST = row('first', 'Recommended For You');
  const REST = row('rest', 'Recommended For You');
  const BELOW = '<div class="rn" id="below"></div>';
  const SPLIT = [row('friends', 'Friends (12)'), FIRST, BELOW, row('continue', 'Continue'), REST].join('');
  const order = (id: string) => Number($(`#${id}`).style.order);
  const again = () => $$('.rn-row-again').map((part) => part.id);

  /** What a person sees from top to bottom: by order, and then as it is in the page. */
  const seen = () =>
    $$('#HomeContainer > div:not(.rn-arrange)')
      .filter((part) => !part.classList.contains('rn-row-off'))
      .sort((a, b) => Number(a.style.order) - Number(b.style.order))
      .map((part) => part.id);

  it('is put together in the place of the rest, with one title, without anything being saved', async () => {
    home(SPLIT);
    await start();
    await vi.waitFor(() => expect($$('.rn-home-rows')).toHaveLength(1));
    expect(seen()).toEqual(['friends', 'continue', 'first', 'below', 'rest']);
    expect(order('first')).toBe(order('rest'));
    expect(order('below')).toBe(order('rest'));
    // The class takes away the title, so only the first part keeps it.
    expect(again()).toEqual(['rest']);
    expect(off()).toEqual([]);
  });

  it('is listed once, and hidden and shown as one', async () => {
    home(SPLIT);
    await openDialog();
    expect(listed()).toEqual(['Friends', 'Continue', 'Recommended For You']);
    byName('Show Recommended For You').click();
    expect(off().toSorted()).toEqual(['first', 'rest']);
    byName('Show Recommended For You').click();
    expect(off()).toEqual([]);
  });

  it('moves as one in an order that was saved before', async () => {
    await saveRows({ order: ['Recommended For You', 'Friends', 'Continue'], hidden: [] });
    home(SPLIT);
    await start();
    await vi.waitFor(() => expect(seen()).toEqual(['first', 'below', 'rest', 'friends', 'continue']));
  });

  it('is put together when the rest arrives later', async () => {
    home(row('first', 'Recommended For You') + row('continue', 'Continue'));
    await start();
    expect(styled()).toHaveLength(0);
    drawRow('rest', 'Recommended For You');
    await vi.waitFor(() => expect(again()).toEqual(['rest']));
    expect(seen()).toEqual(['continue', 'first', 'rest']);
  });

  it('is as Roblox drew it again when turned off', async () => {
    home(SPLIT);
    await start();
    await vi.waitFor(() => expect(again()).toEqual(['rest']));
    await saveElsewhere({ settings: { homeRows: { on: false } } });
    expect(styled()).toHaveLength(0);
    expect(again()).toEqual([]);
    expect($$<HTMLElement>('#HomeContainer > div').filter((part) => part.style.order)).toEqual([]);
  });
});
