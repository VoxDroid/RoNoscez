import type { Transaction, TransactionKind } from '../../api/money.ts';
import { currentUser } from '../../api/users.ts';
import { csv } from '../../core/csv.ts';
import { fill, h } from '../../core/dom.ts';
import { day, full, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox } from '../../ui/controls.ts';
import { download } from '../../ui/download.ts';
import { empty, failure, skeleton } from '../../ui/layout.ts';
import { robux } from '../../ui/robux.ts';
import { entryRow, kindName, titleOf } from './entry.ts';
import { byMonth, moneyTab } from './money.ts';

/** Pages of a hundred that one press reads. Roblox limits how fast they may come. */
const PAGES = 5;
const STEP = 50;

/** What a list knows so far. */
interface Pile {
  entries: Transaction[];
  cursor: string | null;
  complete: boolean;
}

const thingOf = ({ details, agent }: Transaction) => ({
  type: details.type,
  id: details.id,
  name: details.name,
  place: details.place?.name ?? '',
  universe: details.place?.universeId ?? 0,
  who: agent?.name ?? '',
});
/** Until 2016 some things cost Tickets. They are not Robux, so they are in no sum. */
const robuxOf = ({ currency }: Transaction) => (currency.type === 'Tickets' ? 0 : currency.amount);
const wordsOf = (entry: Transaction) => {
  const thing = thingOf(entry);
  return [titleOf(thing), kindName(thing.type), thing.who, thing.place];
};

/** The table that is saved: one line for each transaction, the newest first. */
export function table(entries: readonly Transaction[]): string {
  const head = [t('date'), t('itemName'), t('kind'), t('otherSide'), t('experience'), 'Robux', t('tickets'), t('pending')];
  return csv([
    head,
    ...entries.map((entry) => [
      new Date(entry.created).toISOString(),
      entry.details.name,
      kindName(entry.details.type),
      entry.agent?.name ?? '',
      entry.details.place?.name ?? '',
      entry.currency.type === 'Tickets' ? '' : entry.currency.amount,
      entry.currency.type === 'Tickets' ? entry.currency.amount : '',
      entry.isPending ? t('yes') : '',
    ]),
  ]);
}

