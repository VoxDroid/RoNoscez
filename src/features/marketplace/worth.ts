import { h } from '../../core/dom.ts';
import { money } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { setRate, worth } from '../../core/worth.ts';
import { isExact } from './balance.ts';

/** What Robux are in real money, at the price that somebody paid for theirs. */
export const realMoney: Run<'realMoney'> = ({ options, signal, each, place }) => {
  setRate(options.rate);
  signal.addEventListener('abort', () => setRate(''));
  // Our own amounts say it by themselves. This is for the price that Roblox shows.
  each('.price-row-container .text-robux-lg', (price) => {
    const text = isExact(price.textContent) && worth(Number(price.textContent.replace(/\D/g, '')), money);
    if (text) place(h('span', { class: 'rn rn-worth', title: t('worthHint') }, `≈ ${text}`), 'after', price);
  });
};
