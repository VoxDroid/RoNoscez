import { describe, expect, it, vi } from 'vitest';
import type { Offer } from '../../../../src/api/trades.ts';
import { swapOf } from '../../../../src/features/marketplace/tradeList.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/trades';
const PAGE = '<div class="trades-header"><h1>Trades</h1></div>';
const item = (itemName: string, recentAveragePrice: number, itemType = 'Asset') => ({
  itemName,
  itemTarget: { itemType, targetId: String(recentAveragePrice) },
  recentAveragePrice,
});
const side = (id: number, items: object[], robux = 0) => ({ user: { id }, robux, items });
const both = (a: object, b: object) => ({ participantAOffer: a, participantBOffer: b });
const trade = (id: number, name: string, state = 'Completed') => ({
  id,
  user: { id: id + 100, name: name.toLowerCase(), displayName: name },
  created: '2025-06-01T12:00:00Z',
  status: state,
});
const LISTS: Record<string, object> = {
  Completed: { data: [trade(1, 'Ann'), trade(2, 'Bob')], nextPageCursor: 'p2' },
  'Completed p2': { data: [trade(3, 'Carl')], nextPageCursor: null },
  Inbound: { data: [] },
  Inactive: { data: [trade(4, 'Dora', 'Declined'), trade(5, 'Eve', 'Something new')] },
};
const OFFERS: Record<string, object> = {
  1: both(side(7, [item('Red Hat', 100)]), side(101, [item('Crown', 150, 'Bundle')], 101)),
  // The other person made this one, so your side comes second.
  2: both(side(102, [item('Shoes', 40)]), side(7, [item('Sword', 90)])),
  3: both(side(7, [], 5), side(103, [item('Coin', 5)])),
  4: both(side(7, [item('A', 1)]), side(104, [item('B', 2)])),
  // Not yours, which cannot be told apart.
  5: both(side(105, []), side(106, [])),
};
const list = ({ url }: Call) => LISTS[[url.pathname.split('/').at(-1), url.searchParams.get('cursor')].filter(Boolean).join(' ')];
const ROUTES = {
  'trades /v1/trades/Completed': list,
  'trades /v1/trades/Inbound': list,
  'trades /v1/trades/Inactive': list,
  ...Object.fromEntries(Object.entries(OFFERS).map(([id, answer]) => [`trades /v2/trades/${id}`, answer])),
};
const TITLE = 'All trades';
const names = () => $$('dialog article .rn-row-text > a').map(textOf);
const gains = () => $$('dialog article .rn-row-side > strong').map(textOf);
/** The names and prices on one side of a trade. */
const listed = (side: number, root: ParentNode) =>
  $$('li', $$('.rn-sides > div', root)[side]).map((line) => [
    $('a', line).getAttribute('href'),
    textOf($('a', line)),
    textOf($('.rn-robux', line)),
  ]);
const note = () => textOf($('dialog .rn-note'));
const pause = () => new Promise((resolve) => setTimeout(resolve, 10));
const type = (text: string) => {
  const input = $<HTMLInputElement>('dialog input');
  input.value = text;
  input.dispatchEvent(new Event('input'));
};

async function open(routes: Record<string, unknown> = {}) {
  signIn();
  page(PAGE);
  const running = await run('tradeList', WHERE, { ...ROUTES, ...routes });
  await vi.waitFor(() => byName(TITLE));
  expect(running.roblox.calls).toHaveLength(0);
  byName(TITLE).click();
  return running;
}

describe('both sides of a trade', () => {
  const offer = (id: number, prices: number[], robux: number) =>
    side(
      id,
      prices.map((price) => item('x', price)),
      robux,
    ) as unknown as Offer;

  it('takes off what Roblox keeps only from what you get', () => {
    expect(swapOf([offer(7, [10, 20], 100), offer(8, [5], 101)], 7)).toMatchObject({ given: 130, received: 5 + 70 });
    expect(swapOf([offer(8, [5], 101), offer(7, [10, 20], 100)], 7)).toMatchObject({ given: 130, received: 5 + 70 });
  });

  it('is nothing for a trade between others, or with only one side', () => {
    expect(swapOf([offer(8, [], 0), offer(9, [], 0)], 7)).toBeNull();
    expect(swapOf([offer(7, [], 0)], 7)).toBeNull();
  });
});

