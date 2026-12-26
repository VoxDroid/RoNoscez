import type { Experience } from '../../api/experiences.ts';
import {
  ANYTHING,
  type Found,
  fitting,
  gather,
  inTime,
  isAnything,
  needsMore,
  ORDERS,
  PLAYERS,
  RATINGS,
  sorted,
  TIMES,
  type Wish,
  wish,
} from '../../core/charted.ts';
import { append, fill, h } from '../../core/dom.ts';
import { ago, full, percent, short } from '../../core/format.ts';
import { NOTHING, type Unwanted, unwanted, wantedBy } from '../../core/hiding.ts';
import { plural, t } from '../../core/i18n.ts';
import { markRoot } from '../../core/root.ts';
import { onNavigate } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { icon } from '../../ui/icons.ts';
import { empty, failure, skeleton } from '../../ui/layout.ts';
import { toast } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { rated, rating } from '../experiences/facts.ts';
import { isPaid } from './card.ts';

const STEP = 60;
/** The arrival whose place was used. The feature can start again in the same page, and the way back is only once. */
let used: PerformanceEntry | undefined;
/** Roblox answers about a few hundred experiences and then wants a break of half a minute. */
export const BREAK = 10_000;
const ROUNDS = 9;
/** After this long without a new card, Roblox is done with the list for now. */
export const SETTLED = 300;
/** Where a search is kept for as long as the tab is open, so that it is still there on the way back from an experience. */
export const KEPT = 'ronoscez:charts';

function kept(key: string): Wish {
  try {
    return wish(JSON.parse(sessionStorage.getItem(key) ?? ''));
  } catch {
    return ANYTHING;
  }
}

/** How far somebody was in a search: how many results were open, and the place on the page. */
function reached(key: string): [shown: number, at: number] {
  try {
    const [shown, at] = JSON.parse(sessionStorage.getItem(key) ?? '') as unknown[];
    if (Number.isSafeInteger(shown) && Number.isFinite(at)) return [Math.max(STEP, shown as number), at as number];
  } catch {
    // Then somebody starts at the top.
  }
  return [STEP, 0];
}

/** Keeps something for as long as the tab is open, or forgets it. */
function keep(key: string, value: unknown): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Then it is not there on the way back.
  }
}

/** One chart or long list, and what a search has found. */
const LISTS = ':is(.game-sort-detail-container, .search-game-grid) a.game-card-link';

/** What is searched for on the page with the results of Roblox's own search, or nothing elsewhere. */
function keyword(): string {
  const words = [...new URLSearchParams(location.search)].find(([name]) => name.toLowerCase() === 'keyword')?.[1];
  return /\/discover\/?$/i.test(location.pathname) ? (words ?? '') : '';
}

/** The cards that are on the page. Roblox has all of them there, but not much written on them. */
function cardsOnPage(): Pick<Found, 'universeId' | 'placeId' | 'name'>[] {
  return [...document.querySelectorAll<HTMLAnchorElement>(LISTS)].flatMap((link) => {
    // The results of a search have it only in the address.
    const universe = link.id || new URLSearchParams(link.search).get('universeId');
    const [universeId, placeId] = [Number(universe || Number.NaN), Number(/\/games\/(\d+)/.exec(link.pathname)?.[1])];
    if (isPaid(link) || !Number.isSafeInteger(universeId) || !Number.isSafeInteger(placeId)) return [];
    return [{ universeId, placeId, name: link.querySelector('.game-card-name')?.textContent?.trim() ?? '' }];
  });
}

