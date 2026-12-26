import { describe, expect, it, vi } from 'vitest';
import { Watcher } from '../../../../src/core/watch.ts';
import { byMonth, moneyTab } from '../../../../src/features/marketplace/money.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { pause, saveElsewhere } from './fixtures.ts';

const PAGE = '<div class="user-transactions-container"><div class="container-header"></div><p id="roblox">Theirs</p></div>';
const NAMES = { transactions: 'All transactions', spending: 'Lifetime spending' };

/** The tab of one feature, put in the page the way the runtime does it. */
function tab(watcher: Watcher, which: keyof typeof NAMES) {
  const controller = new AbortController();
  const opened = vi.fn();
  const view = moneyTab(
    (node, where, anchor) => watcher.keep(node, where, anchor, controller.signal),
    $('.container-header'),
    controller.signal,
    { tab: which, label: NAMES[which], opened },
  );
  return { view, opened, off: () => controller.abort() };
}

const tabs = () => $$('.rn-money [role=tab]').map(textOf);
const shown = () => $('.rn-money').dataset['view'];
const selected = () =>
  $$('.rn-money [role=tab]').map((button) => [button.getAttribute('aria-selected'), button.getAttribute('tabindex')]);
const views = () => $$('.rn-money .rn-view').map((view) => [view.getAttribute('aria-label'), view.hidden]);
function press(key: string, on: Element, extra: KeyboardEventInit = {}, trusted = true): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
  Object.defineProperty(event, 'isTrusted', { value: trusted });
  on.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('the tabs of the page of transactions', () => {
  it.each([[['transactions', 'spending'] as const], [['spending', 'transactions'] as const]])(
    'stand in one order, whichever is there first: %j',
    (order) => {
      page(PAGE);
      const watcher = new Watcher(document);
      for (const which of order) tab(watcher, which);
      expect($$('.rn-money')).toHaveLength(1);
      expect($('.container-header').nextElementSibling).toBe($('.rn-money'));
      expect(tabs()).toEqual(['Overview', 'All transactions', 'Lifetime spending']);
      expect(selected()).toEqual([
        ['true', '0'],
        ['false', '-1'],
        ['false', '-1'],
      ]);
      expect(views().map(([, hidden]) => hidden)).toEqual([true, true]);
    },
  );

  it('shows one view at a time, and says when it is looked at for the first time', () => {
    page(PAGE);
    const watcher = new Watcher(document);
    const list = tab(watcher, 'transactions');
    const sum = tab(watcher, 'spending');
    expect([list.opened.mock.calls.length, sum.opened.mock.calls.length]).toEqual([0, 0]);
    byName('All transactions').click();
    expect(shown()).toBe('transactions');
    expect(views()).toEqual([
      ['All transactions', false],
      ['Lifetime spending', true],
    ]);
    byName('Overview').click();
    byName('All transactions').click();
    expect([list.opened.mock.calls.length, sum.opened.mock.calls.length]).toEqual([1, 0]);
    byName('Lifetime spending').click();
    expect([shown(), sum.opened.mock.calls.length]).toEqual(['spending', 1]);
  });

  it('moves between the tabs with the arrow keys, around the ends', () => {
    page(PAGE);
    const watcher = new Watcher(document);
    const list = tab(watcher, 'transactions');
    tab(watcher, 'spending');
    byName('Overview').focus();
    const at = () => [textOf(document.activeElement), shown()];
    expect(press('ArrowRight', document.activeElement as Element)).toBe(true);
    expect(at()).toEqual(['All transactions', 'transactions']);
    expect(list.opened).toHaveBeenCalledTimes(1);
    press('ArrowRight', document.activeElement as Element);
    press('ArrowRight', document.activeElement as Element);
    expect(at()).toEqual(['Overview', 'overview']);
    press('ArrowLeft', document.activeElement as Element);
    expect(at()).toEqual(['Lifetime spending', 'spending']);
    expect(selected()[2]).toEqual(['true', '0']);
  });

  it('leaves other keys, keys of the browser, other places and made-up presses alone', () => {
    page(PAGE);
    tab(new Watcher(document), 'spending');
    const first = byName('Overview');
    expect(press('a', first)).toBe(false);
    expect(press('ArrowLeft', first, { altKey: true })).toBe(false);
    expect(press('ArrowLeft', first, { ctrlKey: true })).toBe(false);
    expect(press('ArrowLeft', first, { metaKey: true })).toBe(false);
    expect(press('ArrowRight', $('.rn-view'))).toBe(false);
    expect(press('ArrowRight', first, {}, false)).toBe(false);
    expect(shown()).toBe('overview');
  });

  it('goes back to the overview when the feature of the open tab leaves, and keeps the other one', () => {
    page(PAGE);
    const watcher = new Watcher(document);
    const list = tab(watcher, 'transactions');
    tab(watcher, 'spending');
    byName('All transactions').click();
    list.off();
    expect(tabs()).toEqual(['Overview', 'Lifetime spending']);
    // At once, without waiting for anything to be put back.
    expect($('.rn-money').isConnected).toBe(true);
    expect([shown(), views().length]).toEqual(['overview', 1]);
    expect(list.opened).toHaveBeenCalledTimes(1);
  });

  it('keeps the view of one feature when the other one leaves', () => {
    page(PAGE);
    const watcher = new Watcher(document);
    const list = tab(watcher, 'transactions');
    const sum = tab(watcher, 'spending');
    byName('Lifetime spending').click();
    list.off();
    expect([shown(), views()]).toEqual(['spending', [['Lifetime spending', false]]]);
    sum.off();
    expect($$('.rn')).toHaveLength(0);
  });

  it('stays through any number of times that one is turned off and on', async () => {
    page(PAGE);
    const watcher = new Watcher(document);
    tab(watcher, 'spending');
    for (let turn = 0; turn < 8; turn++) {
      tab(watcher, 'transactions').off();
      await pause();
    }
    tab(watcher, 'transactions');
    await pause();
    expect(tabs()).toEqual(['Overview', 'All transactions', 'Lifetime spending']);
    expect($$('.rn-money')).toHaveLength(1);
  });

  it('works with both features as the extension runs them, also when one is turned off and on', async () => {
    signIn(7);
    page(PAGE);
    const { roblox, errors } = await run('transactions', 'https://www.roblox.com/transactions', {}, {}, ['spending']);
    await vi.waitFor(() => expect(tabs()).toEqual(['Overview', 'All transactions', 'Lifetime spending']));
    byName('Lifetime spending').click();
    await saveElsewhere({ settings: { transactions: { on: true }, spending: { on: false } } });
    await vi.waitFor(() => expect(tabs()).toEqual(['Overview', 'All transactions']));
    expect(shown()).toBe('overview');
    await saveElsewhere({ settings: { transactions: { on: true }, spending: { on: true } } });
    await vi.waitFor(() => expect(tabs()).toEqual(['Overview', 'All transactions', 'Lifetime spending']));
    expect($$('.rn-money')).toHaveLength(1);
    await saveElsewhere({ settings: { transactions: { on: false }, spending: { on: false } } });
    await pause(10);
    expect($$('.rn')).toHaveLength(0);
    // Other features come on with the settings. Nothing was looked at, so nothing was read about money.
    expect(roblox.to('apis /transaction-records/v1/users/7/transactions')).toEqual([]);
    expect(errors).toEqual([]);
  });
});