/** Everything that Robux came from or went to, to search in and to save as a table. */
export const transactions: Run<'transactions'> = async ({ api, signal, place, first }) => {
  const anchor = await first('.user-transactions-container > .container-header');
  const me = currentUser();
  if (!me) return;

  const open = () => {
    const here = signal;
    const piles = new Map<TransactionKind, Pile>();
    let kind: TransactionKind = 'Purchase';
    let text = '';
    let reading: AbortController | null = null;
    let limit = STEP;

    const status = h('p', { class: 'rn-note', role: 'status' });
    const list = h('div');
    const sums = h('div');
    const kinds = h('div', { class: 'rn-chips', role: 'group', 'aria-label': t('kind') });
    const more = button({ label: t('readMore'), onClick: () => grow() });
    more.classList.add('rn-wide');
    const visible = () =>
      (piles.get(kind)?.entries ?? []).filter((entry) => wordsOf(entry).join('\n').toLowerCase().includes(text));
    const save = button({
      label: t('saveTable'),
      icon: 'external',
      size: 'small',
      onClick: () => {
        const day = new Date().toISOString().slice(0, 10);
        download(`robux-${kind.toLowerCase()}-${day}.csv`, table(visible()), 'text/csv;charset=utf-8');
      },
    });

    const draw = () => {
      const pile = piles.get(kind);
      const entries = visible();
      save.disabled = entries.length === 0;
      more.hidden = !pile || (pile.complete && entries.length <= limit);
      if (!pile) return;
      const add = (list: readonly Transaction[], wanted: (amount: number) => boolean) =>
        list.reduce((total, entry) => total + (wanted(robuxOf(entry)) ? robuxOf(entry) : 0), 0);
      const [came, went] = [add(entries, (amount) => amount > 0), add(entries, (amount) => amount < 0)];
      /** Without all of them, a sum is only the least that it can be. */
      const so = pile.complete ? '' : '+';
      status.textContent = t('foundOf', full(entries.length), `${full(pile.entries.length)}${so}`);
      fill(
        sums,
        came !== 0 && h('span', { class: 'rn-good' }, t('cameIn'), ' ', robux(came, false, !pile.complete)),
        went !== 0 && h('span', {}, t('wentOut'), ' ', robux(Math.abs(went), false, !pile.complete)),
      );
      fill(
        list,
        entries.length > 0
          ? byMonth(
              entries,
              limit,
              ({ created }) => created,
              (part, open) =>
                robux(
                  add(part, () => true),
                  false,
                  open,
                ),
              (entry) =>
                entryRow(api, thingOf(entry), [
                  entry.currency.type === 'Tickets'
                    ? h('span', {}, plural('ticketsAmount', Math.abs(entry.currency.amount)))
                    : h('span', { class: entry.currency.amount > 0 && 'rn-good' }, robux(entry.currency.amount)),
                  h('small', { title: moment(entry.created) }, day(entry.created)),
                  entry.isPending && h('small', {}, t('pending')),
                ]),
              !pile.complete,
            )
          : empty(t(text ? 'nothingMatches' : 'noTransactions')),
      );
    };

    const grow = () => {
      limit += STEP;
      draw();
      const pile = piles.get(kind);
      if (!pile?.complete && visible().length < limit) void read(PAGES);
    };
    /** Reads on from where this kind was left. Choosing another kind stops it. */
    const read = async (pages: number) => {
      reading?.abort();
      const mine = new AbortController();
      reading = mine;
      const scope = AbortSignal.any([here, mine.signal]);
      const wanted = kind;
      const pile = piles.get(wanted) ?? { entries: [], cursor: null, complete: false };
      if (!piles.has(wanted)) {
        status.textContent = '';
        fill(sums);
        fill(list, skeleton(4));
      }
      more.disabled = true;
      try {
        for (let page = 0; page < pages && !pile.complete; page++) {
          const { data, next } = await api.money.transactions(me, wanted, pile.cursor, scope);
          pile.entries.push(...data);
          // The same page again would never end.
          pile.complete = !next || next === pile.cursor;
          pile.cursor = next;
          piles.set(wanted, pile);
          draw();
        }
      } catch (error) {
        if (scope.aborted || !(error instanceof ApiError)) return;
        const problem = failure(error, () => void read(pages));
        if (piles.has(wanted)) list.prepend(problem);
        else fill(list, problem);
      } finally {
        if (reading === mine) more.disabled = false;
      }
    };

    /** The kinds that there are any of, side by side. */
    const offer = (known: readonly TransactionKind[]) =>
      fill(
        kinds,
        (
          [
            'Purchase',
            'Sale',
            'AffiliateSale',
            'GroupPayout',
            'CurrencyPurchase',
            'TradeRobux',
            'Transfer',
            'PremiumStipend',
          ] as const
        )
          .filter((value) => value === kind || known.includes(value))
          .map((value) => {
            const chip = h(
              'button',
              {
                type: 'button',
                class: 'rn-chip',
                'aria-pressed': String(value === kind),
                onClick: () => {
                  if (value === kind) return;
                  // What was still being read for the other kind has no place here.
                  reading?.abort();
                  kind = value;
                  limit = STEP;
                  for (const other of kinds.children) other.setAttribute('aria-pressed', String(other === chip));
                  draw();
                  if (!piles.has(kind)) void read(1);
                },
              },
              t(`transactions_${value}`),
            );
            return chip;
          }),
      );

    const search = searchBox(t('searchTransactions'), (value) => {
      text = value.trim().toLowerCase();
      limit = STEP;
      draw();
    });
    fill(
      view,
      kinds,
      h(
        'section',
        { class: 'rn-block' },
        h('div', { class: 'rn-toolbar' }, search, save),
        h('div', { class: 'rn-sums' }, status, sums),
        list,
        more,
      ),
    );
    offer([]);
    draw();
    void read(1);
    // Without an answer, purchases are still there.
    void api.money.kinds(me, here).then(offer, () => undefined);
  };
  const view = moneyTab(place, anchor, signal, { tab: 'transactions', label: t('transactions'), opened: open });
};
