import { describe, expect, it, vi } from 'vitest';
import { status } from '../../support/roblox.ts';
import { gone, setup } from './harness.ts';

const WHO = 'users /v1/users/authenticated';
const WORN = 'avatar /v2/avatar/avatar';
const SET = 'avatar /v2/avatar/set-wearing-assets';

describe('who is signed in right now', () => {
  it('asks Roblox itself every time', async () => {
    const { api, asked, caches } = setup({ [WHO]: { id: 5, name: 'a' } });
    expect(await api.avatar.owner()).toBe(5);
    expect(await api.avatar.owner()).toBe(5);
    expect(asked()).toEqual(Array(2).fill('GET https://users.roblox.com/v1/users/authenticated'));
    expect(caches).toEqual(['no-store', 'no-store']);
  });

  it('asks nothing for somebody who has left', async () => {
    const { api, asked } = setup({ [WHO]: { id: 5 } });
    await expect(api.avatar.owner(gone())).rejects.toMatchObject({ name: 'AbortError' });
    expect(asked()).toEqual([]);
  });
});

describe('what is worn', () => {
  const hat = { id: 1, name: 'Hat', assetType: { id: 8 }, meta: { order: 1, puffiness: 0.5 } };

  it('is asked fresh every time and keeps where and how large as it came', async () => {
    const { api, asked, caches } = setup({
      [WORN]: { assets: [hat, { id: 2, name: 'Cap', assetType: { id: 8, name: 'x' } }, { ...hat, id: 3, meta: null }] },
    });
    const worn = await api.avatar.worn();
    expect(worn).toEqual([
      hat,
      { id: 2, name: 'Cap', assetType: { id: 8 }, meta: undefined },
      { ...hat, id: 3, meta: undefined },
    ]);
    await api.avatar.worn();
    expect(asked()).toEqual(Array(2).fill('GET https://avatar.roblox.com/v2/avatar/avatar'));
    expect(caches).toEqual(['no-store', 'no-store']);
  });

  it.each([
    ['no id', { name: 'x', assetType: { id: 8 } }],
    ['no name', { id: 4, assetType: { id: 8 } }],
    ['no kind', { id: 4, name: 'x', assetType: {} }],
  ])('fails rather than leaving out a thing with %s, which a save would take off', async (_, odd) => {
    const { api } = setup({ [WORN]: { assets: [hat, odd] } });
    await expect(api.avatar.worn()).rejects.toMatchObject({ kind: 'shape' });
  });

  it('asks nothing for somebody who has left', async () => {
    const { api, asked } = setup({ [WORN]: { assets: [] } });
    await expect(api.avatar.worn(gone())).rejects.toMatchObject({ name: 'AbortError' });
    expect(asked()).toEqual([]);
  });
});

describe('wearing, the one change to an account', () => {
  const assets = [{ id: 1, meta: { order: 1 } }, { id: 2 }];

  it('sends exactly what was given, once', async () => {
    const { api, roblox, asked } = setup({ [SET]: { success: true } });
    expect(await api.avatar.wear(assets)).toEqual({ success: true, refused: [] });
    expect(asked()).toEqual(['POST https://avatar.roblox.com/v2/avatar/set-wearing-assets']);
    expect(roblox.calls[0]?.body).toEqual({ assets: [{ id: 1, meta: { order: 1 } }, { id: 2 }] });
    expect(roblox.calls[0]?.headers['x-csrf-token']).toBe('token');
  });

  it('says what Roblox did not accept', async () => {
    const { api } = setup({ [SET]: { success: false, invalidAssetIds: [2, 'odd', 0] } });
    expect(await api.avatar.wear(assets)).toEqual({ success: false, refused: [2] });
  });

  it('does not take an answer without a yes or no for a yes', async () => {
    const { api } = setup({ [SET]: {} });
    await expect(api.avatar.wear(assets)).rejects.toMatchObject({ kind: 'shape' });
  });

  it.each([
    ['busy', status(429)],
    ['server', status(500)],
    ['forbidden', status(403, { 'x-csrf-token': 'new' })],
  ])('is not sent again when the answer is "%s"', async (kind, answer) => {
    const wear = vi.fn(() => answer.clone());
    const { api } = setup({ [SET]: wear });
    await expect(api.avatar.wear(assets)).rejects.toMatchObject({ kind });
    expect(wear).toHaveBeenCalledOnce();
  });
});
