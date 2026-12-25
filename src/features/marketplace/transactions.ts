import type { Transaction, TransactionKind } from '../../api/money.ts';
import { currentUser } from '../../api/users.ts';
import { csv } from '../../core/csv.ts';
import { fill, h } from '../../core/dom.ts';
import { day, full, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { download } from '../../ui/download.ts';
import { empty, failure, skeleton } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { robux } from '../../ui/robux.ts';
import { entryRow, kindName, titleOf } from './entry.ts';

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
const wordsOf = (entry: Transaction) => {
  const thing = thingOf(entry);
  return [titleOf(thing), kindName(thing.type), thing.who, thing.place];
};

/** The table that is saved: one line for each transaction, the newest first. */
export function table(entries: readonly Transaction[]): string {
  const head = [t('date'), t('itemName'), t('kind'), t('otherSide'), t('experience'), 'Robux', t('pending')];
  return csv([
    head,
    ...entries.map((entry) => [
      new Date(entry.created).toISOString(),
      entry.details.name,
      kindName(entry.details.type),
      entry.agent?.name ?? '',
      entry.details.place?.name ?? '',
      entry.currency.amount,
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
    const closing = new AbortController();
    const here = AbortSignal.any([signal, closing.signal]);
    const piles = new Map<TransactionKind, Pile>();
    let kind: TransactionKind = 'Purchase';
    let text = '';
    let reading: AbortController | null = null;
    let limit = STEP;

    const status = h('p', { class: 'rn-note', role: 'status' });
    const list = h('div');
    const kinds = h('div');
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
      const sum = entries.reduce((total, entry) => total + entry.currency.amount, 0);
      status.textContent = [
        t('foundOf', full(entries.length), `${full(pile.entries.length)}${pile.complete ? '' : '+'}`),
        t('robuxAmount', full(sum)),
      ].join(' · ');
      fill(
        list,
        entries.length > 0
          ? h(
              'ul',
              { class: 'rn-rows' },
              entries
                .slice(0, limit)
                .map((entry) =>
                  h(
                    'li',
                    {},
                    entryRow(api, thingOf(entry), [
                      robux(entry.currency.amount),
                      h('small', { title: moment(entry.created) }, day(entry.created), entry.isPending && ` · ${t('pending')}`),
                    ]),
                  ),
                ),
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

    const offer = (known: readonly TransactionKind[]) =>
      fill(
        kinds,
        select(
          t('kind'),
          (['Purchase', 'Sale', 'AffiliateSale', 'GroupPayout', 'CurrencyPurchase', 'TradeRobux', 'PremiumStipend'] as const)
            .map((value) => ({ value, label: t(`transactions_${value}`) }))
            .filter(({ value }) => value === kind || known.includes(value)),
          kind,
          (value) => {
            kind = value;
            limit = STEP;
            draw();
            if (!piles.has(kind)) void read(1);
          },
        ),
      );

    const search = searchBox(t('searchTransactions'), (value) => {
      text = value.trim().toLowerCase();
      limit = STEP;
      draw();
    });
    const body = h('div', {}, h('div', { class: 'rn-toolbar' }, search, kinds, save), status, list, more);
    openDialog(t('transactions'), body, signal, 'rn-wide-dialog').addEventListener('close', () => closing.abort());
    offer([]);
    draw();
    void read(1);
    // Without an answer, purchases are still there.
    void api.money.kinds(me, here).then(offer, () => undefined);
  };
  place(
    h(
      'div',
      { class: 'rn rn-pills rn-above' },
      button({ label: t('transactions'), icon: 'search', size: 'small', onClick: open }),
    ),
    'after',
    anchor,
  );
};
