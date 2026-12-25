import { describe, expect, it, vi } from 'vitest';
import { table } from '../../../../src/features/marketplace/transactions.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const LIST = 'apis /transaction-records/v1/users/7/transactions';
const KINDS = 'apis /transaction-records/v1/users/7/transaction-types';
const PAGE = '<div class="user-transactions-container"><div class="container-header"></div></div>';
const entry = (name: string, amount: number, extra = {}) => ({
  created: '2025-06-01T12:00:00Z',
  currency: { amount, type: 'Robux' },
  agent: { name: 'Seller' },
  details: { name, type: 'Asset' },
  ...extra,
});
const answers: Record<string, unknown> = {
  Purchase: { data: [entry('Hat', -50), entry('=Evil', -10, { isPending: true })], nextPageCursor: 'p2' },
  'Purchase p2': { data: [entry('Shoes', -5)], nextPageCursor: null },
  Sale: {
    data: [
      entry('', 30, { agent: null, details: { place: { name: 'Tower' } } }),
      entry('', 1, { agent: null, details: {} }),
      entry('', 2, { details: {} }),
    ],
  },
  GroupPayout: { data: [] },
};
const list = (call: Call) =>
  answers[[call.url.searchParams.get('transactionType'), call.url.searchParams.get('cursor')].filter(Boolean).join(' ')];
const ROUTES = { [LIST]: list, [KINDS]: { HasSale: true, HasGroupPayout: true, HasPurchase: true, HasTradeRobux: false } };
const names = () => $$('dialog article .rn-row-text > :first-child').map(textOf);
const note = () => textOf($('dialog .rn-note'));
const pause = () => new Promise((resolve) => setTimeout(resolve, 10));

async function open(routes = {}) {
  signIn();
  page(PAGE);
  const running = await run('transactions', 'https://www.roblox.com/transactions', { ...ROUTES, ...routes });
  await vi.waitFor(() => byName('All transactions'));
  expect(running.roblox.calls).toHaveLength(0);
  byName('All transactions').click();
  return running;
}

describe('the table that is saved', () => {
  it('has the place and the other side, or nothing', () => {
    const entry = { created: 0, currency: { amount: 5, type: 'Robux' }, isPending: false };
    const lines = table([
      { ...entry, agent: null, details: { id: 1, name: 'A', type: 'Asset', place: null } },
      {
        ...entry,
        agent: { name: 'Bob' },
        details: { id: 0, name: '', type: 'NewKind', place: { name: 'Tower', universeId: 1 } },
      },
    ]).split('\r\n');
    expect(lines[0]).toBe('\uFEFFDate,Name,Kind,With,Experience,Robux,Pending');
    expect(lines.slice(1)).toEqual([
      '1970-01-01T00:00:00.000Z,A,Item,,,5,',
      '1970-01-01T00:00:00.000Z,,New Kind,Bob,Tower,5,',
      '',
    ]);
  });
});

