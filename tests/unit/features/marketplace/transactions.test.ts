import { describe, expect, it, vi } from 'vitest';
import { kindName } from '../../../../src/features/marketplace/entry.ts';
import { table } from '../../../../src/features/marketplace/transactions.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';
import { pause, saveElsewhere } from './fixtures.ts';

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
const VIEW = '.rn-view[data-tab=transactions]';
const view = () => $(VIEW);
const names = () => $$(`${VIEW} article .rn-row-text > :first-child`).map(textOf);
const note = () => textOf($(`${VIEW} .rn-note`));
/** What came in and what went out. */
const sums = () => $$(`${VIEW} .rn-sums > div > span`).map(textOf);
const months = () =>
  $$(`${VIEW} .rn-month > header`).map((header) => [
    textOf($('h3', header)),
    textOf($(':scope > small', header)),
    textOf($(':scope > .rn-robux', header)),
  ]);
const chips = () => $$(`${VIEW} .rn-chip`).map(textOf);
const pressed = () => $$(`${VIEW} .rn-chip[aria-pressed=true]`).map(textOf);
const chip = (name: string) => byName(name, view()).click();
const search = (text: string) => {
  const input = byName<HTMLInputElement>('Search by name, experience or seller');
  input.value = text;
  input.dispatchEvent(new Event('input'));
};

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
      { ...entry, agent: null, details: { id: 1, name: 'A', type: 'Asset', place: null, counterPartyName: '' } },
      {
        ...entry,
        agent: { name: 'Bob' },
        details: { id: 0, name: '', type: 'NewKind', place: { name: 'Tower', universeId: 1 }, counterPartyName: '' },
      },
      {
        ...entry,
        agent: null,
        currency: { amount: -9, type: 'Tickets' },
        details: { id: 1, name: 'Cap', type: 'Asset', place: null, counterPartyName: '' },
      },
    ]).split('\r\n');
    expect(lines[0]).toBe('\uFEFFDate,Name,Kind,With,Experience,Robux,Tickets,Pending');
    expect(lines.slice(1)).toEqual([
      '1970-01-01T00:00:00.000Z,A,Item,,,5,,',
      '1970-01-01T00:00:00.000Z,,New Kind,Bob,Tower,5,,',
      '1970-01-01T00:00:00.000Z,Cap,Item,,,,-9,',
      '',
    ]);
  });
});