describe('lines under their months', () => {
  const lines = [
    ['2025-06-20T12:00:00Z', 1],
    ['2025-06-10T12:00:00Z', 2],
    ['2025-05-20T12:00:00Z', 4],
    ['2025-05-10T12:00:00Z', 8],
    ['2024-05-10T12:00:00Z', 16],
  ] as const;
  const made = (limit: number, unread = false) =>
    byMonth(
      lines,
      limit,
      ([date]) => Date.parse(date),
      (part) => part.reduce((sum, [, amount]) => sum + amount, 0),
      ([, amount]) => `line ${amount}`,
      unread,
    ).map((month) => [
      textOf($('h3', month)),
      textOf($('header small', month)),
      textOf($('header', month).lastChild as Element),
      $$('li', month).map(textOf),
    ]);

  it('say when a month goes on in what was not read yet', () => {
    const counts = (limit: number, unread: boolean) => made(limit, unread).map(([, count]) => count);
    expect(counts(50, true)).toEqual(['2', '2', '1+']);
    // The older months are not shown yet, so this one is whole.
    expect(counts(1, true)).toEqual(['2']);
    expect(counts(50, false)).toEqual(['2', '2', '1']);
    expect(byMonth([], 50, Number, () => null, String, true)).toEqual([]);
  });

  it('tells the sum of that month that there is more of it', () => {
    const open: boolean[] = [];
    byMonth(
      [Date.parse('2025-06-02'), Date.parse('2025-05-02')],
      50,
      Number,
      (_, more) => {
        open.push(more);
        return 'sum';
      },
      String,
      true,
    );
    expect(open).toEqual([false, true]);
  });

  it('has every month with its number of lines and its sum', () => {
    expect(made(10)).toEqual([
      ['June 2025', '2', '3', ['line 1', 'line 2']],
      ['May 2025', '2', '12', ['line 4', 'line 8']],
      ['May 2024', '1', '16', ['line 16']],
    ]);
  });

  it('counts also what is not shown yet, and leaves out months that have not begun', () => {
    expect(made(3)).toEqual([
      ['June 2025', '2', '3', ['line 1', 'line 2']],
      ['May 2025', '2', '12', ['line 4']],
    ]);
    expect(made(2)).toEqual([['June 2025', '2', '3', ['line 1', 'line 2']]]);
    expect(made(0)).toEqual([]);
  });
});
