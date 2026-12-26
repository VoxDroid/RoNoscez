import type { Transaction } from '../../api/money.ts';
import type { PageOf } from '../../api/shared.ts';
import { currentUser } from '../../api/users.ts';
import { csv } from '../../core/csv.ts';
import { type Child, fill, h } from '../../core/dom.ts';
import { ago, day, full, percent, short, shortMonth } from '../../core/format.ts';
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
import { icon } from '../../ui/icons.ts';
import { empty, facts, failure, panel, skeleton } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { robux } from '../../ui/robux.ts';
import { entryRow, kindName, titleOf } from './entry.ts';
import { byMonth, moneyTab } from './money.ts';

/** How long to leave Roblox alone when it asks for a break, and how often in a row. */
export const BREAK = 20_000;
const BREAKS = 6;
/** A hundred things each. A list that goes on after this does not end. */
const MOST_PAGES = 1000;
const STEP = 50;
/** What fits in one list of bars. */
const LONGEST = 8;
const BIGGEST = 5;

/** What left the account, or null for Robux that came in. */
export function boughtOf(record: Transaction, source: 'Purchase' | 'TradeRobux' | 'Transfer'): Bought | null {
  const { created, currency, details, agent } = record;
  const trade = source === 'TradeRobux';
  if (source !== 'Purchase' && currency.amount >= 0) return null;
  const amount = Math.abs(currency.amount);
  const tickets = currency.type === 'Tickets';
  return {
    at: created,
    amount: tickets ? 0 : amount,
    tickets: tickets ? amount : 0,
    type: trade ? 'Trade' : source === 'Transfer' ? source : details.type,
    id: details.id,
    name: details.name,
    place: details.place?.name ?? '',
    universe: details.place?.universeId ?? 0,
    who: agent?.name ?? '',
  };
}

