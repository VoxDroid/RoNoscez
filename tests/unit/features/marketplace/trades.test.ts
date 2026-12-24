import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { worthOf } from '../../../../src/features/marketplace/trades.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';

const write = (value: number) => value.toLocaleString('en-US');
/** An offer as Roblox draws it: its total counts all Robux, the line above says what is left of them. */
function offer(items: number[], robux = 0, kind = 'trade-list-detail-offer'): string {
  const total = items.reduce((sum, price) => sum + price, 0) + robux;
  const left = robux - Math.ceil(0.3 * robux);
  return `<div class="${kind}">
    ${items.map((price) => `<span class="text-robux-tile">${write(price)}</span>`).join('')}<span class="text-robux-tile"></span>
    ${robux ? `<div class="robux-line"><span class="text-label robux-line-value">${write(left)}</span></div>` : ''}
    <div class="robux-line"><span class="text-robux-lg robux-line-value">${write(total)}</span></div></div>`;
}
const one = (html: string): Element => {
  document.body.innerHTML = '';
  page(html);
  return document.body.firstElementChild as Element;
};
const line = () => $('.rn-trade');
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(give: string, get: string) {
  page(`<div id="both">${give}${get}</div>`);
  const running = await run('tradeBalance', 'https://www.roblox.com/trades');
  await vi.waitFor(() => line());
  return running;
}

describe('worthOf', () => {
  it('knows for every offer what it costs and what arrives', async () => {
    await fc.assert(
      fc.property(fc.array(fc.nat(5_000_000), { maxLength: 4 }), fc.nat(1_000_000), (items, robux) => {
        const sum = items.reduce((total, price) => total + price, 0);
        expect(worthOf(one(offer(items, robux)))).toEqual({ given: sum + robux, received: sum + robux - Math.ceil(0.3 * robux) });
      }),
      { numRuns: 100 },
    );
  });

  it.each(['1.466', '1,466', '1 466', '1\u00a0466', '1\u202f466'])('reads %s', (text) => {
    expect(worthOf(one(`<div><b class="text-robux-lg robux-line-value">${text}</b></div>`))?.given).toBe(1466);
  });

  it.each(['', '1.4K', '1M+', '-5', 'x'])('does not guess at "%s"', (text) => {
    expect(worthOf(one(`<div><b class="text-robux-lg robux-line-value">${text}</b></div>`))).toBeNull();
  });

  it('says nothing when the numbers do not add up, or there are none', () => {
    const wrong = '<b class="robux-line-value">650</b><b class="text-robux-lg robux-line-value">1,000</b>';
    expect(worthOf(one(`<div>${wrong}</div>`))).toBeNull();
    expect(worthOf(one('<div></div>'))).toBeNull();
    expect(worthOf(one('<div><b class="robux-line-value">650</b></div>'))).toBeNull();
  });

  it('does not take the lines of another extension for the total', () => {
    const element = one(offer([500], 100));
    element.insertAdjacentHTML(
      'beforeend',
      '<b class="robux-line-value">3.2 / 5.0</b><b class="text-robux-lg robux-line-value">9,999</b>',
    );
    expect(worthOf(element)).toEqual({ given: 600, received: 570 });
  });
});

describe('trade balance', () => {
  it.each([
    [1000, 1250, 'You get 250 more (25%)', '2', 'rn-good'],
    [1466, 315, 'You get 1,151 less (78.5%)', '0', 'rn-bad'],
    [1000, 1000, 'Both sides are worth the same', '1', null],
    [0, 70, 'You get 70 more', '2', 'rn-good'],
  ])('for %s you get %s', async (give, get, text, eye, color) => {
    await open(offer([give]), offer([get]));
    expect(textOf(line())).toBe(text);
    expect($('.rn-eye', line()).getAttribute('data-open')).toBe(eye);
    expect($('strong', line()).getAttribute('class')).toBe(color);
    expect($('#both').firstElementChild).toBe(line());
    expect($$('.rn-trade')).toHaveLength(1);
  });

  it('takes off what Roblox keeps of the Robux you get, and only of those', async () => {
    // Roblox shows 1,000 and 1,400 here, which looks like a win.
    await open(offer([1000]), offer([], 1400));
    expect(textOf(line())).toBe('You get 20 less (2%)Without the 420 Robux that Roblox keeps');
    document.body.innerHTML = '';
    await open(offer([], 1000), offer([1000]));
    expect(textOf(line())).toBe('Both sides are worth the same');
  });

  it('follows an offer that is being made', async () => {
    const { stop } = await open(offer([100], 0, 'trade-request-window-offer'), offer([0], 0, 'trade-request-window-offer'));
    const get = () => $$('.text-robux-lg')[1] as HTMLElement;
    get().textContent = '300';
    await vi.waitFor(() => expect(textOf(line())).toBe('You get 200 more (200%)'));
    const strip = line();
    stop();
    get().textContent = '100';
    await settle();
    expect(textOf(strip)).toBe('You get 200 more (200%)');
    expect($$('.rn')).toHaveLength(0);
  });

  it('says nothing while a number is missing', async () => {
    await open(offer([100]), offer([300]));
    ($$('.text-robux-lg')[1] as HTMLElement).textContent = '1K+';
    await vi.waitFor(() => expect(line().hidden).toBe(true));
    $$('.text-robux-lg')[0]?.remove();
    await settle();
    expect(line().hidden).toBe(true);
  });

  it('waits for the second offer', async () => {
    page(`<div id="both">${offer([100])}</div>`);
    await run('tradeBalance', 'https://www.roblox.com/trades');
    await vi.waitFor(() => expect(line().hidden).toBe(true));
    $('#both').insertAdjacentHTML('beforeend', offer([150]));
    await vi.waitFor(() => expect(textOf(line())).toBe('You get 50 more (50%)'));
  });
});
