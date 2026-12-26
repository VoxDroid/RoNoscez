import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERY } from '../../../../src/features/experiences/live.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/games/20/Game';
const GAMES = 'games /v1/games';

const meta = '<div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20"></div>';
const stats = (playing = '1,200', favorites = '5,000', visits = '2,000,000') => `
  <ul class="game-stat-container">
    <li class="game-stat"><p class="text-label">Active</p><p class="players">${playing}</p></li>
    <li class="game-stat"><p class="text-label">Favorites</p><p data-testid="game-favorites-count">${favorites}</p></li>
    <li class="game-stat"><p class="text-label">Visits</p><p id="game-visits-count">${visits}</p></li>
  </ul>`;

const numbers = (playing: number, favoritedCount = 5001, visits = 2_000_100) => ({
  data: [
    {
      id: 10,
      rootPlaceId: 20,
      name: 'Game',
      creator: { id: 1, name: 'Maker', type: 'User' },
      playing,
      favoritedCount,
      visits,
      maxPlayers: 10,
      created: '2026-01-01T00:00:00Z',
      updated: '2026-01-01T00:00:00Z',
    },
  ],
});

/** Answers with each of these in turn, and then with the last one. */
function inTurn(...answers: unknown[]) {
  let turn = 0;
  return () => answers[Math.min(turn++, answers.length - 1)];
}

const players = () => textOf($('.players'));
const favorites = () => textOf($('[data-testid="game-favorites-count"]'));
const visits = () => textOf($('#game-visits-count'));
const change = () => $('.rn-live');
const shown = () => [players(), favorites(), visits(), textOf(change()), change().classList.contains('rn-good')];
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));
/** Like `vi.waitFor`, which would move the made-up clock on and make the next round come early. */
async function until(check: () => void): Promise<void> {
  for (let tries = 0; tries < 200; tries++) {
    try {
      return check();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
  check();
}
/** Lets the next round start, and waits for what it asks. */
const tick = async (times = 1) => {
  vi.advanceTimersByTime(EVERY * times);
  await pause();
};

async function open(answer: unknown, html = stats()) {
  page(meta + html);
  return run('liveNumbers', WHERE, { [GAMES]: answer });
}

let visible: DocumentVisibilityState;
const turnTo = async (state: DocumentVisibilityState) => {
  visible = state;
  document.dispatchEvent(new Event('visibilitychange'));
  await pause();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  visible = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible);
});

