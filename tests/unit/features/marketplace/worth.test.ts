import { afterEach, describe, expect, it, vi } from 'vitest';
import { setRate } from '../../../../src/core/worth.ts';
import { robux } from '../../../../src/ui/robux.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';
import { pause, saveElsewhere } from './fixtures.ts';

const ITEM = 'https://www.roblox.com/catalog/100/Fine-Hat';
const price = (amount: string) =>
  `<div class="price-row-container"><span class="icon-robux-16x16"></span><span class="text-robux-lg">${amount}</span></div>`;
/** An empty one is nothing to see. */
const worths = () => $$('.rn-worth').map(textOf).filter(Boolean);

async function open(rate: string, html = price('1,000')) {
  page(html);
  const running = await run('realMoney', ITEM, {}, { rate });
  await pause(5);
  return running;
}

// The rate is kept in the module, and the tests of other files run in the same one.
afterEach(() => setRate(''));

describe('what Robux are in real money', () => {
  it('stands after the price that Roblox shows, and asks nobody', async () => {
    const { roblox, errors } = await open('$9.99');
    expect(textOf($('.text-robux-lg + .rn-worth'))).toBe('≈ $9.99');
    expect($('.rn-worth').title).toBe('At the price you set in the settings of RoNoscez');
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
