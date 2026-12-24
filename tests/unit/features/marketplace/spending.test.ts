import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import type { Purchase } from '../../../../src/api/money.ts';
import { summarise } from '../../../../src/features/marketplace/spending.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { pause, read, saveElsewhere } from './fixtures.ts';

const ADDRESS = 'https://www.roblox.com/transactions';
const PURCHASES = 'apis /transaction-records/v1/users/*/transactions';
const PAGE =
  '<div id="transactions-web-app"><div class="user-transactions-container"><div class="container-header"></div></div></div>';

const at = (date: string) => Date.parse(date);

/** A purchase as the API layer hands it on. */
function bought(amount: number, date: string, place: string | null = null, agent: string | null = null): Purchase {
  return {
    created: at(date),
    currency: { amount },
    agent: agent === null ? null : { name: agent },
    details: { name: 'Thing', type: 'Asset', place: place === null ? null : { name: place, universeId: 1 } },
    isPending: false,
  };
}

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

/** Answers by cursor; `''` is the first page. */
function paged(pages: Record<string, unknown>) {
  return { [PURCHASES]: (call: { url: URL }) => pages[call.url.searchParams.get('cursor') ?? ''] };
}
const BOTH = paged({ '': FIRST, two: SECOND });

const facts = () => read('.rn-spending');
const note = () => textOf(document.querySelector('.rn-spending [role=status]'));
const control = () => $$('.rn-spending .rn-panel-actions button').map(textOf);
const alerts = () => $$('.rn-spending [role=alert]').map((alert) => textOf($('p', alert)));
const done = () => vi.waitFor(() => expect(control()).toEqual([]));
const bars = (title: string) => {
  const section = $$('.rn-spending .rn-bars').find((each) => textOf($('h3', each)) === title) as HTMLElement;
  return $$('.rn-bar', section).map((bar) => [
    textOf($(':scope > span', bar)),
    textOf($('.rn-robux', bar)),
    textOf($('small', bar)),
    bar.title,
  ]);
};

async function start(routes: Record<string, unknown> = BOTH) {
  signIn(7);
  page(PAGE);
  const running = await run('spending', ADDRESS, routes);
  await vi.waitFor(() => expect($$('.rn-spending')).toHaveLength(1));
  return running;
}

async function addUp(routes: Record<string, unknown> = BOTH) {
  const running = await start(routes);
  byName('Add it up').click();
  return running;
}

describe('summarise', () => {
  it('is empty for no purchases', () => {
    expect(summarise([])).toEqual({ total: 0, count: 0, since: null, places: [], years: [] });
  });

  it('adds up by place, else by seller, and by year', () => {
    const summary = summarise([
      bought(-10, '2024-03-01T12:00:00Z', 'Tower', 'Ignored'),
      bought(-20, '2026-03-01T12:00:00Z', 'Tower'),
      bought(-50, '2022-03-01T12:00:00Z', null, 'Hat maker'),
      bought(5, '2025-03-01T12:00:00Z', '', 'Hat maker'),
      bought(-1, '2025-03-02T12:00:00Z', null, ''),
      bought(-2, '2025-03-03T12:00:00Z'),
    ]);
    expect(summary).toEqual({
      total: 88,
      count: 6,
      since: at('2022-03-01T12:00:00Z'),
      places: [
        { name: 'Hat maker', amount: 55, count: 2 },
        { name: 'Tower', amount: 30, count: 2 },
        { name: 'Unknown', amount: 3, count: 2 },
      ],
      years: [
        { name: '2026', amount: 20, count: 1 },
        { name: '2025', amount: 8, count: 3 },
        { name: '2024', amount: 10, count: 1 },
        { name: '2022', amount: 50, count: 1 },
      ],
    });
  });

  it('never loses or invents a Robux', async () => {
    const purchase = fc
      .record({
        amount: fc.integer({ min: -100_000, max: 100_000 }),
        year: fc.integer({ min: 2008, max: 2026 }),
        place: fc.option(fc.string()),
      })
      .map(({ amount, year, place }) => bought(amount, `${year}-06-15T12:00:00Z`, place));
    await fc.assert(
      fc.property(fc.array(purchase), (list) => {
        const { total, count, places, years } = summarise(list);
        for (const shares of [places, years]) {
          expect(shares.reduce((sum, share) => sum + share.amount, 0)).toBe(total);
          expect(shares.reduce((sum, share) => sum + share.count, 0)).toBe(count);
        }
      }),
    );
  });
});

