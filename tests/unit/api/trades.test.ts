import { describe, expect, it } from 'vitest';
import { gone, HOUR, ISO, MINUTE, setup, TIME } from './harness.ts';

const user = { id: 7, name: 'a', displayName: 'A' };
const thing = (extra: object = {}) => ({ itemName: 'Hat', itemTarget: { itemType: 'Asset', targetId: '12' }, ...extra });

describe('the list of trades', () => {
  it.each(['Inbound', 'Outbound', 'Completed', 'Inactive'] as const)('asks for the %s ones, newest first', async (kind) => {
    const { api, asked } = setup({ [`trades /v1/trades/${kind}`]: { data: [] } });
    expect(await api.trades.list(kind, null)).toEqual({ data: [], next: null });
    expect(asked()).toEqual([`GET https://trades.roblox.com/v1/trades/${kind}?limit=25&sortOrder=Desc`]);
  });

  it('reads who and when, and goes on where it was', async () => {
    const { api, roblox } = setup({
      'trades /v1/trades/Inbound': {
        data: [
          { id: 1, user, created: ISO, status: 'Open', more: 1 },
          { id: 2, user, created: ISO },
          { id: 3, user: { id: 7, name: 'a' }, created: ISO },
          { id: 4, user, created: 'yesterday' },
          { user, created: ISO },
        ],
        nextPageCursor: 'n',
      },
    });
    expect(await api.trades.list('Inbound', 'c')).toEqual({
      data: [
        { id: 1, user, created: TIME, status: 'Open' },
        { id: 2, user, created: TIME, status: '' },
      ],
      next: 'n',
    });
    expect(roblox.calls[0]?.url.searchParams.get('cursor')).toBe('c');
  });

  it('is kept for a minute', async () => {
    const { api, asked, wait } = setup({ 'trades /v1/trades/Inbound': { data: [] } });
    await api.trades.list('Inbound', null);
    wait(MINUTE - 1);
    await api.trades.list('Inbound', null);
    expect(asked()).toHaveLength(1);
    wait(1);
    await api.trades.list('Inbound', null);
    expect(asked()).toHaveLength(2);
  });
});

describe('what is in a trade', () => {
  const answer = {
    participantAOffer: { user: { id: 1 }, robux: 50, items: [thing({ recentAveragePrice: 900 })] },
    participantBOffer: {
      user: { id: 2 },
      items: [
        thing({ itemTarget: { itemType: 'Bundle', targetId: '34' } }),
        thing({ itemTarget: { itemType: 'Asset' } }),
        thing({ itemTarget: { itemType: 'Badge', targetId: '5' } }),
        thing({ itemName: null }),
      ],
    },
  };

  it('gives what each side gives, the first side first', async () => {
    const { api, asked } = setup({ 'trades /v2/trades/9': answer });
    expect(await api.trades.offers(9)).toEqual([
      {
        user: { id: 1 },
        robux: 50,
        items: [{ itemName: 'Hat', itemTarget: { itemType: 'Asset', targetId: 12 }, recentAveragePrice: 900 }],
      },
      {
        user: { id: 2 },
        robux: 0,
        items: [
          { itemName: 'Hat', itemTarget: { itemType: 'Bundle', targetId: 34 }, recentAveragePrice: 0 },
          // Without a number there is nothing to link to.
          { itemName: 'Hat', itemTarget: { itemType: 'Asset', targetId: 0 }, recentAveragePrice: 0 },
        ],
      },
    ]);
    expect(asked()).toEqual(['GET https://trades.roblox.com/v2/trades/9']);
  });

  it('fails when one side is missing', async () => {
    const { api } = setup({ 'trades /v2/trades/9': { participantAOffer: answer.participantAOffer } });
    await expect(api.trades.offers(9)).rejects.toMatchObject({ kind: 'shape' });
  });

  it('is kept for an hour', async () => {
    const { api, asked, wait } = setup({ 'trades /v2/trades/9': answer });
    await api.trades.offers(9);
    wait(HOUR - 1);
    await api.trades.offers(9);
    expect(asked()).toHaveLength(1);
    wait(1);
    await api.trades.offers(9);
    expect(asked()).toHaveLength(2);
  });
});

it('asks nothing for somebody who has left', async () => {
  const { api, asked } = setup({});
  await expect(api.trades.list('Inbound', null, gone())).rejects.toMatchObject({ name: 'AbortError' });
  await expect(api.trades.offers(9, gone())).rejects.toMatchObject({ name: 'AbortError' });
  expect(asked()).toEqual([]);
});
