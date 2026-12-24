import { describe, expect, it, vi } from 'vitest';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';

const PAGE = '<div id="asset-resale-data-container"></div>';
const BUNDLES = 'catalog /v1/assets/100/bundles';

describe('bundles of an item', () => {
  it('shows what an item is part of', async () => {
    page(PAGE);
    const { errors } = await run('itemBundles', 'https://www.roblox.com/catalog/100/x', {
      [BUNDLES]: { data: [{ id: 5, name: 'Knight' }], nextPageCursor: null },
    });
    await vi.waitFor(() => expect($$('.rn-item-bundles .rn-tile').map(textOf)).toEqual(['Knight']));
    expect($('.rn-tile').getAttribute('href')).toBe('/bundles/5');
    expect(errors).toEqual([]);
  });

  it('says nothing when there are none', async () => {
    page(PAGE);
    const { roblox } = await run('itemBundles', 'https://www.roblox.com/catalog/100/x', { [BUNDLES]: { data: [] } });
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    expect($$('.rn')).toHaveLength(0);
  });

  it('does not ask about a bundle', async () => {
    page(PAGE);
    const { roblox } = await run('itemBundles', 'https://www.roblox.com/bundles/100/x');
    expect(roblox.calls).toHaveLength(0);
  });
});