describe('all trades', () => {
  it('shows what was in each trade and who got more', async () => {
    const { roblox, errors } = await open();
    await vi.waitFor(() => expect(gains()).toEqual(['You get 120 more', 'You get 50 less']));
    expect(names()).toEqual(['Ann', 'Bob']);
    expect(note()).toBe('2 of 2+');
    const [first, second] = $$('dialog article');
    // Words that also fit an offer that nobody has taken.
    expect($$('.rn-sides h3', first).map(textOf)).toEqual(['Your side', 'Their side']);
    expect(listed(0, first as Element)).toEqual([['/catalog/100/item', 'Red Hat', 'Robux 100']]);
    expect(listed(1, first as Element)).toEqual([['/bundles/150/item', 'Crown', 'Robux 150']]);
    expect(textOf($$('.rn-sides > div', first)[1])).toContain('+ 101 Robux');
    // Shut until asked for, with a word for those who do not see the pictures.
    expect($<HTMLDetailsElement>('details', first).open).toBe(false);
    expect(textOf($('summary', first))).toBe('+ 101 RobuxItems in this trade');
    expect(textOf($('.rn-row-side small', first))).toBe('100 for 220 today');
    expect([...listed(0, second as Element), ...listed(1, second as Element)].map(([, name]) => name)).toEqual([
      'Sword',
      'Shoes',
    ]);
    // What the trades looked into add up to: 120 more and 50 less.
    expect(textOf($('dialog .rn-net'))).toBe('Over 2 trades looked into, you got 70 Robux more');
    expect(roblox.calls.filter(({ method }) => method !== 'GET').every(({ url }) => url.host.startsWith('thumbnails'))).toBe(
      true,
    );
    expect(errors).toEqual([]);
  });

  it.each([
    ['less', 'you got 50 Robux less', 2],
    ['even', 'both sides are worth the same', 3],
  ])('says when the trades together came out %s', async (_, words, id) => {
    await open({ 'trades /v1/trades/Completed': { data: [trade(id, 'Zed')], nextPageCursor: null } });
    await vi.waitFor(() => expect(textOf($('dialog .rn-net'))).toBe(`Over 1 trade looked into, ${words}`));
  });

  it('adds up only completed trades, because the others did not happen', async () => {
    await open();
    await vi.waitFor(() => expect(gains()).toHaveLength(2));
    choose('Kind', 'Inactive');
    await vi.waitFor(() => expect(gains()).toEqual(['You get 1 more']));
    expect($('dialog .rn-net').hidden).toBe(true);
  });

  it('reads more after a press, and asks about each trade once', async () => {
    const { roblox } = await open();
    await vi.waitFor(() => expect(gains()).toHaveLength(2));
    await vi.waitFor(() => expect(byName('Read more').disabled).toBe(false));
    byName('Read more').click();
    await vi.waitFor(() => expect(gains()).toEqual(['You get 120 more', 'You get 50 less', 'Both sides are worth the same']));
    expect(note()).toBe('3 of 3');
    expect(byName('Read more').hidden).toBe(true);
    expect(roblox.to('trades /v2/trades/1')).toHaveLength(1);
  });

  it('finds a trade by person and by item, also while it still looks into them', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const slow = new Promise((resolve) => {
      answer = resolve;
    });
    await open({ 'trades /v2/trades/2': () => slow });
    await vi.waitFor(() => expect(note()).toBe('2 of 2+ · Looked into 1 of 2'));
    type('shoes');
    await vi.waitFor(() => expect(textOf($('dialog'))).toContain('Nothing matches'));
    answer(OFFERS[2]);
    await vi.waitFor(() => expect(names()).toEqual(['Bob']));
    expect(note()).toBe('1 of 2+');
    type('ANN');
    await vi.waitFor(() => expect(names()).toEqual(['Ann']));
    expect(gains()).toEqual(['You get 120 more']);
  });

  it('has the other kinds, with the reason when one was closed', async () => {
    const { roblox } = await open();
    await vi.waitFor(() => expect(gains()).toHaveLength(2));
    choose('Kind', 'Inbound');
    await vi.waitFor(() => expect(textOf($('dialog'))).toContain('No trades here.'));
    choose('Kind', 'Inactive');
    await vi.waitFor(() => expect(gains()).toEqual(['You get 1 more']));
    const lines = $$('dialog .rn-row-text > p').map(textOf);
    expect(lines[0]).toMatch(/^@dora · .* · Declined$/);
    // The date and the reason are kept apart from the name, or a date in Arabic is torn apart behind it.
    expect($$('bdi', $$('dialog .rn-row-text > p')[0]).map(textOf)).toEqual([expect.stringMatching(/2025$/), 'Declined']);
    expect(lines[1]).toMatch(/2025$/);
    await vi.waitFor(() => expect(roblox.to('trades /v2/trades/5')).toHaveLength(1));
    // What is known is not asked again.
    choose('Kind', 'Completed');
    expect(names()).toEqual(['Ann', 'Bob']);
    expect(roblox.to('trades /v1/trades/Completed')).toHaveLength(1);
  });

  it('stops looking when another kind is chosen, without a complaint', async () => {
    const { roblox, errors } = await open({ 'trades /v2/trades/1': () => new Promise(() => undefined) });
    await vi.waitFor(() => expect(roblox.to('trades /v2/trades/1')).toHaveLength(1));
    choose('Kind', 'Inactive');
    await vi.waitFor(() => expect(gains()).toHaveLength(1));
    await pause();
    expect($$('dialog [role=alert]')).toHaveLength(0);
    expect(byName('Read more').disabled).toBe(false);
    expect(errors).toEqual([]);
  });

  it('keeps what it has when Roblox does not answer, and goes on from there', async () => {
    let broken = true;
    const { roblox } = await open({ 'trades /v2/trades/2': () => (broken ? status(500) : OFFERS[2]) });
    await vi.waitFor(() => expect($$('dialog [role=alert]')).toHaveLength(1));
    expect(names()).toEqual(['Ann', 'Bob']);
    expect(gains()).toHaveLength(1);
    broken = false;
    byName('Try again', $('dialog')).click();
    await vi.waitFor(() => expect(gains()).toHaveLength(2));
    expect($$('dialog [role=alert]')).toHaveLength(0);
    expect(roblox.to('trades /v1/trades/Completed')).toHaveLength(1);
  });

  it('can try again when there is no list at all', async () => {
    let broken = true;
    await open({ 'trades /v1/trades/Completed': (call: Call) => (broken ? status(500) : list(call)) });
    await vi.waitFor(() => expect($$('dialog [role=alert]')).toHaveLength(1));
    expect($$('dialog .rn-skeleton')).toHaveLength(0);
    broken = false;
    byName('Try again', $('dialog')).click();
    await vi.waitFor(() => expect(names()).toEqual(['Ann', 'Bob']));
  });

  it('ends when Roblox sends the same page again, and when it is closed', async () => {
    const { roblox } = await open({
      'trades /v1/trades/Completed': { data: [trade(1, 'Ann')], nextPageCursor: 'same' },
      'trades /v2/trades/1': () => new Promise(() => undefined),
    });
    await vi.waitFor(() => expect(names()).toEqual(['Ann']));
    byName('Close', $('dialog')).click();
    await pause();
    byName(TITLE).click();
    await vi.waitFor(() => expect(names()).toEqual(['Ann']));
    expect(roblox.to('trades /v2/trades/1').length).toBeLessThanOrEqual(2);
  });

  it('is not there for somebody who is not signed in', async () => {
    page(PAGE);
    await run('tradeList', WHERE, ROUTES);
    await pause();
    expect($$('.rn')).toHaveLength(0);
  });
});