describe('all transactions', () => {
  it('reads the first page, and more after a press', async () => {
    const { errors } = await open();
    await vi.waitFor(() => expect(names()).toEqual(['Hat', '=Evil']));
    expect([note(), sums()]).toEqual(['2 of 2+', ['Went out Robux 60+']]);
    expect(months()).toEqual([['June 2025', '2+', 'Robux -60+\u200e']]);
    // The "+" belongs to the number, and stands before what it is in money.
    expect($$(`${VIEW} .rn-sums .rn-amount, ${VIEW} .rn-month > header .rn-amount`).map(textOf)).toEqual([
      'Robux 60+',
      'Robux -60+\u200e',
    ]);
    expect($$(`${VIEW} article small`).map(textOf)).toEqual(['Jun 1, 2025', 'Jun 1, 2025', 'Pending']);
    byName('Read more').click();
    await vi.waitFor(() => expect(names()).toEqual(['Hat', '=Evil', 'Shoes']));
    expect([note(), sums()]).toEqual(['3 of 3', ['Went out Robux 65']]);
    expect(months()).toEqual([['June 2025', '3', 'Robux -65']]);
    expect(byName('Read more').hidden).toBe(true);
    expect(errors).toEqual([]);
  });

  it('is read once, when its tab is looked at for the first time', async () => {
    const { roblox } = await open();
    await vi.waitFor(() => expect(names()).toHaveLength(2));
    const calls = roblox.calls.length;
    byName('Overview').click();
    byName('All transactions').click();
    await pause(10);
    expect(roblox.calls).toHaveLength(calls);
    expect($$(`${VIEW} .rn-toolbar`)).toHaveLength(1);
  });

  it('adds up what came in and what went out, month by month', async () => {
    const at = (created: string) => ({ created });
    await open({
      [LIST]: {
        data: [
          entry('Sold', 100, at('2025-07-02T12:00:00Z')),
          entry('Bought', -30, at('2025-07-01T12:00:00Z')),
          entry('Older', 5, at('2025-05-01T12:00:00Z')),
        ],
      },
    });
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    expect(sums()).toEqual(['Came in Robux 105', 'Went out Robux 30']);
    expect(months()).toEqual([
      ['July 2025', '2', 'Robux 70'],
      ['May 2025', '1', 'Robux 5'],
    ]);
    expect($$(`${VIEW} article .rn-good`).map(textOf)).toEqual(['Robux 100', 'Robux 5']);
    search('bought');
    await vi.waitFor(() => expect(sums()).toEqual(['Went out Robux 30']));
  });

  it('keeps Tickets of long ago out of every sum', async () => {
    await open({
      [LIST]: { data: [entry('Cap', -9, { currency: { amount: -9, type: 'Tickets' } }), entry('Hat', -50)] },
    });
    await vi.waitFor(() => expect(names()).toHaveLength(2));
    expect([sums(), months()]).toEqual([['Went out Robux 50'], [['June 2025', '2', 'Robux -50']]]);
    expect($$(`${VIEW} article .rn-row-side > span`).map(textOf)).toEqual(['9 Tickets', 'Robux -50']);
  });

  it('has the month and its sum also for lines that are not shown yet', async () => {
    const data = Array.from({ length: 70 }, (_, index) => entry(`Hat ${index}`, -1));
    await open({ [LIST]: { data } });
    await vi.waitFor(() => expect(names()).toHaveLength(50));
    expect(months()).toEqual([['June 2025', '70', 'Robux -70']]);
  });

  it('offers the kinds there are, and keeps what it has read of each', async () => {
    const { roblox } = await open();
    await vi.waitFor(() => expect(chips()).toEqual(['Purchases', 'Sales', 'Community payouts']));
    expect(pressed()).toEqual(['Purchases']);
    chip('Sales');
    expect(pressed()).toEqual(['Sales']);
    await vi.waitFor(() => expect(names()).toEqual(['Tower', 'Unknown', 'Seller']));
    chip('Community payouts');
    await vi.waitFor(() => expect(textOf($(`${VIEW} .rn-empty`))).toBe('Nothing of this kind.'));
    expect([sums(), months()]).toEqual([[], []]);
    const calls = roblox.calls.length;
    chip('Sales');
    chip('Sales');
    expect(names()).toEqual(['Tower', 'Unknown', 'Seller']);
    expect(roblox.calls).toHaveLength(calls);
  });

  it('shows nothing of the kind before while another one is on its way, or could not be read', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const slow = (call: Call) =>
      call.url.searchParams.get('transactionType') === 'Sale' ? new Promise((resolve) => (answer = resolve)) : list(call);
    const { roblox } = await open({ [LIST]: slow });
    await vi.waitFor(() => expect(sums()).toHaveLength(1));
    await vi.waitFor(() => expect(chips()).toHaveLength(3));
    chip('Sales');
    expect([sums(), names(), note()]).toEqual([[], [], '']);
    await vi.waitFor(() => expect(roblox.to(LIST)).toHaveLength(2));
    answer(status(403));
    await vi.waitFor(() => expect($$(`${VIEW} [role=alert]`)).toHaveLength(1));
    expect([sums(), names()]).toEqual([[], []]);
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
    search('EVIL');
    await vi.waitFor(() => expect(names()).toEqual(['=Evil']));
    byName('Save as a table').click();
    expect(saved[0]?.[0]).toMatch(/^robux-purchase-\d{4}-\d\d-\d\d\.csv$/);
    expect(await blob.text()).toContain("Pending\r\n2025-06-01T12:00:00.000Z,'=Evil,Item,Seller,,-10,,Yes\r\n");
    search('nothing like this');
    await vi.waitFor(() => expect(textOf($(`${VIEW} .rn-empty`))).toBe('Nothing matches your search.'));
    expect(byName('Save as a table').disabled).toBe(true);
    expect([sums(), note()]).toEqual([[], '0 of 2+']);
  });

  it('says when Roblox refuses, and goes on from there', async () => {
    let refuse = true;
    await open({ [LIST]: (call: Call) => (refuse ? status(500) : list(call)), [KINDS]: status(403) });
    await vi.waitFor(() => expect($$(`${VIEW} [role=alert]`)).toHaveLength(1));
    refuse = false;
    byName('Try again', view()).click();
    await vi.waitFor(() => expect(names()).toHaveLength(2));
    refuse = true;
    byName('Read more').click();
    await vi.waitFor(() => expect($$(`${VIEW} [role=alert]`)).toHaveLength(1));
    expect(names()).toHaveLength(2);
    expect(byName('Read more').disabled).toBe(false);
  });

  it('stops when another kind is chosen, and when it is turned off', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const slow = (call: Call) =>
      call.url.searchParams.get('transactionType') === 'Purchase'
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : list(call);
    const { errors } = await open({ [LIST]: slow });
    await vi.waitFor(() => expect(chips()).toHaveLength(3));
    chip('Sales');
    answer(answers['Purchase']);
    await vi.waitFor(() => expect(names()).toEqual(['Tower', 'Unknown', 'Seller']));
    expect(byName('Read more').disabled).toBe(false);
    chip('Purchases');
    const gone = view();
    await saveElsewhere({ settings: { transactions: { on: false } } });
    // Its tab and its view are gone, whatever else is there.
    expect($$(VIEW)).toHaveLength(0);
    expect($$('.rn-tab[data-tab=transactions]')).toHaveLength(0);
    answer(answers['Purchase']);
    await pause(10);
    expect($$('article', gone)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('forgets what it was still reading when a kind that is known is chosen', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const slow = (call: Call) =>
      call.url.searchParams.get('cursor') ? new Promise((resolve) => (answer = resolve)) : list(call);
    await open({ [LIST]: slow });
    await vi.waitFor(() => expect(chips()).toHaveLength(3));
    chip('Sales');
    await vi.waitFor(() => expect(names()).toHaveLength(3));
    chip('Purchases');
    byName('Read more').click();
    expect(byName('Read more').disabled).toBe(true);
    chip('Sales');
    await vi.waitFor(() => expect(byName('Read more').disabled).toBe(false));
    answer(status(500));
    await pause(10);
    expect($$(`${VIEW} [role=alert]`)).toHaveLength(0);
    expect(names()).toEqual(['Tower', 'Unknown', 'Seller']);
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
    await pause(10);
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
    expect($$<HTMLAnchorElement>(`${VIEW} article a`).map((link) => link.getAttribute('href'))).toEqual([
      '/catalog/1/item',
      '/bundles/2/item',
      '/game-pass/3/pass',
    ]);
    expect($$(`${VIEW} article p`).map(textOf)).toEqual([
      'Item · Seller',
      'Seller',
      'Pass · Tower',
      'In-experience product · Tower',
      'Private server · Seller',
    ]);
    expect($$(`${VIEW} .rn-stand-in`)).toHaveLength(1);
  });

  it('never reads the same page twice', async () => {
    await open({ [LIST]: () => ({ data: [entry('Hat', -1)], nextPageCursor: 'same' }) });
    await vi.waitFor(() => expect(names()).toHaveLength(1));
    byName('Read more').click();
    await vi.waitFor(() => expect(note()).toBe('2 of 2'));
    expect(sums()).toEqual(['Went out Robux 2']);
  });

  it('is not there when signed out', async () => {
    page(PAGE);
    await run('transactions', 'https://www.roblox.com/transactions');
    await pause(10);
    expect($$('.rn')).toHaveLength(0);
  });
});

it.each([
  ['RobloxProduct', 'Roblox fee'],
  ['PrivateServer', 'Private server'],
  ['SomethingNew', 'Something New'],
  ['', 'Unknown'],
])('calls the kind "%s" %s', (type, name) => {
  expect(kindName(type)).toBe(name);
});