describe('spending', () => {
  it('asks Roblox nothing until it is told to', async () => {
    const { roblox } = await start();
    expect($('.container-header').nextElementSibling).toBe($('.rn-spending'));
    expect(textOf($('.rn-spending h2'))).toBe('Your spending');
    expect(textOf($('.rn-spending .rn-note'))).toMatch(/^Adds up everything you bought.*Nothing leaves your browser\.$/);
    expect(control()).toEqual(['Add it up']);
    expect(roblox.calls).toEqual([]);
  });

  it('stops with a message when Roblox sends it in a circle', async () => {
    const { roblox } = await addUp(paged({ '': FIRST, two: answer([sent(1, '2023-06-15T12:00:00Z')], 'two') }));
    await vi.waitFor(() => expect(alerts()).toHaveLength(1));
    expect(control()).toEqual(['Continue']);
    expect(roblox.calls).toHaveLength(2);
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
    const { roblox, errors } = await addUp();
    await done();
    expect(facts()).toEqual([
      ['Spent', 'Robux 1,000'],
      ['Purchases', '3'],
      ['Since', 'Jun 15, 2023'],
    ]);
    expect(bars('Where it went')).toEqual([
      ['Hat maker', 'Robux 600', '60%', '1 purchase'],
      ['Castle', 'Robux 300', '30%', '1 purchase'],
      ['Tower', 'Robux 100', '10%', '1 purchase'],
    ]);
    expect(bars('By year')).toEqual([
      ['2025', 'Robux 100', '10%', '1 purchase'],
      ['2024', 'Robux 300', '30%', '1 purchase'],
      ['2023', 'Robux 600', '60%', '1 purchase'],
    ]);
    const meter = $('.rn-spending meter');
    expect([meter.getAttribute('min'), meter.getAttribute('max'), meter.getAttribute('value')]).toEqual(['0', '1000', '600']);
    expect($$('.rn-spending [role=status]')).toHaveLength(0);
    expect(errors).toEqual([]);
    expect(roblox.to(PURCHASES).map((call) => call.url.searchParams.get('cursor'))).toEqual([null, 'two']);
    const first = roblox.calls[0]?.url as URL;
    expect(first.pathname).toBe('/transaction-records/v1/users/7/transactions');
    expect(Object.fromEntries(first.searchParams)).toEqual({
      transactionType: 'Purchase',
      itemPricingType: 'PaidAndLimited',
      limit: '100',
    });
  });

  it('shows the ten places that got the most', async () => {
    const data = Array.from({ length: 12 }, (_, index) => sent(index + 1, '2025-06-01T12:00:00Z', `Place ${index + 1}`));
    await addUp(paged({ '': answer(data) }));
    await done();
    expect(bars('Where it went').map(([name]) => name)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((id) => `Place ${id}`));
    expect(facts()[0]).toEqual(['Spent', 'Robux 78']);
  });

  it.each([
    ['there are no purchases', []],
    ['everything was free', [sent(0, '2025-06-01T12:00:00Z')]],
  ])('says so when %s', async (_, data) => {
    await addUp(paged({ '': answer(data) }));
    await done();
    expect(textOf($('.rn-spending .rn-empty'))).toBe('No purchases with Robux.');
    expect(facts()).toEqual([]);
  });

  it('skips a broken purchase', async () => {
    const data = [{ created: 'yesterday', currency: { amount: -5 } }, sent(40, '2025-06-01T12:00:00Z'), { currency: {} }];
    await addUp(paged({ '': answer(data) }));
    await done();
    expect(facts().slice(0, 2)).toEqual([
      ['Spent', 'Robux 40'],
      ['Purchases', '1'],
    ]);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await addUp(paged({ '': answer([sent(40, '2025-06-01T12:00:00Z', name)]) }));
    await done();
    expect(bars('Where it went')[0]?.[0]).toBe(name);
    expect($$('.rn-spending img')).toHaveLength(0);
  });

  it('shows how far it is, and can pause and go on', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { roblox } = await addUp(paged({ '': FIRST, two: new Promise((resolve) => (late = resolve)) }));
    await vi.waitFor(() => expect(note()).toBe('2 purchases read so far'));
    expect(control()).toEqual(['Pause']);
    expect(facts()[0]).toEqual(['Spent', 'Robux 400']);
    byName('Pause').click();
    await vi.waitFor(() => expect(control()).toEqual(['Continue']));
    expect(alerts()).toEqual([]);
    expect(note()).toBe('2 purchases read so far');
    byName('Continue').click();
    expect(control()).toEqual(['Pause']);
    late(SECOND);
    await done();
    expect(facts().slice(0, 2)).toEqual([
      ['Spent', 'Robux 1,000'],
      ['Purchases', '3'],
    ]);
    expect(roblox.to(PURCHASES)).toHaveLength(2);
  });

  it('can be paused before anything has arrived', async () => {
    let late: (value: unknown) => void = () => undefined;
    await addUp(paged({ '': new Promise((resolve) => (late = resolve)) }));
    byName('Pause').click();
    await vi.waitFor(() => expect(control()).toEqual(['Continue']));
    late(answer([sent(5, '2025-06-01T12:00:00Z')]));
    await pause(10);
    expect(facts()).toEqual([]);
    byName('Continue').click();
    await done();
    expect(facts()[1]).toEqual(['Purchases', '1']);
  });

  it('counts one purchase in the singular', async () => {
    await addUp(paged({ '': answer([sent(5, '2025-06-01T12:00:00Z')], 'two'), two: new Promise(() => undefined) }));
    await vi.waitFor(() => expect(note()).toBe('1 purchase read so far'));
  });

  it('says that Roblox wants a break, and goes on from where it was', async () => {
    const pages: Record<string, unknown> = { '': FIRST, two: status(429) };
    const { roblox } = await addUp(paged(pages));
    await vi.waitFor(() => expect(alerts()).toEqual(['Roblox asks for a short break. Try again in a moment.']));
    expect(control()).toEqual(['Continue']);
    expect(facts()[1]).toEqual(['Purchases', '2']);
    expect(roblox.to(PURCHASES)).toHaveLength(4);
    pages['two'] = SECOND;
    byName('Continue').click();
    await done();
    expect(alerts()).toEqual([]);
    expect(facts()[1]).toEqual(['Purchases', '3']);
    expect(roblox.to(PURCHASES).at(-1)?.url.searchParams.get('cursor')).toBe('two');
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

  it('stops reading when turned off', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { roblox, errors } = await addUp(paged({ '': new Promise((resolve) => (late = resolve)), two: SECOND }));
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(1));
    const root = $('.rn-spending');
    await saveElsewhere({ settings: { spending: { on: false } } });
    expect($$('.rn-spending')).toHaveLength(0);
    late(FIRST);
    await pause(10);
    expect(roblox.calls.filter((call) => call.url.pathname.includes('transaction'))).toHaveLength(1);
    expect($$('dl', root)).toHaveLength(0);
    expect($$('button', root).map(textOf)).toEqual(['Pause']);
    expect(errors).toEqual([]);
  });
});
