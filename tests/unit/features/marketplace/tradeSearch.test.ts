import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';

const row = (name: string) => `<div class="trade-row"><span class="text-lead">${name}</span><i>Jan 1</i></div>`;
const visible = () => $$('.trade-row:not([data-rn-out])').map((item) => textOf($('.text-lead', item)));
const open = (rows: string) => {
  page(`<div class="col"><div id="trade-row-scroll-container">${rows}</div></div>`);
  return run('tradeSearch', 'https://www.roblox.com/trades');
};
async function type(text: string) {
  const input = byName<HTMLInputElement>('Search by name');
  input.value = text;
  input.dispatchEvent(new Event('input'));
}

describe('trade search', () => {
  it('finds trades by name, also those that are loaded later', async () => {
    const { stop, errors } = await open(row('Ann') + row('Bob'));
    await vi.waitFor(() => byName('Search by name'));
    await type(' AN ');
    await vi.waitFor(() => expect(visible()).toEqual(['Ann']));
    expect(textOf($('.rn-trade-search [role=status]'))).toBe('1 of 2');
    $('#trade-row-scroll-container').insertAdjacentHTML('beforeend', row('Hannah') + row('Jan 1') + row('Carl'));
    await vi.waitFor(() => expect(visible()).toEqual(['Ann', 'Hannah', 'Jan 1']));
    await type('');
    await vi.waitFor(() => expect(visible()).toHaveLength(5));
    expect(textOf($('.rn-trade-search [role=status]'))).toBe('');
    await type('bob');
    await vi.waitFor(() => expect(visible()).toEqual(['Bob']));
    stop();
    expect(visible()).toHaveLength(5);
    expect(errors).toEqual([]);
  });

  it('stands in the row under the heading of the page', async () => {
    page('<div class="trades-header"><h1>Trades</h1></div>');
    await open(row('Ann'));
    await vi.waitFor(() => expect($('.trades-header + .rn-trades-bar > .rn-trade-search')).toBeDefined());
  });

  it.each([
    ['together', true],
    ['after it', false],
  ])('comes before All trades, also for the Tab key, when its list is there %s', async (_, ready) => {
    signIn(7);
    page('<div class="trades-header"><h1>Trades</h1></div>');
    const list = `<div class="col"><div id="trade-row-scroll-container">${row('Ann')}</div></div>`;
    if (ready) page(list);
    await run('tradeSearch', 'https://www.roblox.com/trades', {}, {}, ['tradeList']);
    await vi.waitFor(() => byName('All trades'));
    if (!ready) page(list);
    await vi.waitFor(() => expect($$('.rn-trades-bar > *')).toHaveLength(2));
    expect([...$('.rn-trades-bar').children].map((child) => child.className)).toEqual([
      expect.stringContaining('rn-trade-search'),
      expect.stringContaining('rn-trades-all'),
    ]);
  });

  it('is not there without trades, until there is one', async () => {
    await open('');
    await vi.waitFor(() => expect($('.rn-trade-search').hidden).toBe(true));
    $('#trade-row-scroll-container').innerHTML = '<div class="trade-row">Dan</div>';
    await vi.waitFor(() => expect($('.rn-trade-search').hidden).toBe(false));
    await type('dan');
    await vi.waitFor(() => expect(textOf($('.rn-trade-search [role=status]'))).toBe('1 of 1'));
    // Another tab, with nothing in it.
    $('.trade-row').remove();
    await vi.waitFor(() => expect($('.rn-trade-search').hidden).toBe(true));
  });
});
