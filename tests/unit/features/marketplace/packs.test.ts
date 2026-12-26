import { describe, expect, it, vi } from 'vitest';
import { $$, page, run, textOf } from '../../../support/feature.ts';
import { pause } from './fixtures.ts';

const SHOP = 'https://www.roblox.com/upgrades/robux';

const pack = (productId: string, robuxAmount: string, units: string, nanos = 0, currencyCode = 'USD') => ({
  productId,
  robuxAmount,
  price: { amount: { currencyCode, units, nanos } },
});
const row = (id: string, inside = '<div class="robux-amount-item">1</div>', price = '<span class="robux-price-tag">$</span>') =>
  `<div data-product-id="${id}">${inside}${price}</div>`;
const shop = (products: object[], rows: string) => {
  page('<div id="shop"></div>');
  const holder = document.getElementById('shop') as HTMLElement;
  holder.setAttribute('data-buy-robux-page', JSON.stringify({ sections: [{ products }] }));
  holder.innerHTML = rows;
};
const said = () => $$('[data-product-id]').map((entry) => textOf(entry.querySelector('.rn-per-thousand')));

describe('packs of Robux', () => {
  it('say what a thousand cost in each, and which has them for the least, without asking anybody', async () => {
    shop([pack('1', '11000', '99', 990_000_000), pack('2', '500', '4', 990_000_000)], row('1') + row('2'));
    const { roblox, errors } = await run('robuxPacks', SHOP);
    await vi.waitFor(() => expect(said()).toEqual(['$9.09 for each 1,000 · lowest price', '$9.98 for each 1,000']));
    expect($$('.rn-best')).toHaveLength(1);
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('says nothing about something that is not in the list, has no price or no room', async () => {
    shop([pack('1', '1000', '10')], row('1', '') + row('7') + row('1', '<div class="robux-amount-item"></div>', '') + row('1'));
    await run('robuxPacks', SHOP);
    // Of one pack alone, nobody has to be told that it is the best.
    await vi.waitFor(() => expect(said()).toEqual(['', '', '', '$10.00 for each 1,000']));
    expect($$('.rn-best')).toEqual([]);
  });

  it('stays away when the list cannot be read, and goes when it is turned off', async () => {
    shop([], row('1'));
    await run('robuxPacks', SHOP);
    await pause(10);
    expect(said()).toEqual(['']);
    shop([pack('1', '1000', '10')], row('1'));
    const { stop } = await run('robuxPacks', SHOP);
    await vi.waitFor(() => expect(said()).toEqual(['$10.00 for each 1,000']));
    stop();
    expect(said()).toEqual(['']);
  });
});
