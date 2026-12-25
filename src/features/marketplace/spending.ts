import type { Transaction } from '../../api/money.ts';
import type { PageOf } from '../../api/shared.ts';
import { currentUser } from '../../api/users.ts';
import { csv } from '../../core/csv.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, percent } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import {
  type Bought,
  type Bundle,
  inOrder,
  keyOf,
  type Naming,
  type Order,
  type Part,
  type Share,
  shares,
  together,
  total,
} from '../../core/spent.ts';
import { MOST_BOUGHT } from '../../core/vault.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { download } from '../../ui/download.ts';
import { empty, facts, failure, panel } from '../../ui/layout.ts';
import { robux } from '../../ui/robux.ts';
import { entryRow, kindName, titleOf } from './entry.ts';

/** How long to leave Roblox alone when it asks for a break, and how often in a row. */
export const BREAK = 20_000;
const BREAKS = 6;
const STEP = 50;
/** What fits in one list of bars. */
const LONGEST = 8;

/** What left the account, or null for Robux that came in. */
export function boughtOf(record: Transaction, source: 'Purchase' | 'TradeRobux'): Bought | null {
  const { created, currency, details, agent } = record;
  const trade = source === 'TradeRobux';
  if (trade && currency.amount >= 0) return null;
  const amount = Math.abs(currency.amount);
  const tickets = currency.type === 'Tickets';
  return {
    at: created,
    amount: tickets ? 0 : amount,
    tickets: tickets ? amount : 0,
    type: trade ? 'Trade' : details.type,
    id: details.id,
    name: details.name,
    place: details.place?.name ?? '',
    universe: details.place?.universeId ?? 0,
    who: agent?.name ?? '',
  };
}

export const NAMING: Naming = {
  where: ({ place, type }) => place || (type === 'Trade' ? kindName(type) : t('page_marketplace')),
  kind: ({ type }) => kindName(type),
  year: ({ at }) => String(new Date(at).getFullYear()),
};

/** The table that is saved: one line for each thing. */
export function table(list: readonly Bought[]): string {
  return csv([
    [t('date'), t('itemName'), t('kind'), t('experience'), t('otherSide'), 'Robux', t('tickets')],
    ...list.map((thing) => [
      new Date(thing.at).toISOString(),
      thing.name,
      kindName(thing.type),
      thing.place,
      thing.who,
      thing.amount,
      thing.tickets,
    ]),
  ]);
}

const sleep = (time: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, time);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });

/**
 * Everything that an account ever spent, added up and as a list. It starts on
 * request only: a long history takes many calls, and Roblox limits how fast they
 * may come. What was read is kept, so the next time only new things are asked for.
 */