/** Finds experiences in all charts at once, in the filters that Roblox has there, or in one long list such as Continue. */
export const chartFinder: Run<'chartFinder'> = async ({ api, vault, isOn, page, signal, place, each, first }) => {
  const searched = keyword();
  if (!searched && !location.pathname.includes('/charts')) return;
  /** The page behind "See All": one chart, or one long list such as Continue. What a search has found is one too. */
  const single = searched ? `search:${searched}` : (page as { list?: string }).list;
  const anchor = await first(
    searched
      ? '.game-search-feed-container'
      : single
        ? '.game-sort-detail-container > h1, .header-section'
        : '.filters-container',
  );
  /** What is looked for in one list has nothing to do with another one. */
  const key = single ? `${KEPT}:${single}` : KEPT;
  let looking = kept(key);
  /** Everything that was found, and of that what is not hidden. */
  let known: Found[] = [];
  let all: Found[] = [];
  /** What fits what is looked for, or null while that is being found out. */
  let last: Found[] | null = null;
  let wanted = wantedBy(NOTHING);
  /** Which charts were asked for last, or an empty text when that failed. */
  let asked = '';
  /** Whether the last question got no answer. */
  let failed = false;
  /** Whether what was asked for is there. */
  let ready = false;
  const far = `${key}:far`;
  let [limit, at] = reached(far);
  // The browser goes back to the top, and the place is only for the way back.
  const [arrival] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  if (arrival?.type !== 'back_forward' || arrival === used) at = 0;
  /** Somebody is at the place, or has gone on. */
  const arrived = () => {
    at = 0;
    used = arrival;
  };
  let turn = 0;
  const more = new Map<number, Experience>();

  const sift = () => {
    all = known.filter(wanted);
  };
  const markFinding = markRoot('data-rn-finding', () => (isAnything(looking) ? null : ''), signal);
  const keepPlace = () => {
    if (!isAnything(looking)) keep(far, [limit, Math.round(scrollY)]);
  };
  addEventListener('pagehide', keepPlace, { signal });
  // Whoever has gone somewhere else in the meantime is left there.
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const)
    addEventListener(type, arrived, { signal, passive: true, capture: true });
  const status = h('p', { class: 'rn-note', role: 'status' });
  const chips = h('div', { class: 'rn-chips', role: 'group', 'aria-label': t('genre') });
  const controls = h('div', { class: 'rn-finder-row' });
  const finder = h('div', { class: 'rn rn-finder' }, controls, chips);
  const list = h('ul', { class: 'hlist games game-cards game-tile-list rn-found' });
  const message = h('div', { class: 'rn' });
  const next = h(
    'div',
    { class: 'rn', hidden: true },
    button({
      label: t('showMore'),
      onClick: () => {
        const from = limit;
        limit += STEP;
        keepPlace();
        void draw();
        list.querySelectorAll<HTMLElement>('a')[from]?.focus();
      },
    }),
  );
  const results = h('div', { class: 'rn-results', hidden: true }, h('div', { class: 'rn' }, status), list, message, next);

  /** A card like those of Roblox, so that everything that works on theirs works here. */
  const card = (entry: Found) => {
    const { universeId, placeId, name, playing, rating, genre, maturity } = entry;
    const details = more.get(universeId);
    const news: Partial<Record<Wish['order'], string>> = details
      ? {
          visits: t('visitsCount', short(details.visits)),
          favorites: t('favoritesCount', short(details.favoritedCount)),
          newest: t('createdAgo', ago(details.created)),
          updated: t('updatedAgo', ago(details.updated)),
        }
      : {};
    const time = looking.time === 'today' || looking.time === 'week' ? 'updated' : 'newest';
    const [best] = entry.in;
    const third =
      news[looking.order] ||
      (looking.time !== 'any' && news[time]) ||
      (best ? best.chart && t('placeIn', full(best.place), best.chart) : news.updated);
    return h(
      'li',
      { class: 'list-item game-card game-tile' },
      h(
        'div',
        { class: 'game-card-container' },
        h(
          'a',
          { class: 'game-card-link', href: `/games/${placeId}/experience`, 'data-universe': universeId },
          h('div', { class: 'game-card-thumb-container' }, picture(api.thumbnails.get('GameIcon', universeId))),
          h('div', { class: 'game-card-name game-name-title', title: name }, name),
          h(
            'div',
            { class: 'rn rn-card-lines' },
            h(
              'p',
              {},
              rating !== null && h('span', { title: t('rating') }, icon('like', 14), rated(rating)),
              h('span', { title: t('playing') }, icon('users', 14), short(playing)),
            ),
            h('small', {}, [genre, maturity.replace(/^.*?: /, '')].filter(Boolean).join(' · ')),
            third &&
              h('small', { title: entry.in.map((where) => t('placeIn', full(where.place), where.chart)).join('\n') }, third),
          ),
        ),
      ),
    );
  };

  const drawChips = () => {
    const counts = new Map<string, number>();
    // A genre that was kept from another chart needs its chip too, to be let go.
    for (const genre of looking.genres) counts.set(genre, 0);
    for (const { genre } of all) if (genre) counts.set(genre, 0);
    for (const { genre } of inside(fitting(all, looking, false))) if (genre) counts.set(genre, (counts.get(genre) as number) + 1);
    const known = new Map([...chips.children].map((chip) => [(chip as HTMLElement).dataset['genre'], chip as HTMLElement]));
    const names = [...counts.keys()].sort((a, b) => a.localeCompare(b));
    const wanted = names.map((genre) => {
      const chip =
        known.get(genre) ??
        h(
          'button',
          {
            type: 'button',
            class: 'rn-chip',
            'data-genre': genre,
            onClick: () => {
              const { genres } = looking;
              change({ genres: genres.includes(genre) ? genres.filter((other) => other !== genre) : [...genres, genre] });
            },
          },
          h('span', {}, genre),
          h('small'),
        );
      chip.setAttribute('aria-pressed', String(looking.genres.includes(genre)));
      chip.toggleAttribute('data-none', counts.get(genre) === 0);
      (chip.lastChild as HTMLElement).textContent = full(counts.get(genre) as number);
      return chip;
    });
    // What stays keeps its focus.
    if (wanted.length !== chips.childElementCount || wanted.some((chip, index) => chips.children[index] !== chip))
      chips.replaceChildren(...wanted);
  };

  /** What is of the age that is looked for. Without an answer about it, nobody can say. */
  const inside = (found: Found[]): Found[] => {
    const now = Date.now();
    return found.filter(({ universeId }) => {
      const details = more.get(universeId);
      return looking.time === 'any' || (details !== undefined && inTime(details, looking.time, now));
    });
  };
  const present = (fits: Found[]) => {
    const found = sorted(inside(fits), looking.order, more);
    last = found;
    fill(list, found.slice(0, limit).map(card));
    next.hidden = found.length <= limit;
    return found.length;
  };

  /** Shows what fits, or the rows of Roblox when nothing is asked for. */
  const draw = async (): Promise<void> => {
    const mine = ++turn;
    last = null;
    drawChips();
    clear.hidden = isAnything(looking);
    markFinding();
    results.hidden = isAnything(looking);
    if (results.hidden) return;
    if (!ready) {
      // After a failure, what went wrong stays, with its way to try again.
      if (asked || single) {
        status.textContent = '';
        fill(list);
        fill(message, skeleton(6, 'tile'));
        next.hidden = true;
      }
      return;
    }
    const fits = fitting(all, looking);
    const missing = () => (needsMore(looking) ? fits.filter(({ universeId }) => !more.has(universeId)) : []);
    const over = () => mine !== turn || signal.aborted;
    for (let round = 0; round < ROUNDS && missing().length > 0; round++) {
      status.textContent = t('lookingUp', full(missing().length));
      if (round > 0) {
        // What is known already is there to look at in the meantime.
        if (present(fits) > 0) fill(message);
        await new Promise((resolve) => setTimeout(resolve, BREAK));
        if (over()) return;
      } else if (list.childElementCount === 0) fill(message, skeleton(6, 'tile'));
      await Promise.all(
        missing().map(async ({ universeId }) => {
          const details = await api.experiences.get(universeId).catch(() => null);
          if (details) more.set(universeId, details);
        }),
      );
      if (over()) return;
      drawChips();
    }
    const count = present(fits);
    const unknown = missing().length;
    status.textContent = [
      plural('experiencesFound', count, full(all.length)),
      // Saying nothing about them would make the number look exact.
      unknown > 0 && t('notLookedUp', full(unknown)),
    ]
      .filter(Boolean)
      .join(' · ');
    fill(message, count === 0 && empty(t('nothingMatches')));
    if (at) scrollTo(0, at);
    arrived();
  };

  const change = (part: Partial<Wish>) => {
    looking = { ...looking, ...part };
    limit = STEP;
    keep(key, isAnything(looking) ? null : looking);
    keep(far, null);
    void draw();
  };

  /** Opens any one of those that fit. */
  const surprise = button({
    label: t('surprise'),
    icon: 'dice',
    size: 'small',
    onClick: () => {
      const from = isAnything(looking) && ready ? all : last;
      const any = from?.[Math.floor(Math.random() * from.length)];
      if (any) location.assign(`/games/${any.placeId}/experience`);
      else toast(t(from ? 'nothingMatches' : failed ? 'error_server' : 'loading'));
    },
  });
  const clear = button({
    label: t('clear'),
    icon: 'close',
    kind: 'quiet',
    size: 'small',
    onClick: () => {
      change(ANYTHING);
      input.value = '';
      drawControls();
      input.focus();
    },
  });
  // Stays in the page while the rest is drawn anew, so that typing is not cut off.
  const search = searchBox(t(single ? 'findInList' : 'findInCharts'), (text) => change({ text }));
  const input = search.querySelector('input') as HTMLInputElement;
  input.value = looking.text;
  controls.append(search);
  const drawControls = () => {
    const maturities = [...new Set([looking.maturity, ...all.map(({ maturity }) => maturity)].filter(Boolean))].sort();
    const choice = <K extends 'players' | 'rating' | 'time' | 'order'>(
      name: K,
      label: string,
      choices: { value: Wish[K]; label: string }[],
    ) => {
      const control = select(label, choices, looking[name], (value) => {
        control.toggleAttribute('data-on', value !== ANYTHING[name]);
        change({ [name]: value });
      });
      control.toggleAttribute('data-on', looking[name] !== ANYTHING[name]);
      return control;
    };
    const maturity = select(
      t('maturity'),
      [{ value: '', label: t('anyMaturity') }, ...maturities.map((value) => ({ value, label: value }))],
      looking.maturity,
      (value) => {
        maturity.toggleAttribute('data-on', value !== '');
        change({ maturity: value });
      },
    );
    maturity.toggleAttribute('data-on', looking.maturity !== '');
    while (search.nextSibling) search.nextSibling.remove();
    append(controls, [
      choice(
        'players',
        t('playing'),
        PLAYERS.map((value) => ({ value, label: t(`players_${value}`) })),
      ),
      choice(
        'rating',
        t('rating'),
        RATINGS.map((value) => ({
          value,
          label: value === 'any' ? t('anyRating') : t('ratedAtLeast', percent(Number(value) / 100)),
        })),
      ),
      choice(
        'time',
        t('age'),
        TIMES.map((value) => ({ value, label: t(`time_${value}`) })),
      ),
      (maturities.length > 1 || looking.maturity !== '') && maturity,
      choice(
        'order',
        t('sort'),
        ORDERS.map((value) => ({ value, label: single && value === 'place' ? t('asOnPage') : t(`order_${value}`) })),
      ),
      clear,
      surprise,
    ]);
  };

  /** Asks about everything that is on the page, once there is something, and again when Roblox adds more. */
  const loadList = async (): Promise<void> => {
    // By their experiences, so that one that is there twice counts once.
    const cards = [...new Map(cardsOnPage().map((card) => [card.universeId, card])).values()];
    const wanted = cards.map(({ universeId }) => universeId).join();
    if (cards.length === 0 || wanted === asked) return;
    asked = wanted;
    const found = await Promise.all(
      cards.map(async ({ universeId, placeId, name }) => {
        const [details, votes] = await Promise.all([
          api.experiences.get(universeId).catch(() => null),
          api.experiences.votes(universeId).catch(() => null),
        ]);
        if (details) more.set(universeId, details);
        return {
          universeId,
          placeId,
          name,
          playing: details?.playing ?? 0,
          rating: rating(votes),
          genre: details?.genre_l1 ?? '',
          maturity: '',
          in: [],
        };
      }),
    );
    // Roblox can have added more while these were asked about. Then the later answer counts.
    if (signal.aborted || wanted !== asked) return;
    known = found;
    sift();
    ready = true;
    await draw();
  };

  /** Reads the charts for the device and the place that Roblox shows them for. */
  const load = async (): Promise<void> => {
    if (single) return loadList();
    const query = new URLSearchParams(location.search);
    const [device, country] = [query.get('device') ?? 'computer', query.get('country') ?? 'all'];
    const wanted = [device, country].join('|');
    if (wanted === asked) return;
    asked = wanted;
    failed = false;
    ready = false;
    void draw();
    try {
      const charts = await api.charts.all(device, country, signal);
      // The address can have moved on while Roblox was answering.
      if (wanted !== asked) return;
      known = gather(charts);
      sift();
      ready = true;
      drawControls();
      await draw();
    } catch (error) {
      if (signal.aborted || wanted !== asked) return;
      failed = true;
      asked = '';
      status.textContent = '';
      fill(list);
      fill(
        message,
        failure(error, () => void load()),
      );
    }
  };

  const hide = (now: Unwanted) => {
    wanted = wantedBy(now);
    sift();
  };
  const now = await unwanted(
    vault,
    () => isOn('hiddenExperiences'),
    signal,
    (next) => {
      hide(next);
      void draw();
    },
  );
  if (signal.aborted) return;
  hide(now);
  drawControls();
  place(finder, searched ? 'before' : 'after', anchor);
  place(results, 'after', finder);
  if (single) {
    let timer: ReturnType<typeof setTimeout>;
    // Roblox fills the list bit by bit.
    each(LISTS, () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), SETTLED);
    });
    signal.addEventListener('abort', () => clearTimeout(timer));
  }
  onNavigate(() => void load(), signal);
  await load();
};
