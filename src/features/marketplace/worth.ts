import { h } from '../../core/dom.ts';
import { money } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { setRate, worth } from '../../core/worth.ts';
import { rewriteRobux } from '../../ui/robux.ts';
import { isExact } from './balance.ts';

/** What Robux are in real money, at the price that somebody paid for theirs. */
export const realMoney: Run<'realMoney'> = ({ options, signal, each, place }) => {
  const use = (rate: string) => {
    setRate(rate);
    rewriteRobux();
  };
  use(options.rate);
  signal.addEventListener('abort', () => use(''));
  // Our own amounts say it by themselves. This is for the price that Roblox shows.
  each('.price-row-container .text-robux-lg', (price) => {
    const text = h('span', { class: 'rn rn-worth', title: t('worthHint') });
    const draw = () => {
      const cost = isExact(price.textContent) && worth(Number(price.textContent.replace(/\D/g, '')), money);
      text.textContent = cost ? `≈ ${cost}` : '';
    };
    draw();
    place(text, 'after', price);
    const observer = new MutationObserver(draw);
    observer.observe(price, { childList: true, characterData: true, subtree: true });
    signal.addEventListener('abort', () => observer.disconnect());
  });
};
