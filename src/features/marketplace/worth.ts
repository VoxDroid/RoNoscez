import { PACKS, priceOfPacks } from '../../api/money.ts';
import { h } from '../../core/dom.ts';
import type { Run } from '../../core/runtime.ts';
import { isBare, isCurrency, type Price, readRate, setWorth, whyWorth, worth, worthOf } from '../../core/worth.ts';
import { rewriteRobux } from '../../ui/robux.ts';
import { isExact } from './balance.ts';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** Where Roblox writes a price: on the page of an item, on cards, in the store of an experience and next to resellers. */
const PRICES =
  '.price-row-container .text-robux-lg, .item-card-price .text-robux-tile, .store-card-price .text-robux, [class*="reseller"] .text-robux';

/** What Robux are in real money: at the price of Roblox, or at the one that somebody wrote down. */
export const realMoney: Run<'realMoney'> = async ({ api, vault, options, signal, each, place }) => {
  const drawings = new Set<() => void>();
  const use = (price: Price | null) => {
    setWorth(worthOf(options.rate, options.currency, price));
    rewriteRobux();
    for (const draw of drawings) draw();
  };
  signal.addEventListener('abort', () => {
    setWorth(null);
    rewriteRobux();
  });
  // Our own amounts say it by themselves. This is for the price that Roblox shows.
  each(PRICES, (price) => {
    const text = h('span', { class: 'rn rn-worth' });
    const onCard = price.closest('.item-card-price, .store-card-price') !== null;
    const draw = () => {
      const amount = isExact(price.textContent) ? Number(price.textContent.replace(/\D/g, '')) : 0;
      const cost = worth(amount, onCard);
      text.textContent = cost ? `≈ ${cost}` : '';
      text.title = cost ? [`≈ ${worth(amount)}`, whyWorth()].join('\n') : '';
    };
    drawings.add(draw);
    draw();
    place(text, 'after', price);
    const observer = new MutationObserver(draw);
    observer.observe(price, { childList: true, characterData: true, subtree: true });
    signal.addEventListener('abort', () => observer.disconnect());
  });

  // Before anything is known, what somebody wrote down is.
  use(null);
  const { at, price: known } = await vault.price.get();
  if (signal.aborted) return;
  use(known);
  vault.price.onChange(({ price }) => use(price), signal);
  const learn = (price: Price | null) => {
    if (price) void vault.price.set({ at: Date.now(), price });
  };
  // On the page that sells Robux, it is there already.
  each(`[${PACKS}]`, (page) => learn(priceOfPacks(page.getAttribute(PACKS) as string)));
  const now = Date.now();
  // What somebody wrote down is enough, unless it is a bare number that waits for the currency of Roblox.
  const own = readRate(options.rate);
  const enough = own !== null && (!isBare(own) || isCurrency(options.currency));
  // In a private window it would have to be asked on every page.
  if (enough || vault.price.frozen || Math.abs(now - at) < DAY) return;
  // Written down before asking, so that other tabs do not ask too, and after a failure it takes an hour.
  await vault.price.set({ at: now - DAY + HOUR, price: known });
  learn(await api.money.price(signal).catch(() => null));
};