describe('live numbers', () => {
  it('writes what Roblox says now where Roblox wrote its numbers', async () => {
    const written = () => $('.players').firstChild;
    page(meta + stats());
    const text = written();
    const { roblox, errors } = await run('liveNumbers', WHERE, { [GAMES]: numbers(1234) });
    await until(() => expect(players()).toBe('1,234'));
    expect(shown()).toEqual(['1,234', '5,001', '2,000,100', '', false]);
    // Roblox can still write into the text that it made.
    expect(written()).toBe(text);
    expect($('.players').nextElementSibling).toBe(change());
    expect(change().title).toBe('Change since you opened this page');
    expect(roblox.calls[0]?.url.searchParams.get('universeIds')).toBe('10');
    expect(errors).toEqual([]);
  });

  it('counts on, and says how much the players changed since the first look', async () => {
    const { roblox } = await open(inTurn(numbers(1000), numbers(3500, 5002, 2_000_200), numbers(900), numbers(1000)));
    await until(() => expect(players()).toBe('1,000'));
    vi.advanceTimersByTime(EVERY - 1);
    await pause();
    expect(roblox.calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    await until(() => expect(shown()).toEqual(['3,500', '5,002', '2,000,200', '+2,500', true]));
    await tick();
    await until(() => expect(shown().slice(3)).toEqual(['−100', false]));
    await tick();
    await until(() => expect(shown().slice(3)).toEqual(['', false]));
  });

  it('leaves a number that Roblox rounds as it is, and still counts the change', async () => {
    const { errors } = await open(inTurn(numbers(1000), numbers(1002)), stats('1,200', '5K+', '2.5M+'));
    await until(() => expect(players()).toBe('1,000'));
    await tick();
    await until(() => expect(shown()).toEqual(['1,002', '5K+', '2.5M+', '+2', true]));
    expect(errors).toEqual([]);
  });

  it('does without numbers that are not on the page', async () => {
    const html = `<ul class="game-stat-container"><li class="game-stat"><p>Active</p><p class="players">7</p></li>
      <li class="game-stat"><p data-testid="game-favorites-count"></p></li></ul>`;
    const { errors } = await open(numbers(8), html);
    await until(() => expect(players()).toBe('8'));
    expect(favorites()).toBe('');
    expect(errors).toEqual([]);
  });

  it.each([
    ['is busy', status(429)],
    ['fails', status(500)],
    ['has nothing about it', { data: [] }],
  ])('keeps the numbers of Roblox while it %s, and counts from the first answer', async (_, broken) => {
    let down = true;
    let playing = 800;
    const { errors } = await open(() => (down ? broken : numbers(playing)));
    await pause();
    expect(shown()).toEqual(['1,200', '5,000', '2,000,000', '', false]);
    down = false;
    await tick();
    await until(() => expect(shown()).toEqual(['800', '5,001', '2,000,100', '', false]));
    playing = 805;
    await tick();
    await until(() => expect(shown().slice(3)).toEqual(['+5', true]));
    expect(errors).toEqual([]);
  });

  it('asks nothing while the tab is out of sight, and asks at once when it is back', async () => {
    visible = 'hidden';
    const { roblox } = await open(numbers(50));
    await tick(2);
    expect(roblox.calls).toHaveLength(0);
    expect(players()).toBe('1,200');
    await turnTo('hidden');
    expect(roblox.calls).toHaveLength(0);
    await turnTo('visible');
    await until(() => expect(shown().slice(0, 1)).toEqual(['50']));
    expect(roblox.calls).toHaveLength(1);
    await turnTo('hidden');
    await tick();
    expect(roblox.calls).toHaveLength(1);
  });

  it('looks at most every ten seconds, however often somebody comes back to the tab', async () => {
    vi.setSystemTime(Date.parse('2026-06-15T12:00:00Z'));
    const { roblox } = await open(numbers(50));
    await until(() => expect(players()).toBe('50'));
    const back = async (later: number) => {
      vi.setSystemTime(Date.parse('2026-06-15T12:00:00Z') + later);
      await turnTo('hidden');
      await turnTo('visible');
      return roblox.calls.length;
    };
    expect([await back(0), await back(9_999), await back(10_000), await back(19_999)]).toEqual([1, 1, 2, 2]);
  });

  it('leaves a number alone that Roblox does not give', async () => {
    const some = (fields: Record<string, number>) => ({ data: [{ id: 10, ...fields }] });
    const { errors } = await open(
      inTurn(some({ visits: 3 }), some({ playing: 8 }), some({ favoritedCount: 4 }), some({ playing: 9 })),
    );
    await until(() => expect(visits()).toBe('3'));
    // Without the players there is no change to speak of yet.
    expect(shown()).toEqual(['1,200', '5,000', '3', '', false]);
    await tick();
    await until(() => expect(shown()).toEqual(['8', '5,000', '3', '', false]));
    await tick();
    await until(() => expect(shown()).toEqual(['8', '4', '3', '', false]));
    await tick();
    await until(() => expect(shown()).toEqual(['9', '4', '3', '+1', true]));
    expect(errors).toEqual([]);
  });

  it('asks and changes nothing more once it is turned off', async () => {
    const { roblox, vault } = await open(numbers(1000));
    await until(() => expect(players()).toBe('1,000'));
    await vault.settings.update((saved) => ({ ...saved, liveNumbers: { on: false } }));
    expect($$('.rn-live')).toHaveLength(0);
    await tick(3);
    await turnTo('visible');
    expect(roblox.calls).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('writes nothing when turned off while Roblox is answering', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open(() => new Promise((resolve) => (answer = resolve)));
    await until(() => expect(roblox.to(GAMES)).toHaveLength(1));
    stop();
    answer(numbers(9));
    await pause();
    expect(players()).toBe('1,200');
    expect($$('.rn-live')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(errors).toEqual([]);
  });

  it('waits for Roblox to draw the numbers', async () => {
    page(meta);
    const { roblox } = await run('liveNumbers', WHERE, { [GAMES]: numbers(3) });
    await pause();
    expect(roblox.calls).toHaveLength(0);
    page(stats());
    await until(() => expect(players()).toBe('3'));
  });
});
