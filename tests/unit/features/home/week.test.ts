import { describe, expect, it, vi } from 'vitest';
import { $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const HOME = 'https://www.roblox.com/home';
const WEEK = 'apis /parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe';

const INFO = '<div class="game-card-thumb-container"></div>';
const WIDE = '<div class="featured-game-icon-container"></div>';
const card = (id: string, href: string, inside = INFO, more = '') =>
  `<div class="game-card ${more}" id="c${id}"><a class="game-card-link" ${href}>${inside}</a></div>`;
const answer = (...played: [number, number][]) => ({
  universeWeeklyScreentimes: played.map(([universeId, weeklyMinutes]) => ({ universeId, weeklyMinutes })),
});
const said = () => $$('.game-card').map((entry) => textOf(entry.querySelector('.rn-week')));
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('played this week', () => {
  it('is on the pictures of what was played, whichever way the cards say what they are', async () => {
    signIn(7);
    page(
      card('1', 'href="/games/10/x?universeId=1"', WIDE) +
        card('2', 'id="2" href="/games/20/x"') +
        card('3', 'href="/games/30/x?universeId=3"') +
        card('4', 'href="/games/40/x"') +
        card('6', 'data-universe="6" href="/games/60/experience"') +
        card('5', 'href="/games/50/x?universeId=5"', INFO, 'sponsored'),
    );
    const { roblox, errors } = await run('weekPlayed', HOME, { [WEEK]: answer([1, 200], [2, 45], [3, 0], [5, 60], [6, 45]) });
    await vi.waitFor(() => expect(said()).toEqual(['3 hr 20 min this week', '45 min this week', '', '', '45 min this week', '']));
    expect($$('.rn-week')).toHaveLength(3);
    expect($$('.rn-week')[0]?.title).toBe('3 hr 20 min this week');
    expect(roblox.calls).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it.each([
    ['nothing was played', () => answer()],
    ['Roblox does not say', () => status(403)],
  ])('is not there when %s', async (_, route) => {
    signIn(7);
    page(card('1', 'href="/games/10/x?universeId=1"'));
    const { errors } = await run('weekPlayed', HOME, { [WEEK]: route });
    await pause();
    expect(said()).toEqual(['']);
    expect(errors).toEqual([]);
  });

  it('asks nothing for visitors', async () => {
    page(card('1', 'href="/games/10/x?universeId=1"'));
    const { roblox } = await run('weekPlayed', HOME, { [WEEK]: answer([1, 5]) });
    await pause();
    expect(roblox.calls).toEqual([]);
  });
});
