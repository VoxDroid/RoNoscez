import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import type { Call } from '../../../support/roblox.ts';

const LIST = 'avatar /v2/avatar/users/9/outfits';
const ROUTES = {
  [LIST]: (call: Call) =>
    call.url.searchParams.has('paginationToken')
      ? { data: [{ id: 2, name: 'Winter' }], paginationToken: '' }
      : { data: [{ id: 1, name: 'Summer' }], paginationToken: 'more' },
  'avatar /v3/outfits/1/details': { assets: [{ id: 5, name: 'Hat', assetType: { name: 'Hat' } }] },
  'avatar /v3/outfits/2/details': { assets: [] },
  'catalog /v1/catalog/items/details': { data: [{ id: 5, itemType: 'Asset', name: 'Hat', price: 40 }] },
};

async function open(routes = {}) {
  page('<div class="user-profile-header"></div>');
  const running = await run('savedOutfits', 'https://www.roblox.com/users/9/profile', { ...ROUTES, ...routes });
  await vi.waitFor(() => byName('Saved outfits'));
  return running;
}

describe('saved outfits', () => {
  it('lists them after a press, and says what is in each', async () => {
    const { roblox, errors } = await open();
    expect(roblox.calls).toHaveLength(0);
    byName('Saved outfits').click();
    await vi.waitFor(() => expect($$('dialog .rn-tile').map(textOf)).toEqual(['Summer', 'Winter']));
    expect(textOf($('dialog .rn-note'))).toContain('2 outfits.');
    byName('Summer').click();
    await vi.waitFor(() => expect($$('dialog article').map(textOf)).toEqual(['HatRobux 40']));
    byName('Winter').click();
    await vi.waitFor(() => expect(textOf($$('dialog').at(-1))).toContain('Nothing in here can be looked up.'));
    expect(errors).toEqual([]);
  });

  it('says when there are more than it reads', async () => {
    let page = 0;
    await open({ [LIST]: () => ({ data: [{ id: ++page, name: 'x' }], paginationToken: String(page) }) });
    byName('Saved outfits').click();
    await vi.waitFor(() => expect(textOf($('dialog .rn-note'))).toContain('20+ outfits.'));
  });

  it('says when there are none', async () => {
    await open({ [LIST]: { data: [] } });
    byName('Saved outfits').click();
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('No saved outfits, or they are private.'));
  });
});