export const NAMING: Naming = {
  where: ({ place, type }) => place || (type === 'Trade' || type === 'Transfer' ? kindName(type) : t('page_marketplace')),
  kind: ({ type }) => kindName(type),
  year: ({ at }) => String(new Date(at).getFullYear()),
  /** Such as "2026-03", which sorts by itself. */
  month: ({ at }) => `${new Date(at).getFullYear()}-${String(new Date(at).getMonth() + 1).padStart(2, '0')}`,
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
  moneyTab(place, anchor, signal, { tab: 'spending', label: t('spending'), opened: () => undefined }).append(root);
  const kept = await vault.spent.get();
  let old: Bought[] = kept.userId === me ? kept.list : [];

  /** What was read since then, and where to go on. */
  let fresh: Bought[] = [];
  const begin = () => {
    fresh = [];
    return (['Purchase', 'TradeRobux', 'Transfer'] as const).map((source) => ({
      source,
      cursor: null as string | null,
      done: false,
      /** Pages that were read. Getting one of them again would never end. */
      seen: new Set<string>(),
    }));
  };
  let sources = begin();

  let filter: { part: 'where' | 'kind'; name: string } | null = null;
  /** A year or a month, as in "2026" or "2026-03", or an empty text for all the time. */
  let span = '';
  let text = '';
  let order: Order = 'newest';
  let grouped = false;
  let limit = STEP;
  let bars: { button: HTMLElement; part: Part; name: string }[] = [];
  /** The lists that are shown to their end. */
  const whole = new Set<Part>();
  const everything = () => [...fresh, ...old];
  const inSpan = () => everything().filter((thing) => NAMING.month(thing).startsWith(span));

  const summary = h('div', { class: 'rn-blocks' });
  const chosen = h('p', { class: 'rn-note rn-private', role: 'status' });
  const rows = h('div');
  const visible = () =>
    inSpan().filter(
      (thing) =>
        (!filter || NAMING[filter.part](thing) === filter.name) &&
        [titleOf(thing), kindName(thing.type), thing.place, thing.who].join('\n').toLowerCase().includes(text),
    );
  const cost = ({ amount, tickets }: Pick<Bundle, 'amount' | 'tickets'>) =>
    tickets > 0 ? h('span', {}, plural('ticketsAmount', tickets)) : robux(amount);

  const drawList = () => {
    const list = visible();
    const lines = inOrder(grouped ? together(list) : list.map((thing) => ({ ...thing, thing, count: 1 })), order);
    const row = (line: Bundle) =>
      entryRow(api, line.thing, [cost(line), h('small', {}, line.count > 1 ? plural('times', line.count) : day(line.thing.at))]);
    mark();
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
      lines.length === 0
        ? empty(t('nothingMatches'))
        : // Things put together have no month of their own: their sum is of all the times.
          grouped || order === 'most'
          ? h(
              'ul',
              { class: 'rn-rows' },
              lines.slice(0, limit).map((line) => h('li', {}, row(line))),
            )
          : byMonth(
              lines,
              limit,
              ({ thing }) => thing.at,
              (part) => robux(part.reduce((sum, { amount }) => sum + amount, 0)),
              row,
            ),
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
    { class: 'rn-block' },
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

  /** Chooses one bar, or lets go of it. */
  const pick = (part: Part, name: string) =>
    change(() => {
      if (part === 'where' || part === 'kind') {
        filter = filter?.part === part && filter.name === name ? null : { part, name };
        return;
      }
      // A month belongs to its year, so letting go of it goes back there.
      span = span === name ? name.slice(0, 4) : name;
      keepingFocus(() => {
        drawTime();
        drawShares();
      });
    });
  /** Bars are drawn anew. The keyboard stays on the one that it was on. */
  const keepingFocus = (redraw: () => void) => {
    const held = bars.find(({ button }) => button === document.activeElement);
    redraw();
    if (!held) return;
    const again = bars.find(({ part, name }) => part === held.part && name === held.name);
    // A year gives way to its months, and the way back comes first.
    (again?.button ?? (time.querySelector('button') as HTMLElement)).focus({ preventScroll: true });
  };
  const bar = (part: Part, share: Share, props: { class: string; title?: string }, ...inside: Child[]) => {
    const element = h('button', { type: 'button', ...props, onClick: () => pick(part, share.name) }, ...inside);
    bars.push({ button: element, part, name: share.name });
    return element;
  };

  /** Where the Robux went, as bars from the largest on. */
  const group = (title: string, part: 'where' | 'kind', all: readonly Share[], sum: number) => {
    const largest = Math.max(1, ...all.map(({ amount }) => amount));
    const body = h('div', { class: 'rn-shares' });
    const draw = () => {
      bars = bars.filter((entry) => entry.part !== part);
      fill(
        body,
        // What was chosen stays in sight, or there would be no way to let go of it.
        all
          .filter(({ name }, index) => whole.has(part) || index < LONGEST || (filter?.part === part && filter.name === name))
          .map((share) =>
            bar(
              part,
              share,
              // A long name is cut short in the bar.
              { class: 'rn-share', title: `${share.name}\n${plural('purchases', share.count)}` },
              part === 'where' &&
                (share.universe > 0
                  ? picture(api.thumbnails.get('GameIcon', share.universe))
                  : h('span', { class: 'rn-picture rn-stand-in' }, icon('bag', 18))),
              h(
                'span',
                { class: 'rn-share-text' },
                h('strong', {}, share.name),
                robux(share.amount),
                h('meter', { min: 0, max: largest, value: share.amount, 'aria-hidden': 'true' }),
                h('small', {}, percent(share.amount / Math.max(1, sum))),
              ),
            ),
          ),
        all.length > LONGEST &&
          button({
            label: whole.has(part) ? t('showLess') : t('showAllOf', full(all.length)),
            kind: 'quiet',
            size: 'small',
            onClick: () => {
              if (!whole.delete(part)) whole.add(part);
              draw();
              mark();
              body.querySelector<HTMLElement>(':scope > .rn-button')?.focus({ preventScroll: true });
            },
          }),
      );
    };
    draw();
    return h('section', { class: 'rn-block' }, h('h3', {}, title), body);
  };

  const time = h('section', { class: 'rn-block rn-time' });
  /** A column for each year, or for each month of the year that was chosen. */
  const drawTime = () => {
    const list = everything();
    const year = span.slice(0, 4);
    const known = new Map(
      shares(year ? list.filter((thing) => NAMING.year(thing) === year) : list, year ? NAMING.month : NAMING.year).map(
        (share) => [share.name, share],
      ),
    );
    const names = [...known.keys()].map(Number);
    // Without the empty ones it would look as if no time had passed.
    const every = year
      ? Array.from({ length: 12 }, (_, month) => `${year}-${String(month + 1).padStart(2, '0')}`)
      : Array.from({ length: Math.max(...names) - Math.min(...names) + 1 }, (_, index) => String(Math.min(...names) + index));
    const part = year ? 'month' : 'year';
    const largest = Math.max(1, ...[...known.values()].map(({ amount }) => amount));
    bars = bars.filter((entry) => entry.part !== 'year' && entry.part !== 'month');
    fill(
      time,
      h(
        'header',
        {},
        h('h3', {}, year || t('byYear')),
        // The column that said it has given way to the months.
        year && robux([...known.values()].reduce((sum, { amount }) => sum + amount, 0)),
        year &&
          button({
            label: t('allYears'),
            icon: 'up',
            kind: 'quiet',
            size: 'small',
            onClick: () => {
              change(() => {
                span = '';
                drawTime();
                drawShares();
              });
              (time.querySelector('button') as HTMLElement).focus({ preventScroll: true });
            },
          }),
      ),
      h(
        'div',
        { class: 'rn-time-bars' },
        every.map((name) => {
          const share = known.get(name) ?? { name, amount: 0, count: 0, universe: 0 };
          const label = year ? shortMonth(new Date(Number(year), Number(name.slice(5)) - 1, 15).getTime()) : name;
          const column = bar(
            part,
            share,
            { class: 'rn-year', title: `${label}: ${t('robuxAmount', full(share.amount))}` },
            h('small', {}, share.amount > 0 && short(share.amount)),
            h('span', { class: 'rn-year-bar' }),
            h('span', {}, label),
          );
          column.style.setProperty('--rn-share', String(share.amount / largest));
          column.disabled = share.count === 0;
          return column;
        }),
      ),
    );
    mark();
  };
  const mark = () => {
    for (const { button: element, part, name } of bars)
      element.setAttribute('aria-pressed', String(span === name || (filter?.part === part && filter.name === name)));
  };

  const split = h('div', { class: 'rn-blocks' });
  /** What the Robux of the chosen time went to. */
  const drawShares = () => {
    const list = inSpan();
    const sum = total(list);
    const parts = { where: shares(list, NAMING.where), kind: shares(list, NAMING.kind) };
    if (filter && !parts[filter.part].some(({ name }) => name === filter?.name)) filter = null;
    bars = bars.filter(({ part }) => part === 'year' || part === 'month');
    const biggest = inOrder(
      list.map((thing) => ({ ...thing, thing, count: 1 })),
      'most',
    ).slice(0, BIGGEST);
    fill(
      split,
      group(t('whereItWent'), 'where', parts.where, sum),
      h(
        'div',
        { class: 'rn-stack' },
        group(t('byKind'), 'kind', parts.kind, sum),
        h(
          'section',
          { class: 'rn-block' },
          h('h3', {}, t('biggest')),
          h(
            'ul',
            { class: 'rn-rows' },
            biggest.map((line) => h('li', {}, entryRow(api, line.thing, [cost(line), h('small', {}, day(line.thing.at))]))),
          ),
        ),
      ),
    );
    mark();
  };

  const draw = () => {
    const list = everything();
    const [one] = list;
    if (!one) {
      fill(body, status, empty(t('noPurchases'), 'coin'));
      return;
    }
    const sum = total(list);
    const since = list.reduce((least, { at }) => Math.min(least, at), one.at);
    const sent = total(list.filter(({ type }) => type === 'Transfer'));
    const top = list.reduce((most, thing) => (thing.amount > most.amount ? thing : most), one);
    const months = Math.max(1, (Date.now() - since) / (30.44 * 86_400_000));
    // Also the columns of the years: putting them back in would take the keyboard off them.
    // What was paid in Tickets has no price in Robux.
    const inRobux = list.filter(({ tickets }) => tickets === 0).length;
    keepingFocus(() => {
      drawTime();
      fill(
        summary,
        h(
          'section',
          { class: 'rn-block rn-sum' },
          h('p', {}, t('spentInAll')),
          h('strong', { class: 'rn-sum-total' }, robux(sum)),
          h('p', { class: 'rn-note' }, `${plural('purchases', list.length)} · ${t('sinceDay', day(since))}`),
          facts(
            { label: t('eachMonth'), value: robux(Math.round(sum / months)) },
            { label: t('eachPurchase'), value: robux(Math.round(sum / Math.max(1, inRobux))) },
            { label: t('dearest'), value: robux(top.amount), hint: titleOf(top) },
            sent > 0 ? { label: t('sentToOthers'), value: robux(sent) } : null,
          ),
        ),
        time,
      );
      drawShares();
    });
    // What stays in its place keeps its focus, and what was typed.
    if (!summary.isConnected) fill(body, status, summary, split, complete);
    drawList();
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
    const mine = new AbortController();
    const scope = AbortSignal.any([signal, mine.signal]);
    control(t('pause'), () => mine.abort());
    body.querySelector(':scope > [role=alert]')?.remove();
    if (everything().length === 0) steady(() => fill(body, status, skeleton(4)));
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
          if (page.next && (from.seen.has(page.next) || from.seen.size >= MOST_PAGES)) throw new ApiError('shape', location.href);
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
      // Nothing is on its way any more.
      body.querySelector(':scope > .rn-skeleton')?.remove();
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
  /** What was pressed can be gone when this is done. Then the keyboard goes on at the button that there is now. */
  const steady = (redraw: () => void) => {
    const held = document.activeElement;
    redraw();
    if (held !== document.body && !held?.isConnected) actions.querySelector('button')?.focus({ preventScroll: true });
  };
  const control = (label: string, onClick: () => void) => steady(() => fill(actions, button({ label, size: 'small', onClick })));
  const settled = (at: number) => {
    status.textContent = '';
    detail.textContent = t('readAgo', ago(at));
    draw();
    control(t('bringUpToDate'), () => {
      api.forget('https://apis.roblox.com/transaction-records/');
      void read();
    });
  };

  if (old.length > 0) settled(kept.at);
  else {
    fill(
      body,
      status,
      h(
        'section',
        { class: 'rn-block rn-begin' },
        icon('coin', 40),
        h('p', {}, t('spendingAbout')),
        button({ label: t('addUp'), kind: 'primary', onClick: () => void read() }),
      ),
    );
  }
};
