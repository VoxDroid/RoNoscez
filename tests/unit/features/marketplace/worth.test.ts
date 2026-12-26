import { afterEach, describe, expect, it, vi } from 'vitest';
import { Cell } from '../../../../src/core/vault.ts';
import { setWorth } from '../../../../src/core/worth.ts';
import { robux } from '../../../../src/ui/robux.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { pause, saveElsewhere } from './fixtures.ts';

const ITEM = 'https://www.roblox.com/catalog/100/Fine-Hat';
const price = (amount: string) =>
  `<div class="price-row-container"><span class="icon-robux-16x16"></span><span class="text-robux-lg">${amount}</span></div>`;
/** An empty one is nothing to see. */
const worths = () => $$('.rn-worth').map(textOf).filter(Boolean);

async function open(rate: string, html = price('1,000')) {
  page(html);
  // Nothing that has to be asked, unless a test is about that.
  await chrome.storage.local.set({ price: { at: Date.now(), price: null } });
  const running = await run('realMoney', ITEM, {}, { rate });
  await pause(5);
  return running;
}

// The rate is kept in the module, and the tests of other files run in the same one.
afterEach(() => setWorth(null));

describe('what Robux are in real money', () => {
  it('stands after the price that Roblox shows, and asks nobody', async () => {
    const { roblox, errors } = await open('$9.99');
    expect(textOf($('.text-robux-lg + .rn-worth'))).toBe('≈ $9.99');
    expect($('.rn-worth').title).toBe('≈ $9.99\nAt the price you set in the settings of RoNoscez');
    expect(worths()).toHaveLength(1);
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('also comes to a price that Roblox draws later', async () => {
    await open('₱699', '');
    page(price('250'));
    await vi.waitFor(() => expect(worths()).toEqual(['≈ ₱174.75']));
  });

  it.each([
    ['a card of an item', '<div class="item-card-price"><span class="text-robux-tile">2,000,000</span></div>', '≈ $20K'],
    ['a pass', '<div class="store-card-price"><span class="text-robux">150</span></div>', '≈ $1.50'],
    ['a reseller', '<div class="reseller-price-container"><span class="text-robux">2,000,000</span></div>', '≈ $20,000.00'],
  ])('stands next to the price of %s too', async (_, html, cost) => {
    await open('$10', html);
    expect(worths()).toEqual([cost]);
    if (cost.endsWith('K')) expect($('.rn-worth').title).toContain('≈ $20,000.00\n');
  });

  it.each([
    ['the price is rounded', '$10', price('1.2K')],
    ['the price is in words', '$10', price('Free')],
    ['the price is nothing', '$10', price('0')],
    ['nobody said what Robux cost', '', price('1,000')],
    ['what they said has no amount', 'cheap', price('1,000')],
    ['there is a large number elsewhere', '$10', '<span class="text-robux-lg">1,000</span>'],
  ])('is not there when %s', async (_, rate, html) => {
    const { errors } = await open(rate, html);
    expect(worths()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('is in every amount of ours too, in words and as a hint', async () => {
    await open('$10', '');
    const amount = robux(2500);
    expect(textOf(amount)).toBe('Robux 2,500≈ $25.00');
    expect(amount.title).toBe('2,500 Robux\n≈ $25.00');
    // Where there is little room, only the hint says it.
    const small = robux(2_500_000, true);
    expect(textOf(small)).toBe('Robux 2.5M');
    expect(small.title).toBe('2,500,000 Robux\n≈ $25,000.00');
    expect(robux(0).title).toBe('0 Robux');
  });

  it('is gone from everything when turned off', async () => {
    const { errors } = await open('$10');
    await saveElsewhere({ settings: { realMoney: { on: false, rate: '$10' } } });
    expect($$('.rn-worth')).toEqual([]);
    expect(textOf(robux(1000))).toBe('Robux 1,000');
    expect(robux(1000).title).toBe('1,000 Robux');
    expect(errors).toEqual([]);
  });

  it('follows another price that is set in another tab', async () => {
    await open('$10');
    await saveElsewhere({ settings: { realMoney: { on: true, rate: '€5' } } });
    await vi.waitFor(() => expect(worths()).toEqual(['≈ €5.00']));
    await saveElsewhere({ settings: { realMoney: { on: true } } });
    await pause(5);
    expect(worths()).toEqual([]);
    expect(textOf(robux(1000))).toBe('Robux 1,000');
  });

  it('follows a price that Roblox changes, and says nothing while it is not exact', async () => {
    await open('$10');
    const shown = $('.text-robux-lg');
    shown.textContent = '2,500';
    await pause();
    expect(worths()).toEqual(['≈ $25.00']);
    (shown.firstChild as Text).data = '1.2K';
    await pause();
    expect(worths()).toEqual([]);
    shown.textContent = '500';
    await pause();
    expect(worths()).toEqual(['≈ $5.00']);
  });

  it('leaves the price alone once turned off', async () => {
    await open('$10');
    const ours = $('.rn-worth');
    await saveElsewhere({ settings: { realMoney: { on: false } } });
    $('.text-robux-lg').textContent = '2,500';
    await pause();
    expect(ours.textContent).toBe('≈ $10.00');
    expect($$('.rn-worth')).toEqual([]);
  });

  it('writes every amount of ours again when the rate changes, and when it is turned off', async () => {
    await open('$10', '');
    page('<div id="ours"></div>');
    $('#ours').append(robux(2500), robux(2_500_000, true));
    const written = () => $$('#ours .rn-robux').map((amount) => [textOf(amount), amount.title]);
    await saveElsewhere({ settings: { realMoney: { on: true, rate: '€5' } } });
    await vi.waitFor(() =>
      expect(written()).toEqual([
        ['Robux 2,500≈ €12.50', '2,500 Robux\n≈ €12.50'],
        ['Robux 2.5M', '2,500,000 Robux\n≈ €12,500.00'],
      ]),
    );
    expect($$('#ours svg')).toHaveLength(2);
    await saveElsewhere({ settings: { realMoney: { on: false } } });
    expect(written()).toEqual([
      ['Robux 2,500', '2,500 Robux'],
      ['Robux 2.5M', '2,500,000 Robux'],
    ]);
  });
});

describe('at the price of Roblox', () => {
  const PAGE = 'www /upgrades/robux';
  const DAY = 24 * 60 * 60_000;
  const packs = (units: string, robuxAmount = '1000') =>
    JSON.stringify({ sections: [{ products: [{ robuxAmount, price: { amount: { currencyCode: 'PHP', units, nanos: 0 } } }] }] });
  const holder = (units = '680') =>
    `<div id="robux-redesign-page" data-buy-robux-page="${packs(units).replaceAll('"', '&quot;')}"></div>`;
  const answer = () => new Response(`<html><body>${holder()}</body></html>`);
  const saved = async () => (await chrome.storage.local.get('price'))['price'] as { at: number; price: unknown };
  const PESOS = { code: 'PHP', robux: 1000, amount: 680 };

  async function look(route: unknown = answer, html = price('1,000'), options: Record<string, string> = {}) {
    page(html);
    const running = await run('realMoney', ITEM, { [PAGE]: route }, options);
    await pause(20);
    return { ...running, asked: () => running.roblox.to(PAGE).length };
  }

  it('is looked up once a day, and says where it comes from', async () => {
    const { asked, errors } = await look();
    await vi.waitFor(() => expect(worths()).toEqual(['≈ ₱680.00']));
    expect($('.rn-worth').title).toBe('≈ ₱680.00\nRoblox asks ₱680.00 for 1,000 Robux');
    expect(asked()).toBe(1);
    expect((await saved()).price).toEqual(PESOS);
    expect(Math.abs((await saved()).at - Date.now())).toBeLessThan(5000);
    expect((await look()).asked()).toBe(0);
    expect(worths().at(-1)).toBe('≈ ₱680.00');
    expect(errors).toEqual([]);
  });

  it('is asked again the next day, and the old one is good until then', async () => {
    await chrome.storage.local.set({ price: { at: Date.now() - DAY, price: { ...PESOS, amount: 500 } } });
    let late: () => void = () => undefined;
    const { asked } = await look(() => new Promise((resolve) => (late = () => resolve(answer()))));
    expect(worths()).toEqual(['≈ ₱500.00']);
    expect(asked()).toBe(1);
    late();
    await vi.waitFor(() => expect(worths()).toEqual(['≈ ₱680.00']));
  });

  it.each([
    ['Roblox is busy', () => status(400)],
    ['the page sells nothing', () => new Response('<html></html>')],
  ])('keeps what it knows when %s, and waits an hour', async (_, route) => {
    await chrome.storage.local.set({ price: { at: Date.now() - DAY, price: PESOS } });
    const { errors } = await look(route);
    expect(worths()).toEqual(['≈ ₱680.00']);
    const { at } = await saved();
    expect(Math.round((Date.now() - at) / 3_600_000)).toBe(23);
    expect((await look(route)).asked()).toBe(0);
    expect(errors).toEqual([]);
  });

  it('can be in another currency', async () => {
    await look(answer, price('1,000'), { currency: 'USD' });
    await vi.waitFor(() => expect(worths()[0]).toMatch(/^≈ \$\d+\.\d\d$/));
  });

  it('is not asked for when somebody wrote down their own', async () => {
    const { asked } = await look(answer, price('1,000'), { rate: '$10' });
    expect(asked()).toBe(0);
    expect(worths()).toEqual(['≈ $10.00']);
  });

  it.each([
    ['a chosen currency needs nothing from Roblox', { rate: '10', currency: 'USD' }, 0, '≈ $10.00'],
    ['without one the currency of Roblox is asked for', { rate: '10' }, 1, '≈ ₱10.00'],
  ])('writes a bare number in money: %s', async (_, options, times, text) => {
    const { asked } = await look(answer, price('1,000'), options);
    await vi.waitFor(() => expect(worths()).toEqual([text]));
    expect(asked()).toBe(times);
  });

  it('is read from the page that sells Robux when that is open', async () => {
    await chrome.storage.local.set({ price: { at: Date.now(), price: PESOS } });
    const { asked } = await look(answer, holder('700') + price('1,000'));
    await vi.waitFor(() => expect(worths()).toEqual(['≈ ₱700.00']));
    expect(asked()).toBe(0);
  });

  it('is not asked for in a private window, where it could not be kept', async () => {
    const frozen = vi.spyOn(Cell.prototype, 'frozen', 'get').mockReturnValue(true);
    const { asked } = await look();
    expect(asked()).toBe(0);
    expect(worths()).toEqual([]);
    frozen.mockRestore();
  });

  it('does nothing more when it is turned off right away', async () => {
    page(price('1,000'));
    const running = await run('realMoney', ITEM, { [PAGE]: answer });
    running.stop();
    await pause(20);
    expect($$('.rn-worth')).toEqual([]);
    expect(running.errors).toEqual([]);
  });
});
