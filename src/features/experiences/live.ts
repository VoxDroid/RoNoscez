import type { Live } from '../../api/experiences.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { isExact } from '../marketplace/balance.ts';
import { experienceMeta } from './meta.ts';

/** Roblox itself has new numbers only every few minutes. */
export const EVERY = 60_000;
const PAUSE = 10_000;

/** The first number is always how many are playing. It stands below its name. */
const PLAYERS = '.game-stat-container > .game-stat:first-child > :nth-child(2)';

/** Where Roblox writes each number. */
const NUMBERS: Record<string, (now: Live) => number | null> = {
  [PLAYERS]: (now) => now.playing,
  '.game-stat [data-testid="game-favorites-count"]': (now) => now.favoritedCount,
  '#game-visits-count': (now) => now.visits,
};

/** The numbers on the page of an experience go on counting, and say how much changed since you came. */
export const liveNumbers: Run<'liveNumbers'> = async (context) => {
  const { api, signal, place, first } = context;
  const { universeId } = await experienceMeta(context);
  const players = await first(PLAYERS);
  let before: number | null = null;
  const change = h('span', { class: 'rn rn-live' });

  let last = 0;
  const look = async () => {
    // Going back and forth between tabs is no reason to ask each time.
    if (document.visibilityState !== 'visible' || Date.now() - last < PAUSE) return;
    last = Date.now();
    // Roblox's own numbers stay when it is busy.
    const now = await api.experiences.live(universeId, signal).catch(() => null);
    if (!now || signal.aborted) return;
    for (const [selector, read] of Object.entries(NUMBERS)) {
      // The text itself changes, not the element, so Roblox can still write there. A number that it rounds stays as it is.
      const text = document.querySelector(selector)?.firstChild;
      const value = read(now);
      if (value !== null && text instanceof Text && isExact(text.data)) text.data = full(value);
    }
    if (now.playing === null) return;
    before ??= now.playing;
    const difference = now.playing - before;
    change.textContent = difference === 0 ? '' : `${difference > 0 ? '+' : '−'}${full(Math.abs(difference))}`;
    change.title = t('liveHint');
    change.classList.toggle('rn-good', difference > 0);
  };
  place(change, 'after', players);
  const timer = setInterval(() => void look(), EVERY);
  signal.addEventListener('abort', () => clearInterval(timer));
  document.addEventListener('visibilitychange', () => void look(), { signal });
  await look();
};
