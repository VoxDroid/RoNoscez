import { describe, expect, it } from 'vitest';
import { priceOfPacks } from '../../../src/api/money.ts';
import { gone, ISO, MINUTE, setup, TIME } from './harness.ts';

const TYPES = 'apis /transaction-records/v1/users/5/transaction-types';
const LIST = 'apis /transaction-records/v1/users/5/transactions';
const KINDS = [
  'Purchase',
  'Sale',
  'AffiliateSale',
  'GroupPayout',
  'CurrencyPurchase',
  'TradeRobux',
  'PremiumStipend',
  'Transfer',
] as const;

describe('which kinds of transactions there are', () => {
  it.each(KINDS)('knows %s', async (kind) => {
    const { api, asked } = setup({ [TYPES]: { [`Has${kind}`]: true, HasSomethingNew: true } });
    expect(await api.money.kinds(5)).toEqual([kind]);
    expect(asked()).toEqual(['GET https://apis.roblox.com/transaction-records/v1/users/5/transaction-types']);
  });

  it('counts only a clear yes', async () => {
    const { api } = setup({ [TYPES]: { HasPurchase: false, HasSale: 'true', HasTradeRobux: true, HasGroupPayout: 1 } });
    expect(await api.money.kinds(5)).toEqual(['TradeRobux']);
  });

  it('is kept for five minutes', async () => {
    const { api, asked, wait } = setup({ [TYPES]: {} });
    expect(await api.money.kinds(5)).toEqual([]);
    wait(5 * MINUTE - 1);
    await api.money.kinds(5);
    expect(asked()).toHaveLength(1);
    wait(1);
    await api.money.kinds(5);
    expect(asked()).toHaveLength(2);
  });
});

describe('one kind of transactions', () => {
  const address = 'GET https://apis.roblox.com/transaction-records/v1/users/5/transactions';

  it('has transfers under their other name, with who is on the other side', async () => {
    const transfer = (counterPartyName: string) => ({
      created: ISO,
      agent: { id: 1, name: 'Roblox' },
      details: { transferRole: 'Sender', counterPartyName },
      currency: { amount: -309, type: 'Robux' },
    });
    const { api, asked } = setup({ [LIST]: { data: [transfer('Ann')], nextPageCursor: 'c' } });
    const { data, next } = await api.money.transactions(5, 'Transfer', null);
    expect(asked()).toEqual([`${address}?transactionType=CurrencyTransfer&limit=100`]);
    expect(next).toBe('c');
    expect(data).toMatchObject([{ agent: { name: 'Ann' }, details: { type: 'Transfer', name: '' }, currency: { amount: -309 } }]);
  });

  it('asks a hundred at a time and goes on where it was', async () => {
    const { api, asked } = setup({ [LIST]: { data: [] } });
    await api.money.transactions(5, 'Sale', null);
    await api.money.transactions(5, 'GroupPayout', 'c');
    expect(asked()).toEqual([
      `${address}?transactionType=Sale&limit=100`,
      `${address}?transactionType=GroupPayout&limit=100&cursor=c`,
    ]);
  });

  it('reads what it can and drops what has no date or amount', async () => {
    const { api } = setup({
      [LIST]: {
        data: [
          { created: ISO, agent: {}, details: { place: {} }, currency: { amount: 7 }, isPending: true },
          { currency: { amount: 1 } },
          { created: ISO, currency: {} },
        ],
      },
    });
    const { data, next } = await api.money.transactions(5, 'Sale', null);
    expect(next).toBeNull();
    expect(data).toMatchObject([
      { created: TIME, agent: null, details: { name: '', type: '', place: null }, currency: { amount: 7 }, isPending: true },
    ]);
  });

  it('is kept for a minute', async () => {
    const { api, asked, wait } = setup({ [LIST]: { data: [] } });
    await api.money.transactions(5, 'Sale', null);
    wait(MINUTE - 1);
    await api.money.transactions(5, 'Sale', null);
    expect(asked()).toHaveLength(1);
    wait(1);
    await api.money.transactions(5, 'Sale', null);
    expect(asked()).toHaveLength(2);
  });
});

it('asks nothing for somebody who has left', async () => {
  const { api, asked } = setup({});
  await expect(api.money.kinds(5, gone())).rejects.toMatchObject({ name: 'AbortError' });
  await expect(api.money.transactions(5, 'Sale', null, gone())).rejects.toMatchObject({ name: 'AbortError' });
  expect(asked()).toEqual([]);
});

describe('what Roblox asks for Robux', () => {
  const pack = (robuxAmount: unknown, units: unknown, nanos: unknown = 0, currencyCode: unknown = 'PHP') => ({
    robuxAmount,
    price: { amount: { currencyCode, units, nanos } },
  });
  const packs = (...products: unknown[]) => JSON.stringify({ sections: [{ transfers: {} }, { products }] });

  it('is that of the pack closest to a thousand, whichever comes first', () => {
    const list = packs(pack('24000', '13600'), pack('2000', '1360'), pack('1000', '680'), pack('500', '350'));
    expect(priceOfPacks(list)).toEqual({ code: 'PHP', robux: 1000, amount: 680 });
    expect(priceOfPacks(packs(pack('24000', '13600'), pack(800, 9, 990_000_000, 'USD')))).toEqual({
      code: 'USD',
      robux: 800,
      amount: 9.99,
    });
  });

  it.each([
    ['nothing', ''],
    ['no list', '{}'],
    ['a pack that is empty', packs(pack('0', '5'))],
    ['a price of nothing', packs(pack('1000', '0'))],
    ['a price without a number', packs(pack('1000', 'x'), pack('', '1'))],
    ['a currency that is none', packs(pack('1000', '5', 0, '<b>'))],
  ])('is unknown with %s', (_, text) => {
    expect(priceOfPacks(text)).toBeNull();
  });

  it('is read from the page that sells them, as text', async () => {
    const attribute = packs(pack('1000', '680')).replaceAll('"', '&quot;');
    const { api, asked } = setup({ 'www /upgrades/robux': () => new Response(`<div data-buy-robux-page="${attribute}"></div>`) });
    expect(await api.money.price()).toEqual({ code: 'PHP', robux: 1000, amount: 680 });
    expect(asked()).toEqual(['GET https://www.roblox.com/upgrades/robux']);
    const other = setup({ 'www /upgrades/robux': () => new Response('<p>Closed</p>') });
    expect(await other.api.money.price()).toBeNull();
  });
});
