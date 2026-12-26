import type { Offer, Thing, Trade, TradeKind } from '../../api/trades.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { day, full, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { icon } from '../../ui/icons.ts';
import { empty, failure, moreList, skeleton } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { robux as amount } from '../../ui/robux.ts';
import { tradeBar } from './tradeBar.ts';
import { afterFee } from './trades.ts';

export interface Swap {
  mine: Offer;
  theirs: Offer;
  /** By average price, and without the part of the Robux that Roblox keeps. */
  given: number;
  received: number;
}

/** Both sides of a trade as you see it, or null when you are not in it. */
export function swapOf(offers: readonly Offer[], me: number): Swap | null {
  const mine = offers.find(({ user }) => user.id === me);
  const theirs = offers.find(({ user }) => user.id !== me);
  if (!mine || !theirs) return null;
  const items = (offer: Offer) => offer.items.reduce((sum, item) => sum + item.recentAveragePrice, 0);
  return { mine, theirs, given: items(mine) + mine.robux, received: items(theirs) + afterFee(theirs.robux) };
}

/** What a list knows so far. */
interface Pile {
  trades: Trade[];
  cursor: string | null;
  complete: boolean;
}

/** All of your trades with what was in them, to search by person or by item. */
export const tradeList: Run<'tradeList'> = async ({ api, signal, place, first }) => {
  const heading = await first('.trades-header');
  const me = currentUser();
  if (!me) return;

  const open = () => {
    const closing = new AbortController();
    const here = AbortSignal.any([signal, closing.signal]);
    const piles = new Map<TradeKind, Pile>();
    /** What is in each trade, null when that cannot be told. */
    const swaps = new Map<number, Swap | null>();
    /** The rows that wait for what is in them. */
    const waiting = new Map<number, () => void>();
    const reasons = new Map<string, string>(
      (['Declined', 'Expired', 'Countered', 'RejectedDueToError'] as const).map((value) => [value, t(`tradeStatus_${value}`)]),
    );
    let kind: TradeKind = 'Completed';
    let text = '';
    let reading: AbortController | null = null;

    const status = h('p', { class: 'rn-note', role: 'status' });
    const net = h('p', { class: 'rn-note rn-net' });
    /** What all completed trades that were looked into gained or lost. The others never happened. */
    const sum = () => {
      const done = (piles.get('Completed')?.trades ?? []).flatMap(({ id }) => swaps.get(id) ?? []);
      net.hidden = kind !== 'Completed' || done.length === 0;
      if (net.hidden) return;
      const gain = done.reduce((total, swap) => total + swap.received - swap.given, 0);
      net.className = `rn-note rn-net${gain > 0 ? ' rn-good' : gain < 0 ? ' rn-bad' : ''}`;
      const [amount, trades] = [full(Math.abs(gain)), done.length];
      net.textContent =
        gain > 0
          ? plural('tradeNetMore', trades, amount)
          : gain < 0
            ? plural('tradeNetLess', trades, amount)
            : plural('tradeNetEven', trades);
    };
    const problem = h('div');
    const list = h('div');
    const more = button({ label: t('readMore'), onClick: () => void read(true) });
    more.classList.add('rn-wide');

    const kindOf = (item: Thing) => (item.itemTarget.itemType === 'Bundle' ? 'bundles' : 'catalog');
    const pictureOf = ({ itemTarget }: Thing) =>
      picture(api.thumbnails.get(itemTarget.itemType === 'Bundle' ? 'BundleThumbnail' : 'Asset', itemTarget.targetId));
    const robuxLine = (robux: number) => robux > 0 && h('span', { class: 'rn-swap-robux' }, `+ ${t('robuxAmount', full(robux))}`);
    /** The pictures of one side, as a glance. Their names are in the lists that open below. */
    const glance = ({ items, robux }: Offer) => [items.map(pictureOf), robuxLine(robux)];
    /** One side in words: every item with its picture, name and price. */
    const side = (title: string, { items, robux }: Offer) =>
      h(
        'div',
        {},
        h('h3', {}, title),
        h(
          'ul',
          {},
          items.map((item) =>
            h(
              'li',
              {},
              pictureOf(item),
              h('a', { href: `/${kindOf(item)}/${item.itemTarget.targetId}/item`, title: item.itemName }, item.itemName),
              amount(item.recentAveragePrice),
            ),
          ),
        ),
        robuxLine(robux),
      );

    const row = (trade: Trade) => {
      const glances = h('summary', { class: 'rn-swap' });
      const sides = h('div', { class: 'rn-sides' });
      const items = h('details', { class: 'rn-traded', hidden: true }, glances, sides);
      const worth = h('div', { class: 'rn-row-side' });
      const write = () => {
        const swap = swaps.get(trade.id);
        if (!swap) return;
        const gain = swap.received - swap.given;
        items.hidden = false;
        fill(
          glances,
          glance(swap.mine),
          icon('arrow', 16),
          glance(swap.theirs),
          h('span', { class: 'rn-hidden' }, t('tradeItems')),
        );
        fill(sides, side(t('tradeGave'), swap.mine), side(t('tradeGot'), swap.theirs));
        fill(
          worth,
          h(
            'strong',
            { class: gain > 0 ? 'rn-good' : gain < 0 && 'rn-bad', title: t('tradeHint') },
            gain > 0 ? t('tradeMore', full(gain)) : gain < 0 ? t('tradeLess', full(-gain)) : t('tradeEven'),
          ),
          h('small', {}, t('tradeFor', full(swap.given), full(swap.received))),
        );
      };
      if (swaps.has(trade.id)) write();
      else waiting.set(trade.id, write);
      const reason = reasons.get(trade.status);
      return h(
        'article',
        { class: 'rn-row rn-person' },
        picture(api.thumbnails.get('AvatarHeadShot', trade.user.id), 'round'),
        h(
          'div',
          { class: 'rn-row-text' },
          h('a', { href: `/users/${trade.user.id}/profile` }, trade.user.displayName),
          h(
            'p',
            { title: moment(trade.created) },
            `@${trade.user.name}`,
            // Each in a box of its own: after a name, a line runs from left to right and tears a date in Arabic apart.
            [day(trade.created), reason].map((part) => part && [' · ', h('bdi', {}, part)]),
          ),
          items,
        ),
        worth,
      );
    };

    const fits = ({ id, user }: Trade) => {
      const swap = swaps.get(id);
      const names = swap ? [...swap.mine.items, ...swap.theirs.items].map((item) => item.itemName) : [];
      return [user.name, user.displayName, ...names].join('\n').toLowerCase().includes(text);
    };
    const count = (pile: Pile, found: number) => {
      sum();
      const known = pile.trades.filter(({ id }) => swaps.has(id)).length;
      const all = pile.trades.length;
      status.textContent = [
        t('foundOf', full(found), `${full(all)}${pile.complete ? '' : '+'}`),
        known < all && t('tradesLooked', full(known), full(all)),
      ]
        .filter(Boolean)
        .join(' · ');
    };
    const draw = () => {
      const pile = piles.get(kind);
      more.hidden = !pile || pile.complete;
      sum();
      if (!pile) return;
      const found = pile.trades.filter(fits);
      waiting.clear();
      count(pile, found.length);
      fill(list, found.length > 0 ? moreList(found, row, 25, 'rn-rows') : empty(t(text ? 'nothingMatches' : 'noTrades')));
    };

    /** Reads the next trades, or the first ones of a kind, and then what is in each. Choosing another kind stops it. */
    const read = async (next: boolean) => {
      reading?.abort();
      const mine = new AbortController();
      reading = mine;
      const scope = AbortSignal.any([here, mine.signal]);
      const wanted = kind;
      const pile = piles.get(wanted) ?? { trades: [], cursor: null, complete: false };
      fill(problem);
      more.disabled = true;
      if (!piles.has(wanted)) {
        status.textContent = '';
        fill(list, skeleton(4));
      }
      try {
        if (next || !piles.has(wanted)) {
          const page = await api.trades.list(wanted, pile.cursor, scope);
          pile.trades.push(...page.data);
          // The same page again would never end.
          pile.complete = !page.next || page.next === pile.cursor;
          pile.cursor = page.next;
          piles.set(wanted, pile);
          draw();
        }
        // One after the other, because Roblox is strict about these.
        for (const { id } of pile.trades) {
          if (swaps.has(id)) continue;
          swaps.set(id, swapOf(await api.trades.offers(id, scope), me));
          if (text) draw();
          else {
            waiting.get(id)?.();
            count(pile, pile.trades.length);
          }
        }
      } catch (error) {
        if (scope.aborted || !(error instanceof ApiError)) return;
        if (!piles.has(wanted)) fill(list);
        fill(
          problem,
          failure(error, () => void read(false)),
        );
      } finally {
        if (reading === mine) more.disabled = false;
      }
    };

    const search = searchBox(t('searchTradeItems'), (value) => {
      text = value.trim().toLowerCase();
      draw();
    });
    const kinds = select(
      t('kind'),
      (['Completed', 'Inbound', 'Outbound', 'Inactive'] as const).map((value) => ({ value, label: t(`trades_${value}`) })),
      kind,
      (value) => {
        kind = value;
        draw();
        void read(false);
      },
    );
    openDialog(
      t('tradeList'),
      [h('div', { class: 'rn-toolbar' }, search, kinds), status, net, problem, list, more],
      signal,
      'rn-wide-dialog',
    ).addEventListener('close', () => closing.abort());
    draw();
    void read(false);
  };
  const start = button({ label: t('tradeList'), icon: 'search', size: 'small', onClick: open });
  tradeBar(place, heading, h('div', { class: 'rn rn-pills rn-trades-all' }, start), 'append');
};
