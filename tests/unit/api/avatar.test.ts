import { describe, expect, it } from 'vitest';
import { gone, setup } from './harness.ts';

const WORN = 'avatar /v2/avatar/avatar';

describe('what is worn', () => {
  it('is asked every time', async () => {
    const hat = { id: 1, name: 'Hat', assetType: { id: 8, name: 'x' }, meta: { order: 1 } };
    const { api, asked } = setup({ [WORN]: { assets: [hat, { id: 'odd' }] } });
    expect(await api.avatar.worn()).toEqual([{ id: 1, name: 'Hat', type: 8 }]);
    await api.avatar.worn();
    expect(asked()).toEqual(Array(2).fill('GET https://avatar.roblox.com/v2/avatar/avatar'));
  });

  it('asks nothing for somebody who has left', async () => {
    const { api, asked } = setup({ [WORN]: { assets: [] } });
    await expect(api.avatar.worn(gone())).rejects.toMatchObject({ name: 'AbortError' });
    expect(asked()).toEqual([]);
  });
});
