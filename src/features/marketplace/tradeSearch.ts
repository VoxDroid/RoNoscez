import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { searchBox } from '../../ui/controls.ts';
import { tradeBar } from './tradeBar.ts';

const OUT = 'data-rn-out';

/** Finds a trade by the name of the other person. Roblox loads more rows as the list scrolls, and those are sifted too. */
export const tradeSearch: Run<'tradeSearch'> = async ({ signal, each, place, first }) => {
  const list = await first('#trade-row-scroll-container');
  let text = '';
  const rows = () => [...list.querySelectorAll('.trade-row')];
  const status = h('p', { class: 'rn-note', role: 'status' });
  const sift = () => {
    // Another tab can be empty. Then there is nothing to find in it.
    bar.hidden = rows().length === 0;
    let found = 0;
    for (const row of rows()) {
      const fits = (row.querySelector('.text-lead') ?? row).textContent.toLowerCase().includes(text);
      row.toggleAttribute(OUT, !fits);
      if (fits) found++;
    }
    status.textContent = text ? t('foundOf', full(found), full(rows().length)) : '';
  };
  const search = searchBox(t('searchTrades'), (value) => {
    text = value.trim().toLowerCase();
    sift();
  });
  const bar = h('div', { class: 'rn rn-trade-search' }, search, status);
  bar.hidden = true;
  const heading = document.querySelector('.trades-header');
  // Before the button for all trades, also for the Tab key.
  if (heading) tradeBar(place, heading, bar, 'prepend');
  else place(bar, 'before', list);
  each('#trade-row-scroll-container .trade-row', sift);
  const tabs = new MutationObserver(sift);
  tabs.observe(list, { childList: true, subtree: true });
  signal.addEventListener('abort', () => {
    tabs.disconnect();
    for (const row of rows()) row.removeAttribute(OUT);
  });
};
