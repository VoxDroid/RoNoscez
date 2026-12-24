import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, choose, page, run, textOf } from '../../../support/feature.ts';

const PRODUCTS = 'apis /developer-products/v2/universes/10/developerproducts';
const HTML = `
  <div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20" data-place-name="Game"></div>
  <div id="store" class="tab-pane"><p>Roblox</p></div>`;
const product = (ProductId: number, DisplayName: string, PriceInRobux: number) => ({
  ProductId,
  DisplayName,
  PriceInRobux,
  IsForSale: true,
});
const THREE = [product(1, 'Coins', 50), product(2, 'Boost', 900), product(3, 'Apple', 5)];
const rows = () => $$('dialog article').map((row) => textOf($('strong', row)));

async function open(answer: unknown) {
  page(HTML);
  return run('developerProducts', 'https://www.roblox.com/games/20/Game', { [PRODUCTS]: answer });
}

describe('products sold inside', () => {
  it('sums them up at the end of the store, and lists them', async () => {
    const { errors } = await open({ developerProducts: THREE });
    await vi.waitFor(() => expect($$('.rn-products .rn-fact')).toHaveLength(2));
    expect($$('.rn-products .rn-fact').map(textOf)).toEqual(['CheapestRobux 5', 'Most expensiveRobux 900']);
    expect($$('.rn-products .rn-fact').map((fact) => fact.title)).toEqual(['Apple', 'Boost']);
    expect(textOf($('.rn-products .rn-panel-detail'))).toBe('3');
    expect($('#store').lastElementChild).toBe($('.rn-products'));

    byName('See all').click();
    expect(rows()).toEqual(['Apple', 'Coins', 'Boost']);
    choose('Sort', 'dearest', $('dialog'));
    expect(rows()).toEqual(['Boost', 'Coins', 'Apple']);
    choose('Sort', 'name', $('dialog'));
    expect(rows()).toEqual(['Apple', 'Boost', 'Coins']);
    const search = byName<HTMLInputElement>('Search products', $('dialog'));
    search.value = 'O';
    search.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(rows()).toEqual(['Boost', 'Coins']));
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing matches your search.'));
    expect(errors).toEqual([]);
  });

  it('says when there is nothing', async () => {
    await open({ developerProducts: [] });
    await vi.waitFor(() => expect(textOf($('.rn-products .rn-empty'))).toBe('Nothing is for sale inside this experience.'));
  });

  it('says when there are more than it read', async () => {
    let page = 0;
    await open(() => ({ developerProducts: [product(++page, 'x', 5)], nextPageCursor: `c${page}` }));
    await vi.waitFor(() => expect(textOf($('.rn-products .rn-panel-detail'))).toBe('10+'));
  });
});
