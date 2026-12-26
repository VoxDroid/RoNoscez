import { fullPriceOf, isLimited, type Point } from '../../api/items.ts';
import { fill, h } from '../../core/dom.ts';
import { full, percent, wholeDay } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { lineChart } from '../../ui/chart.ts';
import { select } from '../../ui/controls.ts';
import { empty, type Fact, facts, loadInto, panel } from '../../ui/layout.ts';
import { robux } from '../../ui/robux.ts';
import { ITEM_ANCHOR, type ItemPage } from './facts.ts';
import { itemPanel } from './panels.ts';

const DAY = 86_400_000;
const RANGES = ['30', '90', '365', 'all'] as const;
type Range = (typeof RANGES)[number];

export function within(points: readonly Point[], range: Range, now: number): Point[] {
  if (range === 'all') return [...points];
  const from = now - Number(range) * DAY;
  return points.filter((point) => point.date >= from);
}

/** The average price per sale: a day with many sales counts for more. */
export function averagePrice(prices: readonly Point[], sales: readonly Point[]): number | null {
  if (prices.length === 0) return null;
  const count = new Map(sales.map((point) => [point.date, point.value]));
  let sum = 0;
  let weight = 0;
  for (const { date, value } of prices) {
    const times = Math.max(1, count.get(date) ?? 1);
    sum += value * times;
    weight += times;
  }
  return sum / weight;
}

/** How today's price compares with what people paid, such as -0.12 for 12% less. */
export function deal(price: number | null, average: number | null): number | null {
  return price && average ? price / average - 1 : null;
}

function dealFact(difference: number | null): Fact | null {
  if (difference === null) return null;
  const size = percent(Math.abs(difference), 1);
  const [text, tone] =
    Math.abs(difference) < 0.02
      ? [t('dealUsual'), '']
      : difference < 0
        ? [t('dealBelow', size), 'rn-good']
        : [t('dealAbove', size), 'rn-bad'];
  return { label: t('priceToday'), value: h('span', { class: tone }, text), hint: t('dealHint') };
}

export const itemHistory: Run<'itemHistory'> = async ({ api, page, signal, place, first }) => {
  const { id, type } = page as ItemPage;
  const anchor = await first(ITEM_ANCHOR);
  const item = await api.items.get(id, type, signal);
  const { collectibleItemId } = item;
  if (!isLimited(item) || !collectibleItemId) return;

  const { root, body, actions } = panel(t('priceHistory'), 'item-history');
  // Right above the box of Roblox, in which its own chart comes first.
  const remove = itemPanel(place, anchor, 'history', root);
  await whenVisible(root, signal);
  await loadInto({
    into: body,
    signal,
    load: () => api.items.history(collectibleItemId, signal),
    show: ({ prices: all, sales: given }) => {
      // A sale for nothing is how free ones were given out, and no price.
      const prices = all.filter(({ value }) => value > 0);
      if (prices.length === 0 && all.length > 0) {
        remove();
        return null;
      }
      const paid = new Set(prices.map(({ date }) => date));
      const sales = given.filter(({ date }) => paid.has(date));
      const area = h('div');
      const now = Date.now();
      const draw = (range: Range) => {
        const shown = within(prices, range, now);
        const sold = within(sales, range, now);
        const average = averagePrice(shown, sold);
        if (average === null) return fill(area, empty(t('noSales'), 'clock'));
        const total = sold.reduce((sum, point) => sum + point.value, 0);
        const lowest = shown.reduce((low, point) => Math.min(low, point.value), Number.POSITIVE_INFINITY);
        fill(
          area,
          facts(
            // What a membership saves is no better price than others paid.
            dealFact(deal(fullPriceOf(item), average)),
            { label: t('averageThen'), value: robux(Math.round(average)) },
            { label: t('lowestAverage'), value: robux(lowest) },
            {
              label: t('sales'),
              value: full(total),
              hint: t('salesPerDay', full(Math.round((total / Math.max(1, shown.length)) * 10) / 10)),
            },
          ),
          shown.length > 1 &&
            lineChart(
              shown.map((point) => ({ at: point.date, value: point.value })),
              t('priceHistory'),
              (point) => t('chartPoint', wholeDay(point.at), full(Math.round(point.value))),
              (value) => t('robuxAmount', full(Math.round(value))),
              wholeDay,
            ),
        );
      };
      const ranges = RANGES.map((value) => ({ value, label: t(`range_${value}`) }));
      root.classList.add('rn-instead');
      fill(actions, select(t('period'), ranges, '90', draw));
      draw('90');
      return area;
    },
  });
};