export const spending: Run<'spending'> = async ({ api, vault, signal, place, first }) => {
  const anchor = await first('.user-transactions-container > .container-header');
  const me = currentUser();
  if (!me) return;
  const { root, body, actions, detail } = panel(t('spending'), 'spending');
  // Before anything is waited for, so that the button for all transactions ends up above it.
  place(root, 'after', anchor);
  const kept = await vault.spent.get();
  let old: Bought[] = kept.userId === me ? kept.list : [];

  /** What was read since then, and where to go on. */
  let fresh: Bought[] = [];
  const begin = () => {
    fresh = [];
    return (['Purchase', 'TradeRobux'] as const).map((source) => ({
      source,
      cursor: null as string | null,
      done: false,
      /** Pages that were read. Getting one of them again would never end. */
      seen: new Set<string>(),
    }));
  };
  let sources = begin();

  let filter: { part: Part; name: string } | null = null;
  let text = '';
  let order: Order = 'newest';
  let grouped = false;
  let limit = STEP;
  /** Later visits begin with the sum only: Roblox's own page is below this. */
  let open = false;
  let bars: { button: HTMLElement; part: Part; name: string }[] = [];

  const summary = h('div');
  const chosen = h('p', { class: 'rn-note', role: 'status' });
  const rows = h('div');
  const visible = () => {
    const list = [...fresh, ...old];
    return list.filter(
      (thing) =>
        (!filter || NAMING[filter.part](thing) === filter.name) &&
        [titleOf(thing), kindName(thing.type), thing.place, thing.who].join('\n').toLowerCase().includes(text),
    );
  };
  const cost = ({ amount, tickets }: Pick<Bundle, 'amount' | 'tickets'>) =>
    tickets > 0 ? h('span', {}, plural('ticketsAmount', tickets)) : robux(amount);

  const drawList = () => {
    const list = visible();
    const lines = inOrder(grouped ? together(list) : list.map((thing) => ({ ...thing, thing, count: 1 })), order);
    for (const bar of bars)
      bar.button.setAttribute('aria-pressed', String(filter?.part === bar.part && filter.name === bar.name));
    chosen.textContent = [plural('purchases', list.length), t('robuxAmount', full(total(list)))].join(' · ');
    save.disabled = list.length === 0;
    const more = button({
      label: t('showMore'),
      onClick: () => {
        const from = limit;
        limit += STEP;
        drawList();
        // Keyboard users carry on at the first new row instead of losing their place.
        const next = rows.querySelectorAll<HTMLElement>('.rn-entry')[from] as HTMLElement;
        next.tabIndex = -1;
        next.focus();
      },
    });
    more.classList.add('rn-wide');
    fill(
      rows,
      lines.length > 0
        ? h(
            'ul',
            { class: 'rn-rows' },
            lines
              .slice(0, limit)
              .map((line) =>
                h(
                  'li',
                  {},
                  entryRow(api, line.thing, [
                    cost(line),
                    h('small', {}, line.count > 1 ? plural('times', line.count) : day(line.thing.at)),
                  ]),
                ),
              ),
          )
        : empty(t('nothingMatches')),
      lines.length > limit && more,
    );
  };
  const change = (next: () => void) => {
    next();
    limit = STEP;
    drawList();
  };
  const save = button({
    label: t('saveTable'),
    icon: 'external',
    size: 'small',
    onClick: () =>
      download(`robux-spent-${new Date().toISOString().slice(0, 10)}.csv`, table(visible()), 'text/csv;charset=utf-8'),
  });
  const complete = h(
    'section',
    {},
    h('h3', {}, t('everythingBought')),
    h(
      'div',
      { class: 'rn-toolbar' },
      searchBox(t('searchTransactions'), (value) => change(() => (text = value.trim().toLowerCase()))),
      select(
        t('sort'),
        (['newest', 'oldest', 'most'] as const).map((value) => ({ value, label: t(`bought_${value}`) })),
        order,
        (value) => change(() => (order = value)),
      ),
      select(
        t('view'),
        (['each', 'together'] as const).map((value) => ({ value, label: t(`bought_${value}`) })),
        'each',
        (value) => change(() => (grouped = value === 'together')),
      ),
      save,
    ),
    chosen,
    rows,
  );

  const group = (title: string, part: Part, all: readonly Share[], sum: number) => {
    const largest = Math.max(1, ...all.map(({ amount }) => amount));
    return h(
      'section',
      { class: 'rn-bars' },
      h('h3', {}, title),
      // Years are few, and none of them should be missing.
      (part === 'year' ? all : all.slice(0, LONGEST)).map((share) => {
        const bar = h(
          'button',
          {
            type: 'button',
            class: 'rn-bar',
            title: plural('purchases', share.count),
            onClick: () =>
              change(() => {
                filter = filter?.part === part && filter.name === share.name ? null : { part, name: share.name };
              }),
          },
          h('span', {}, share.name),
          robux(share.amount),
          h('small', {}, percent(share.amount / Math.max(1, sum))),
          h('meter', { min: 0, max: largest, value: share.amount, 'aria-hidden': 'true' }),
        );
        bars.push({ button: bar, part, name: share.name });
        return bar;
      }),
      part !== 'year' && all.length > LONGEST && h('p', { class: 'rn-note' }, t('andMore', full(all.length - LONGEST))),
    );
  };

  const draw = () => {
    const list = [...fresh, ...old];
    const [one] = list;
    if (!one) {
      fill(body, status, empty(t('noPurchases'), 'coin'));
      return;
    }
    const sum = total(list);
    const since = list.reduce((least, { at }) => Math.min(least, at), one.at);
    const top = list.reduce((most, thing) => (thing.amount > most.amount ? thing : most), one);
    const years = shares(list, NAMING.year).sort((a, b) => Number(b.name) - Number(a.name));
    bars = [];
    fill(
      summary,
      facts(
        { label: t('spent'), value: robux(sum) },
        { label: t('purchasesLabel'), value: full(list.length) },
        { label: t('since'), value: day(since) },
        { label: t('dearest'), value: robux(top.amount), hint: titleOf(top) },
      ),
      open &&
        h(
          'div',
          { class: 'rn-columns' },
          group(t('whereItWent'), 'where', shares(list, NAMING.where), sum),
          group(t('byKind'), 'kind', shares(list, NAMING.kind), sum),
          group(t('byYear'), 'year', years, sum),
        ),
    );
    // What stays in its place keeps its focus, and what was typed.
    if (!summary.isConnected) fill(body, status, summary, complete);
    complete.hidden = !open;
    if (open) drawList();
  };

  const status = h('p', { class: 'rn-note', role: 'status' });
  /** Roblox asks for a break now and then. A long history is worth the wait. */
  const patient = async (ask: () => Promise<PageOf<Transaction>>, scope: AbortSignal): Promise<PageOf<Transaction>> => {
    for (let pauses = 0; ; pauses++) {
      try {
        return await ask();
      } catch (error) {
        if (!(error instanceof ApiError && error.kind === 'busy') || pauses === BREAKS) throw error;
        status.textContent = t('takingBreak');
        await sleep(BREAK, scope);
      }
    }
  };

  const read = async () => {
    open = true;
    const mine = new AbortController();
    const scope = AbortSignal.any([signal, mine.signal]);
    control(t('pause'), () => mine.abort());
    body.querySelector(':scope > [role=alert]')?.remove();
    const known = new Set(old.map(keyOf));
    try {
      for (const from of sources) {
        while (!from.done) {
          const page = await patient(
            () =>
              from.source === 'Purchase'
                ? api.money.purchases(me, from.cursor, scope)
                : api.money.transactions(me, from.source, from.cursor, scope),
            scope,
          );
          const things = page.data.map((record) => boughtOf(record, from.source)).filter((thing) => thing !== null);
          // The newest come first, so from here on everything was read before.
          const at = things.findIndex((thing) => known.has(keyOf(thing)));
          fresh.push(...(at < 0 ? things : things.slice(0, at)));
          if (page.next && from.seen.has(page.next)) throw new ApiError('shape', location.href);
          from.cursor = page.next;
          from.done = at >= 0 || !page.next;
          if (page.next) from.seen.add(page.next);
          const last = fresh.at(-1);
          status.textContent = [plural('readSoFar', fresh.length), last && t('backTo', day(last.at))].filter(Boolean).join(' · ');
          draw();
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      control(t('continue'), () => void read());
      if (error instanceof ApiError) body.prepend(failure(error));
      return;
    }
    old = [...fresh, ...old];
    sources = begin();
    // Half of a history would add up to a wrong sum the next time.
    if (old.length <= MOST_BOUGHT) void vault.spent.set({ userId: me, at: Date.now(), list: old }).catch(() => undefined);
    settled(Date.now());
  };
  const control = (label: string, onClick: () => void) => fill(actions, button({ label, size: 'small', onClick }));
  const settled = (at: number) => {
    status.textContent = '';
    detail.textContent = t('readAgo', ago(at));
    draw();
    control(t('bringUpToDate'), () => {
      api.forget('https://apis.roblox.com/transaction-records/');
      void read();
    });
    if (old.length === 0) return;
    const toggle = button({
      label: t(open ? 'hideDetails' : 'showDetails'),
      kind: 'quiet',
      size: 'small',
      onClick: () => {
        open = !open;
        toggle.textContent = t(open ? 'hideDetails' : 'showDetails');
        toggle.setAttribute('aria-expanded', String(open));
        draw();
      },
    });
    toggle.setAttribute('aria-expanded', String(open));
    actions.prepend(toggle);
  };

  if (old.length > 0) settled(kept.at);
  else {
    fill(body, status, h('p', { class: 'rn-note' }, t('spendingAbout')));
    control(t('addUp'), () => void read());
  }
};