describe('all transactions', () => {
  it('reads the first page, and more after a press', async () => {
    const { errors } = await open();
    await vi.waitFor(() => expect(names()).toEqual(['Hat', '=Evil']));
    expect(note()).toBe('2 of 2+ · -60 Robux');
    expect($$('dialog article small').map(textOf)[1]).toContain('Pending');
    byName('Read more').click();
    await vi.waitFor(() => expect(names()).toEqual(['Hat', '=Evil', 'Shoes']));
    expect(note()).toBe('3 of 3 · -65 Robux');
    expect(byName('Read more').hidden).toBe(true);
    expect(errors).toEqual([]);
  });

  it('offers the kinds there are, and keeps what it has read of each', async () => {
    const { roblox } = await open();
    await vi.waitFor(() => expect($$('dialog select option').map(textOf)).toEqual(['Purchases', 'Sales', 'Community payouts']));
    choose('Kind', 'Sale');
    await vi.waitFor(() => expect(names()).toEqual(['Tower', 'Unknown', 'Seller']));
    choose('Kind', 'GroupPayout');
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing of this kind'));
    const calls = roblox.calls.length;
    choose('Kind', 'Sale');
    expect(names()).toEqual(['Tower', 'Unknown', 'Seller']);
    expect(roblox.calls).toHaveLength(calls);
  });

  it('searches, and saves what is found as a table', async () => {
    const saved: [string, string][] = [];
    let blob = new Blob();
    vi.spyOn(URL, 'createObjectURL').mockImplementation((made) => {
      blob = made as Blob;
      return 'blob:made';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    await open();
    await vi.waitFor(() => expect(names()).toHaveLength(2));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push([this.download, this.href]);
    });
    const input = byName<HTMLInputElement>('Search by name, experience or seller');
    input.value = 'EVIL';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(names()).toEqual(['=Evil']));
    byName('Save as a table').click();
    expect(saved[0]?.[0]).toMatch(/^robux-purchase-\d{4}-\d\d-\d\d\.csv$/);
    expect(await blob.text()).toContain("Pending\r\n2025-06-01T12:00:00.000Z,'=Evil,Item,Seller,,-10,Yes\r\n");
    input.value = 'nothing like this';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing matches your search.'));
    expect(byName('Save as a table').disabled).toBe(true);
  });

  it('says when Roblox refuses, and goes on from there', async () => {
    let refuse = true;
    await open({ [LIST]: (call: Call) => (refuse ? status(500) : list(call)), [KINDS]: status(403) });
    await vi.waitFor(() => expect($$('dialog [role=alert]')).toHaveLength(1));
    refuse = false;
    byName('Try again', $('dialog')).click();
    await vi.waitFor(() => expect(names()).toHaveLength(2));
    refuse = true;
    byName('Read more').click();
    await vi.waitFor(() => expect($$('dialog [role=alert]')).toHaveLength(1));
    expect(names()).toHaveLength(2);
    expect(byName('Read more').disabled).toBe(false);
  });

  it('stops when another kind is chosen, and when it is closed', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const slow = (call: Call) =>
      call.url.searchParams.get('transactionType') === 'Purchase'
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : list(call);
    await open({ [LIST]: slow });
    await vi.waitFor(() => expect($$('dialog select option')).toHaveLength(3));
    choose('Kind', 'Sale');
    answer(answers['Purchase']);
    await vi.waitFor(() => expect(names()).toEqual(['Tower', 'Unknown', 'Seller']));
    expect(byName('Read more').disabled).toBe(false);
    choose('Kind', 'Purchase');
    byName('Close', $('dialog')).click();
    answer(answers['Purchase']);
    await pause();
    expect(names()).not.toContain('Hat');
  });

  it('shows fifty at a time, and reads on only when there is nothing left to show', async () => {
    const many = (from: number, count: number) => Array.from({ length: count }, (_, index) => entry(`Hat ${from + index}`, -1));
    const { roblox } = await open({
      [LIST]: (call: Call) =>
        call.url.searchParams.get('cursor') ? { data: many(80, 5) } : { data: many(0, 80), nextPageCursor: 'more' },
    });
    await vi.waitFor(() => expect(names()).toHaveLength(50));
    expect(roblox.to(LIST)).toHaveLength(1);
    byName('Read more').click();
    await vi.waitFor(() => expect(names()).toHaveLength(85));
    expect(roblox.to(LIST)).toHaveLength(2);
    expect(byName('Read more').hidden).toBe(true);
  });

  it('reads nothing more when it already has everything', async () => {
    const data = Array.from({ length: 70 }, (_, index) => entry(`Hat ${index}`, -1));
    const { roblox } = await open({ [LIST]: { data } });
    await vi.waitFor(() => expect(names()).toHaveLength(50));
    byName('Read more').click();
    expect(names()).toHaveLength(70);
    await pause();
    expect(roblox.to(LIST)).toHaveLength(1);
  });

  it('shows a picture and leads to what has a page of its own', async () => {
    const details = (type: string, id: number, place?: object) => ({ details: { name: type, type, id, place } });
    await open({
      [LIST]: {
        data: [
          entry('', -1, details('Asset', 1)),
          entry('', -1, details('Bundle', 2)),
          entry('', -1, details('GamePass', 3, { name: 'Tower', universeId: 9 })),
          entry('', -1, details('DeveloperProduct', 4, { name: 'Tower', universeId: 9 })),
          entry('', -1, details('PrivateServer', 5)),
        ],
      },
    });
    await vi.waitFor(() => expect(names()).toHaveLength(5));
    expect($$<HTMLAnchorElement>('dialog article a').map((link) => link.getAttribute('href'))).toEqual([
      '/catalog/1/item',
      '/bundles/2/item',
      '/game-pass/3/pass',
    ]);
    expect($$('dialog article p').map(textOf)).toEqual([
      'Item · Seller',
      'Seller',
      'Pass · Tower',
      'In-experience product · Tower',
      'Private server · Seller',
    ]);
    expect($$('dialog .rn-stand-in')).toHaveLength(1);
  });

  it('never reads the same page twice', async () => {
    await open({ [LIST]: () => ({ data: [entry('Hat', -1)], nextPageCursor: 'same' }) });
    await vi.waitFor(() => expect(names()).toHaveLength(1));
    byName('Read more').click();
    await vi.waitFor(() => expect(note()).toBe('2 of 2 · -2 Robux'));
  });

  it('is not there when signed out', async () => {
    page(PAGE);
    await run('transactions', 'https://www.roblox.com/transactions');
    await pause();
    expect($$('.rn')).toHaveLength(0);
  });
});
