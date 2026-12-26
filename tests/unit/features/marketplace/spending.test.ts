import { describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../../../../src/api/money.ts';
import { keyOf } from '../../../../src/core/spent.ts';
import { MOST_BOUGHT } from '../../../../src/core/vault.ts';
import { BREAK, boughtOf, table } from '../../../../src/features/marketplace/spending.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { pause, read, saveElsewhere } from './fixtures.ts';

const ADDRESS = 'https://www.roblox.com/transactions';
const PURCHASES = 'apis /transaction-records/v1/users/*/transactions';
const PAGE =
  '<div id="transactions-web-app"><div class="user-transactions-container"><div class="container-header"></div></div></div>';

/** A purchase as Roblox sends it. */
function sent(amount: number, date: string, place: string | null = 'Tower', agent = 'Seller'): Record<string, unknown> {
  return {
    created: date,
    currency: { amount: -amount },
    agent: { name: agent },
    details: { name: 'Thing', type: 'Asset', place: place === null ? null : { name: place, universeId: 1 } },
  };
}

const answer = (data: unknown[], nextPageCursor: string | null = null) => ({ data, nextPageCursor });
const FIRST = answer([sent(100, '2025-06-01T12:00:00Z'), sent(300, '2024-06-01T12:00:00Z', 'Castle')], 'two');
const SECOND = answer([sent(600, '2023-06-15T12:00:00Z', null, 'Hat maker')]);

/** Answers by cursor; `''` is the first page. No Robux were given away in trades. */
function paged(pages: Record<string, unknown>, trades: unknown = answer([]), transfers: unknown = answer([])) {
  return {
    [PURCHASES]: ({ url: { searchParams } }: { url: URL }) => {
      const type = searchParams.get('transactionType');
      if (type === 'CurrencyTransfer') return transfers;
      return type === 'TradeRobux' ? trades : pages[searchParams.get('cursor') ?? ''];
    },
  };
}
const BOTH = paged({ '': FIRST, two: SECOND });

const facts = () => read('.rn-spending');
const note = () => textOf(document.querySelector('.rn-spending [role=status]'));
const control = () => $$('.rn-spending .rn-panel-actions button').map(textOf);
const begin = () => $$('.rn-spending .rn-begin button').map(textOf);
const alerts = () => $$('.rn-spending [role=alert]').map((alert) => textOf($('p', alert)));
const done = () => vi.waitFor(() => expect(control()).toContain('Bring up to date'));
/** The sum of everything, and the line under it. */
const inAll = () => [textOf($('.rn-sum-total')), textOf($('.rn-sum .rn-note'))];
const block = (title: string) =>
  $$('.rn-spending .rn-block').find(
    (each) => textOf(each.querySelector(':scope > h3, :scope > header > h3')) === title,
  ) as HTMLElement;
/** The bars of a list: what, how much, which share of the whole, and the hint. */
const bars = (title: string) =>
  $$('.rn-share', block(title)).map((bar) => [
    textOf($('strong', bar)),
    textOf($('.rn-robux', bar)),
    textOf($('small', bar)),
    bar.title,
  ]);
const names = (title: string) => bars(title).map(([name]) => name);
const share = (title: string, name: string) =>
  $$('.rn-share', block(title)).find((each) => textOf($('strong', each)) === name) as HTMLButtonElement;
const columns = () => $$<HTMLButtonElement>('.rn-year');
const labels = () => columns().map((column) => textOf(column.lastElementChild));
const column = (label: string) => columns().find((each) => textOf(each.lastElementChild) === label) as HTMLButtonElement;
const pressed = () =>
  $$('.rn-spending [aria-pressed=true]').map((each) => textOf(each.querySelector('strong') ?? each.lastElementChild));
/** A press of a person, who has the keyboard there. */
const press = (button: HTMLElement) => {
  button.focus();
  button.click();
};
const months = () =>
  $$('.rn-spending .rn-month > header').map((header) => [
    textOf($('h3', header)),
    textOf($(':scope > small', header)),
    textOf($(':scope > .rn-robux', header)),
  ]);
const biggest = () => $$('.rn-entry', block('Biggest purchases')).map((entry) => textOf($('.rn-row-side > span', entry)));

/** What the list below shows: the name, the small line, what it cost and when. */
const things = () =>
  $$('.rn-entry', block('Everything you bought')).map((entry) =>
    [$('.rn-row-text > :first-child', entry), $('p', entry), $('.rn-row-side > span', entry), $('small', entry)].map(textOf),
  );
const stored = async () =>
  (await chrome.storage.local.get('spent'))['spent'] as { userId: number; at: number; list: unknown[] } | undefined;

async function start(routes: Record<string, unknown> = BOTH) {
  signIn(7);
  page(PAGE);
  const running = await run('spending', ADDRESS, routes);
  // What was kept from last time is there, or the button to begin.
  await vi.waitFor(() => expect($('.rn-spending .rn-panel-body').childElementCount).toBeGreaterThan(0));
  byName('Lifetime spending').click();
  return running;
}

async function addUp(routes: Record<string, unknown> = BOTH) {
  const running = await start(routes);
  byName('Add it all up').click();
  return running;
}

describe('what left the account', () => {
  const record = (extra: object = {}): Transaction => ({
    created: 5,
    currency: { amount: -10, type: 'Robux' },
    agent: { name: 'Seller' },
    details: { id: 3, name: 'Hat', type: 'Asset', place: null, counterPartyName: '' },
    isPending: false,
    ...extra,
  });

  it('is a purchase, with its place and seller', () => {
    expect(boughtOf(record(), 'Purchase')).toEqual({
      at: 5,
      amount: 10,
      tickets: 0,
      type: 'Asset',
      id: 3,
      name: 'Hat',
      place: '',
      universe: 0,
      who: 'Seller',
    });
    const inside = record({
      agent: null,
      details: { id: 0, name: '', type: '', place: { name: 'Tower', universeId: 8 }, counterPartyName: '' },
    });
    expect(boughtOf(inside, 'Purchase')).toMatchObject({ place: 'Tower', universe: 8, who: '' });
  });

  it('is what was sent to somebody, but not what was received', () => {
    const transfer = record({ details: { id: 0, name: '', type: 'Transfer', place: null, counterPartyName: 'Ann' } });
    expect(boughtOf(transfer, 'Transfer')).toMatchObject({ amount: 10, type: 'Transfer', who: 'Seller' });
    expect(boughtOf({ ...transfer, currency: { amount: 10, type: 'Robux' } }, 'Transfer')).toBeNull();
  });

  it('counts Tickets apart, because they never were Robux', () => {
    expect(boughtOf(record({ currency: { amount: -7, type: 'Tickets' } }), 'Purchase')).toMatchObject({ amount: 0, tickets: 7 });
  });

  it('is what was given in a trade, but not what was got', () => {
    expect(boughtOf(record(), 'TradeRobux')).toMatchObject({ amount: 10, type: 'Trade' });
    expect(boughtOf(record({ currency: { amount: 10, type: 'Robux' } }), 'TradeRobux')).toBeNull();
  });

  it('becomes a line of a table', () => {
    const list = [boughtOf(record(), 'Purchase')].filter((thing) => thing !== null);
    expect(table(list).split('\r\n')).toEqual([
      '\uFEFFDate,Name,Kind,Experience,With,Robux,Tickets',
      '1970-01-01T00:00:00.005Z,Hat,Item,,Seller,10,0',
      '',
    ]);
  });
});

describe('spending', () => {
  it('asks Roblox nothing until it is told to', async () => {
    const { roblox } = await start();
    expect($('.container-header').nextElementSibling).toBe($('.rn-money'));
    expect($('.rn-view[data-tab=spending]').firstElementChild).toBe($('.rn-spending'));
    expect(textOf($('.rn-spending h2'))).toBe('Lifetime spending');
    expect(textOf($('.rn-spending .rn-begin p'))).toMatch(/^See everything this account ever bought/);
    expect([control(), begin()]).toEqual([[], ['Add it all up']]);
    expect(roblox.calls).toEqual([]);
  });

  it('stops with a message when Roblox sends it in a circle', async () => {
    const { roblox } = await addUp(paged({ '': FIRST, two: answer([sent(1, '2023-06-15T12:00:00Z')], 'two') }));
    await vi.waitFor(() => expect(alerts()).toHaveLength(1));
    expect(control()).toEqual(['Continue']);
    expect(roblox.to(PURCHASES)).toHaveLength(2);
  });

  it('stays away when signed out', async () => {
    page(PAGE);
    const { roblox } = await run('spending', ADDRESS, BOTH);
    await pause(10);
    expect($$('.rn-spending')).toHaveLength(0);
    expect(roblox.calls).toEqual([]);
  });

  it('waits for the transactions to be drawn', async () => {
    signIn(7);
    await run('spending', ADDRESS, BOTH);
    await pause(10);
    expect($$('.rn-spending')).toHaveLength(0);
    page(PAGE);
    await vi.waitFor(() => expect($$('.rn-spending')).toHaveLength(1));
  });

  it('reads every page and adds it all up', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2025-06-15T12:00:00Z'));
    const { roblox, errors } = await addUp();
    await done();
    expect(inAll()).toEqual(['Robux 1,000', '3 purchases · since Jun 15, 2023']);
    // Twenty-four months since the first one.
    expect(facts()).toEqual([
      ['Per month', 'Robux 42'],
      ['Per purchase', 'Robux 333'],
      ['Most expensive', 'Robux 600'],
    ]);
    expect(bars('Where it went')).toEqual([
      // The hint has the name too, which the bar may cut short.
      ['Marketplace', 'Robux 600', '60%', 'Marketplace\n1 purchase'],
      ['Castle', 'Robux 300', '30%', 'Castle\n1 purchase'],
      ['Tower', 'Robux 100', '10%', 'Tower\n1 purchase'],
    ]);
    expect(labels()).toEqual(['2023', '2024', '2025']);
    expect(columns().map((each) => [each.title, each.style.getPropertyValue('--rn-share'), each.disabled])).toEqual([
      ['2023: 600 Robux', '1', false],
      ['2024: 300 Robux', '0.5', false],
      ['2025: 100 Robux', String(100 / 600), false],
    ]);
    const meter = $('.rn-spending meter');
    expect([meter.getAttribute('min'), meter.getAttribute('max'), meter.getAttribute('value')]).toEqual(['0', '600', '600']);
    expect(bars('By kind')).toEqual([['Item', 'Robux 1,000', '100%', 'Item\n3 purchases']]);
    expect(biggest()).toEqual(['Robux 600', 'Robux 300', 'Robux 100']);
    // An experience has its icon, what was bought elsewhere a sign.
    expect($$('.rn-share .rn-stand-in', block('Where it went'))).toHaveLength(1);
    expect($$('.rn-share .rn-picture:not(.rn-stand-in)', block('Where it went'))).toHaveLength(2);
    expect(note()).toBe('');
    expect(errors).toEqual([]);
    expect(
      roblox.to(PURCHASES).map(({ url }) => [url.searchParams.get('transactionType'), url.searchParams.get('cursor')]),
    ).toEqual([
      ['Purchase', null],
      ['Purchase', 'two'],
      ['TradeRobux', null],
      ['CurrencyTransfer', null],
    ]);
    const first = roblox.calls[0]?.url as URL;
    expect(first.pathname).toBe('/transaction-records/v1/users/7/transactions');
    expect(Object.fromEntries(first.searchParams)).toEqual({
      transactionType: 'Purchase',
      itemPricingType: 'PaidAndLimited',
      limit: '100',
    });
  });

  it('has what was sent to others in the sum, and says how much that is', async () => {
    const transfer = {
      created: '2025-06-02T12:00:00Z',
      currency: { amount: -50 },
      agent: { name: 'Roblox' },
      details: { counterPartyName: 'Ann' },
    };
    signIn();
    page(PAGE);
    await run('spending', ADDRESS, paged({ '': answer([sent(100, '2025-06-01T12:00:00Z')]) }, answer([]), answer([transfer])));
    await vi.waitFor(() => byName('Lifetime spending'));
    byName('Lifetime spending').click();
    await vi.waitFor(() => byName('Add it all up'));
    byName('Add it all up').click();
    await done();
    expect(inAll()[0]).toBe('Robux 150');
    expect(facts()).toContainEqual(['Sent to others', 'Robux 50']);
    expect(bars('Where it went').map(([name]) => name)).toEqual(['Tower', 'Transfer']);
  });

  it('shows the eight places that got the most, and all of them on request', async () => {
    const data = Array.from({ length: 12 }, (_, index) => sent(index + 1, '2025-06-01T12:00:00Z', `Place ${index + 1}`));
    await addUp(paged({ '': answer(data) }));
    await done();
    const most = [12, 11, 10, 9, 8, 7, 6, 5].map((id) => `Place ${id}`);
    expect(names('Where it went')).toEqual(most);
    press(byName('Show all 12'));
    expect(names('Where it went')).toHaveLength(12);
    expect(document.activeElement).toBe(byName('Show less'));
    press(byName('Show less'));
    expect(names('Where it went')).toEqual(most);
    expect(document.activeElement).toBe(byName('Show all 12'));
    expect(inAll()[0]).toBe('Robux 78');
    expect(biggest()).toEqual([12, 11, 10, 9, 8].map((amount) => `Robux ${amount}`));
  });

  it('keeps what was chosen in sight when the list gets short again', async () => {
    const data = Array.from({ length: 12 }, (_, index) => sent(index + 1, '2025-06-01T12:00:00Z', `Place ${index + 1}`));
    await addUp(paged({ '': answer(data) }));
    await done();
    byName('Show all 12').click();
    share('Where it went', 'Place 1').click();
    byName('Show less').click();
    expect(names('Where it went')).toHaveLength(9);
    expect(pressed()).toEqual(['Place 1']);
    share('Where it went', 'Place 1').click();
    expect(pressed()).toEqual([]);
    expect(things()).toHaveLength(12);
  });

  it('draws a column for every year in between, and none to press for an empty one', async () => {
    await addUp(paged({ '': answer([sent(5, '2025-06-01T12:00:00Z'), sent(10, '2022-06-01T12:00:00Z')]) }));
    await done();
    expect(labels()).toEqual(['2022', '2023', '2024', '2025']);
    expect(columns().map((each) => [each.disabled, textOf($('small', each))])).toEqual([
      [false, '10'],
      [true, ''],
      [true, ''],
      [false, '5'],
    ]);
  });

  it('says so when there are no purchases', async () => {
    await addUp(paged({ '': answer([]) }));
    await done();
    expect(textOf($('.rn-spending .rn-empty'))).toBe('No purchases with Robux.');
    expect(facts()).toEqual([]);
    expect($$('.rn-spending .rn-block')).toHaveLength(0);
  });

  it('skips a broken purchase', async () => {
    const data = [{ created: 'yesterday', currency: { amount: -5 } }, sent(40, '2025-06-01T12:00:00Z'), { currency: {} }];
    await addUp(paged({ '': answer(data) }));
    await done();
    expect(inAll()).toEqual(['Robux 40', '1 purchase · since Jun 1, 2025']);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await addUp(paged({ '': answer([sent(40, '2025-06-01T12:00:00Z', name)]) }));
    await done();
    expect(names('Where it went')).toEqual([name]);
    expect($$('.rn-spending [onerror]')).toHaveLength(0);
  });

  it('shows how far it is, and can pause and go on', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { roblox } = await addUp(paged({ '': FIRST, two: new Promise((resolve) => (late = resolve)) }));
    await vi.waitFor(() => expect(note()).toBe('2 purchases read so far · back to Jun 1, 2024'));
    expect(control()).toEqual(['Pause']);
    expect(inAll()[0]).toBe('Robux 400');
    byName('Pause').click();
    await vi.waitFor(() => expect(control()).toEqual(['Continue']));
    expect(alerts()).toEqual([]);
    expect(note()).toBe('2 purchases read so far · back to Jun 1, 2024');
    byName('Continue').click();
    expect(control()).toEqual(['Pause']);
    late(SECOND);
    await done();
    expect(inAll()).toEqual(['Robux 1,000', '3 purchases · since Jun 15, 2023']);
    // The page that was on its way was called off, and asked for again.
    expect(roblox.to(PURCHASES)).toHaveLength(5);
  });

  it('keeps the keyboard on its column while more arrives', async () => {
    let late: (value: unknown) => void = () => undefined;
    await addUp(paged({ '': FIRST, two: new Promise((resolve) => (late = resolve)) }));
    await vi.waitFor(() => expect(labels()).toEqual(['2024', '2025']));
    column('2024').focus();
    late(SECOND);
    await done();
    expect(labels()).toEqual(['2023', '2024', '2025']);
    expect(document.activeElement).toBe(column('2024'));
  });

  it('keeps the keyboard at the button that there is now', async () => {
    await start();
    press(byName('Add it all up'));
    expect(document.activeElement).toBe(byName('Pause'));
    await done();
    expect(document.activeElement).toBe(byName('Bring up to date'));
  });

  it('can be paused before anything has arrived', async () => {
    let late: (value: unknown) => void = () => undefined;
    await addUp(paged({ '': new Promise((resolve) => (late = resolve)) }));
    expect($$('.rn-spending .rn-skeleton')).toHaveLength(1);
    byName('Pause').click();
    await vi.waitFor(() => expect(control()).toEqual(['Continue']));
    expect($$('.rn-spending .rn-skeleton')).toHaveLength(0);
    late(answer([sent(5, '2025-06-01T12:00:00Z')]));
    await pause(10);
    expect(facts()).toEqual([]);
    byName('Continue').click();
    await done();
    expect(inAll()[1]).toContain('1 purchase');
  });

  it('leaves no loading bars below the message after a failure', async () => {
    await addUp(paged({ '': status(500) }));
    await vi.waitFor(() => expect(alerts()).toEqual(['Something went wrong. Try again in a moment.']));
    expect($$('.rn-spending .rn-skeleton')).toHaveLength(0);
    expect(control()).toEqual(['Continue']);
  });

  it('counts one purchase in the singular', async () => {
    await addUp(paged({ '': answer([sent(5, '2025-06-01T12:00:00Z')], 'two'), two: new Promise(() => undefined) }));
    await vi.waitFor(() => expect(note()).toBe('1 purchase read so far · back to Jun 1, 2025'));
  });

  describe('when Roblox wants a break', () => {
    const wait = () => vi.advanceTimersByTimeAsync(BREAK);

    it('says so, waits, and goes on by itself from where it was', async () => {
      const pages: Record<string, unknown> = { '': FIRST, two: status(429) };
      const { roblox } = await addUp(paged(pages));
      vi.useFakeTimers();
      await vi.waitFor(() => expect(note()).toBe('Roblox asks for a short break. This goes on by itself in a moment.'));
      expect([control(), alerts(), inAll()[0]]).toEqual([['Pause'], [], 'Robux 400']);
      pages['two'] = SECOND;
      await wait();
      vi.useRealTimers();
      await done();
      expect(inAll()[0]).toBe('Robux 1,000');
      expect(roblox.to(PURCHASES).at(-3)?.url.searchParams.get('cursor')).toBe('two');
    });

    it('can be paused in the middle of it', async () => {
      await addUp(paged({ '': status(429) }));
      await vi.waitFor(() => expect(note()).toContain('short break'));
      byName('Pause').click();
      await vi.waitFor(() => expect(control()).toEqual(['Continue']));
      expect(alerts()).toEqual([]);
    });

    it('gives up after a while', async () => {
      vi.useFakeTimers();
      await addUp(paged({ '': status(429) }));
      for (let turn = 0; turn < 7; turn++) await wait();
      await vi.waitFor(() => expect(alerts()).toEqual(['Roblox asks for a short break. Try again in a moment.']));
      expect(control()).toEqual(['Continue']);
    });
  });

  describe('the list of everything', () => {
    const buy = (name: string, amount: number, created: string, extra: object = {}) => ({
      created,
      currency: { amount: -amount, type: 'Robux' },
      agent: { name: 'Seller' },
      details: { name, type: 'DeveloperProduct', id: 5, place: { name: 'Tower', universeId: 1 } },
      ...extra,
    });
    const HAT = buy('Hat', 40, '2024-05-01T12:00:00Z', { details: { name: 'Hat', type: 'Asset', id: 7 } });
    const OLD = buy('Cap', 9, '2015-05-01T12:00:00Z', {
      currency: { amount: -9, type: 'Tickets' },
      details: { name: 'Cap', type: 'Asset', id: 8 },
    });
    const ALL = paged(
      { '': answer([buy('Coins', 10, '2025-06-03T12:00:00Z'), buy('Coins', 15, '2025-06-01T12:00:00Z'), HAT, OLD]) },
      answer([
        buy('', 30, '2023-01-01T12:00:00Z', { details: {}, agent: { name: 'Bob' } }),
        buy('', -500, '2022-01-01T12:00:00Z', { details: {} }),
      ]),
    );
    const COINS = ['Coins', 'In-experience product · Tower'];
    const chosen = () => textOf($$('.rn-spending [role=status]').at(-1));
    const search = (text: string) => {
      const input = byName<HTMLInputElement>('Search by name, experience or seller');
      input.value = text;
      input.dispatchEvent(new Event('input'));
    };

    it('has every purchase, what was given in trades, and Tickets from long ago', async () => {
      await addUp(ALL);
      await done();
      expect(things()).toEqual([
        [...COINS, 'Robux 10', 'Jun 3, 2025'],
        [...COINS, 'Robux 15', 'Jun 1, 2025'],
        ['Hat', 'Item · Seller', 'Robux 40', 'May 1, 2024'],
        ['Bob', 'Trade', 'Robux 30', 'Jan 1, 2023'],
        ['Cap', 'Item · Seller', '9 Tickets', 'May 1, 2015'],
      ]);
      expect(inAll()).toEqual(['Robux 95', '5 purchases · since May 1, 2015']);
      expect($$('.rn-spending .rn-fact').at(-1)?.title).toBe('Hat');
      expect(chosen()).toBe('5 purchases · 95 Robux');
      expect(names('Where it went')).toEqual(['Marketplace', 'Trade', 'Tower']);
      expect(months()).toEqual([
        ['June 2025', '2', 'Robux 25'],
        ['May 2024', '1', 'Robux 40'],
        ['January 2023', '1', 'Robux 30'],
        ['May 2015', '1', 'Robux 0'],
      ]);
    });

    it('can be sorted, and same things put together', async () => {
      await addUp(ALL);
      await done();
      choose('Sort', 'most');
      expect(things().map(([name]) => name)).toEqual(['Hat', 'Bob', 'Coins', 'Coins', 'Cap']);
      expect(months()).toEqual([]);
      choose('Sort', 'oldest');
      expect(things()[0]?.[0]).toBe('Cap');
      expect(months()[0]).toEqual(['May 2015', '1', 'Robux 0']);
      choose('View', 'together');
      choose('Sort', 'newest');
      expect(things()[0]).toEqual([...COINS, 'Robux 25', '2 times']);
      expect(things()).toHaveLength(4);
      // What was bought in several months would make the sum of one of them wrong.
      expect(months()).toEqual([]);
    });

    it('can be searched, and narrowed down with the bars', async () => {
      await addUp(ALL);
      await done();
      share('Where it went', 'Tower').click();
      expect(things()).toHaveLength(2);
      expect(pressed()).toEqual(['Tower']);
      expect(chosen()).toBe('2 purchases · 25 Robux');
      share('By kind', 'Item').click();
      expect(pressed()).toEqual(['Item']);
      expect(things().map(([name]) => name)).toEqual(['Hat', 'Cap']);
      share('By kind', 'Item').click();
      expect([pressed(), things().length]).toEqual([[], 5]);
      search('coins');
      await vi.waitFor(() => expect(things()).toHaveLength(2));
      search('nothing like this');
      await vi.waitFor(() => expect(textOf($('.rn-spending .rn-empty'))).toBe('Nothing matches your search.'));
      expect(byName('Save as a table').disabled).toBe(true);
    });

    it('narrows everything down to a year, and then to a month of it', async () => {
      await addUp(ALL);
      await done();
      press(column('2025'));
      expect(labels()).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
      expect(textOf($('.rn-time h3'))).toBe('2025');
      expect(textOf($('.rn-time > header .rn-robux'))).toBe('Robux 25');
      // The years are gone, so the keyboard goes to the way back.
      expect(document.activeElement).toBe(byName('All years'));
      expect(columns().filter((each) => !each.disabled)).toEqual([column('Jun')]);
      expect([chosen(), things().length]).toEqual(['2 purchases · 25 Robux', 2]);
      expect([names('Where it went'), biggest()]).toEqual([['Tower'], ['Robux 15', 'Robux 10']]);
      // The sum on top stays the one of all times.
      expect(inAll()[0]).toBe('Robux 95');

      press(column('Jun'));
      expect(pressed()).toEqual(['Jun']);
      expect(document.activeElement).toBe(column('Jun'));
      expect(things()).toHaveLength(2);
      press(column('Jun'));
      expect([pressed(), labels().length]).toEqual([[], 12]);
      expect(document.activeElement).toBe(column('Jun'));

      press(byName('All years'));
      expect(labels()[0]).toBe('2015');
      expect(document.activeElement).toBe(column('2015'));
      expect([chosen(), things().length]).toEqual(['5 purchases · 95 Robux', 5]);
    });

    it('lets go of a place that got nothing in the chosen time', async () => {
      await addUp(ALL);
      await done();
      share('Where it went', 'Tower').click();
      column('2025').click();
      expect(pressed()).toEqual(['Tower']);
      column('Jun').click();
      expect(pressed()).toEqual(['Jun', 'Tower']);
      byName('All years').click();
      column('2023').click();
      expect(pressed()).toEqual([]);
      expect(things().map(([name]) => name)).toEqual(['Bob']);
    });

    it('saves what it shows as a table', async () => {
      let blob = new Blob();
      const names: string[] = [];
      vi.spyOn(URL, 'createObjectURL').mockImplementation((made) => {
        blob = made as Blob;
        return 'blob:made';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      await addUp(ALL);
      await done();
      share('Where it went', 'Tower').click();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
      byName('Save as a table').click();
      expect(names[0]).toMatch(/^robux-spent-\d{4}-\d\d-\d\d\.csv$/);
      expect((await blob.text()).trim().split('\r\n')).toHaveLength(3);
    });

    it('shows fifty at a time, and the focus goes on at the first new one', async () => {
      const many = Array.from({ length: 60 }, (_, index) => buy(`Coin ${index}`, 1, new Date(1e12 - index * 1e6).toISOString()));
      await addUp(paged({ '': answer(many) }));
      await done();
      expect(things()).toHaveLength(50);
      byName('Show more').click();
      expect(things()).toHaveLength(60);
      expect(textOf(document.activeElement)).toContain('Coin 50');
      expect($$('.rn-spending .rn-wide')).toHaveLength(0);
      expect(months()[0]?.slice(1)).toEqual(['60', 'Robux 60']);
    });
  });

  describe('what was read', () => {
    it('is kept, and only new things are asked for the next time', async () => {
      const pages = { '': FIRST, two: SECOND };
      const first = await addUp(paged(pages));
      await done();
      await vi.waitFor(async () => expect((await stored())?.list).toHaveLength(3));
      expect((await stored())?.userId).toBe(7);
      first.stop();

      const NEW = sent(50, '2025-07-01T12:00:00Z');
      page(PAGE);
      const { roblox } = await run('spending', ADDRESS, paged({ ...pages, '': answer([NEW, ...FIRST.data], 'two') }));
      await done();
      byName('Lifetime spending').click();
      expect(roblox.to(PURCHASES)).toEqual([]);
      expect(inAll()[0]).toBe('Robux 1,000');
      expect(textOf($('.rn-spending .rn-panel-detail'))).toMatch(/^Read /);
      // Everything is there at once.
      expect([things().length, columns().length]).toEqual([3, 3]);
      byName('Bring up to date').click();
      await vi.waitFor(() => expect(inAll()[0]).toBe('Robux 1,050'));
      await done();
      // The second page was all known, and it was not asked for.
      expect(roblox.to(PURCHASES).map(({ url }) => url.searchParams.get('cursor'))).toEqual([null, null, null]);
      await vi.waitFor(async () => expect((await stored())?.list).toHaveLength(4));
    });

    it('is shown also when there is no room to keep it', async () => {
      const { errors } = await start();
      vi.spyOn(chrome.storage.local, 'set').mockRejectedValue(new Error('QUOTA_BYTES'));
      byName('Add it all up').click();
      await done();
      expect(things()).toHaveLength(3);
      await pause();
      expect(errors).toEqual([]);
    });

    it('is not kept when it is more than there is room for', async () => {
      const data = Array.from({ length: MOST_BOUGHT + 1 }, (_, index) =>
        sent(1, new Date(Date.UTC(2020, 0, 1) + index * 1000).toISOString()),
      );
      await addUp(paged({ '': answer(data) }));
      await done();
      await pause();
      expect(await stored()).toBeUndefined();
      // Thousands of purchases take a while in the made-up browser.
    }, 20_000);

    it('counts nothing twice when Roblox gives it another name later', async () => {
      const first = await addUp(
        paged({ '': answer([{ ...sent(1000, '2025-06-01T12:00:00Z'), details: { id: 5, name: 'Cool Hat', type: 'Asset' } }]) }),
      );
      await done();
      await vi.waitFor(async () => expect((await stored())?.list).toHaveLength(1));
      first.stop();
      const gone = { ...sent(1000, '2025-06-01T12:00:00Z'), details: { id: 5, name: '[ Content Deleted ]', type: 'Asset' } };
      await run('spending', ADDRESS, paged({ '': answer([gone]) }));
      await done();
      byName('Lifetime spending').click();
      byName('Bring up to date').click();
      await vi.waitFor(() => expect(control()).toEqual(['Pause']));
      await done();
      expect(inAll()[0]).toBe('Robux 1,000');
    });

    it('comes to an end, however long Roblox goes on', async () => {
      let page = 0;
      const { roblox } = await addUp({
        [PURCHASES]: () => answer(page === 0 ? [sent(5, '2025-06-01T12:00:00Z')] : [], `c${++page}`),
      });
      // A thousand answers take a while on a computer that is busy with other things.
      await vi.waitFor(() => expect(control()).toEqual(['Continue']), { timeout: 80_000 });
      expect(roblox.to(PURCHASES)).toHaveLength(1001);
    }, 90_000);

    it('is not shown to somebody else', async () => {
      const thing = { at: 1, amount: 5, tickets: 0, type: 'Asset', id: 1, name: 'Hat', place: '', universe: 0, who: '' };
      await saveElsewhere({ spent: { userId: 8, at: 1, list: [thing] } });
      await start();
      expect([control(), begin()]).toEqual([[], ['Add it all up']]);
      expect(things()).toEqual([]);
      expect(keyOf(thing)).toBe('1|5|0|Asset|1');
    });

    it('is not kept when it is only a part', async () => {
      await addUp(paged({ '': FIRST, two: status(500) }));
      await vi.waitFor(() => expect(alerts()).toHaveLength(1));
      expect(await stored()).toBeUndefined();
    });
  });

  it.each([
    [500, 'Something went wrong. Try again in a moment.'],
    [403, 'Roblox does not share this with you.'],
  ])('says what went wrong when Roblox answers %i', async (code, message) => {
    await addUp({ [PURCHASES]: status(code) });
    await vi.waitFor(() => expect(alerts()).toEqual([message]));
    expect(control()).toEqual(['Continue']);
    expect(facts()).toEqual([]);
  });

  // spending.ts: each failure is put in front of the ones that are already there.
  it('shows one message when it fails a second time', async () => {
    const { roblox } = await addUp({ [PURCHASES]: status(500) });
    await vi.waitFor(() => expect(control()).toEqual(['Continue']));
    byName('Continue').click();
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(6));
    await vi.waitFor(() => expect(control()).toEqual(['Continue']));
    expect(alerts()).toHaveLength(1);
  });

  it('leaves its tab when turned off while it is open', async () => {
    await addUp();
    await done();
    await saveElsewhere({ settings: { spending: { on: false } } });
    expect($$('.rn-spending')).toHaveLength(0);
    expect($$('.rn-tab[data-tab=spending]')).toHaveLength(0);
  });

  it('stops reading when turned off', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { roblox, errors } = await addUp(paged({ '': new Promise((resolve) => (late = resolve)), two: SECOND }));
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    const root = $('.rn-spending');
    await saveElsewhere({ settings: { spending: { on: false } } });
    expect($$('.rn-spending')).toHaveLength(0);
    late(FIRST);
    await pause(10);
    expect(roblox.to(PURCHASES)).toHaveLength(1);
    expect($$('dl', root)).toHaveLength(0);
    expect($$('button', root).map(textOf)).toEqual(['Pause']);
    expect(errors).toEqual([]);
  });
});
