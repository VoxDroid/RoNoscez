import { describe, expect, it, vi } from 'vitest';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';

const offer = (value: string, kind = 'trade-list-detail-offer') =>
  `<div class="${kind}"><span class="robux-line-value">50</span><span class="robux-line-value">${value}</span></div>`;
const line = () => $('.rn-trade');

async function open(give: string, get: string, kind?: string) {
  page(`<div id="both">${offer(give, kind)}${offer(get, kind)}</div>`);
  const running = await run('tradeBalance', 'https://www.roblox.com/trades');
  await vi.waitFor(() => line());
  return running;
}

describe('trade balance', () => {
  it.each([
    ['1,000', '1,250', 'You get 250 more (25%)', '2', 'rn-good'],
    ['1,466', '315', 'You get 1,151 less (78.5%)', '0', 'rn-bad'],
    ['1,000', '1.000', 'Both sides are worth the same', '1', null],
    ['0', '70', 'You get 70 more', '2', 'rn-good'],
  ])('for %s you get %s', async (give, get, text, eye, color) => {
    await open(give, get);
    expect(textOf(line())).toBe(text);
    expect($('.rn-eye', line()).getAttribute('data-open')).toBe(eye);
    expect($('strong', line()).getAttribute('class')).toBe(color);
    expect($('#both').firstElementChild).toBe(line());
    expect($$('.rn-trade')).toHaveLength(1);
  });

  it('follows an offer that is being made', async () => {
    const { stop } = await open('100', '0', 'trade-request-window-offer');
    const get = () => $$('.robux-line-value')[3] as HTMLElement;
    get().textContent = '300';
    await vi.waitFor(() => expect(textOf(line())).toBe('You get 200 more (200%)'));
    const strip = line();
    stop();
    get().textContent = '100';
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(textOf(strip)).toBe('You get 200 more (200%)');
    expect($$('.rn')).toHaveLength(0);
  });

  it('says nothing about numbers that are not there or rounded', async () => {
    await open('1K+', '300');
    expect(line().hidden).toBe(true);
    expect(textOf(line())).toBe('');
    $$('.robux-line-value')[1]?.replaceWith('');
    $$('.robux-line-value')[0]?.remove();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(line().hidden).toBe(true);
  });

  it('waits for the second offer', async () => {
    page(`<div id="both">${offer('100')}</div>`);
    await run('tradeBalance', 'https://www.roblox.com/trades');
    await vi.waitFor(() => expect(line().hidden).toBe(true));
    $('#both').insertAdjacentHTML('beforeend', offer('150'));
    await vi.waitFor(() => expect(textOf(line())).toBe('You get 50 more (50%)'));
  });
});
