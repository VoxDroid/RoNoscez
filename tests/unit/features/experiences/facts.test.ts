import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Experience } from '../../../../src/api/experiences.ts';
import { day, moment } from '../../../../src/core/format.ts';
import type { Spent } from '../../../../src/core/spent.ts';
import { copyable, rated, rating, spentFact, visitsPerDay } from '../../../../src/features/experiences/facts.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/games/21/Game';
const GAMES = 'games /v1/games';
const VOTES = 'games /v1/games/votes';
const WEEK = 'apis /parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const DAY = 86_400_000;

// A place inside an experience: its own id differs from that of the start place.
const HTML = `
  <div id="game-detail-meta-data" data-universe-id="10" data-place-id="21" data-root-place-id="20" data-place-name="Level 2"></div>
  <div class="game-about-tab-container"><div class="game-description-container"></div><div class="game-badges-list"></div></div>`;

const details = (extra: Record<string, unknown> = {}) => ({
  id: 10,
  rootPlaceId: 20,
  name: 'Game',
  creator: { id: 1, name: 'Maker', type: 'User' },
  playing: 5,
  visits: 10_000,
  maxPlayers: 10,
  created: new Date(NOW - 100 * DAY).toISOString(),
  updated: new Date(NOW - 3 * DAY).toISOString(),
  ...extra,
});

const ROUTES = {
  [GAMES]: { data: [details()] },
  [VOTES]: { data: [{ id: 10, upVotes: 900, downVotes: 100 }] },
};

const shown = () => $$('.rn-experience-facts .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))]);
const value = (label: string) => shown().find(([name]) => name === label)?.[1];
const toasted = () => textOf(document.querySelector('.rn-toast'));

async function open(routes: Record<string, unknown> = ROUTES) {
  page(HTML);
  return run('experienceFacts', WHERE, routes, {}, ['hiddenExperiences']);
}

async function ready(routes: Record<string, unknown> = ROUTES) {
  const running = await open(routes);
  await vi.waitFor(() => expect(value('Universe ID')).toBe('10'));
  return running;
}

let written: string[];
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  written = [];
  vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(async (text) => {
    written.push(text);
  });
});

describe('rating', () => {
  it('is the share of likes', () => {
    expect(rating({ id: 1, upVotes: 3, downVotes: 1 })).toBe(0.75);
    expect(rating({ id: 1, upVotes: 0, downVotes: 4 })).toBe(0);
    expect(rating({ id: 1, upVotes: 4, downVotes: 0 })).toBe(1);
  });

  it('is unknown without votes', () => {
    expect(rating(null)).toBeNull();
    expect(rating({ id: 1, upVotes: 0, downVotes: 0 })).toBeNull();
  });
});

describe('rated', () => {
  it.each([
    [0.929, '92%'],
    [0.9299999, '92%'],
    [0.93, '93%'],
    // Shares that a computer keeps a little below what they are.
    [0.57, '57%'],
    [0.29, '29%'],
    [1, '100%'],
    [0, '0%'],
  ])('cuts %f to %s, as Roblox does', (share, text) => {
    expect(rated(share)).toBe(text);
  });
});

describe('visitsPerDay', () => {
  const made = (visits: number, created: number) => ({ visits, created }) as Experience;

  it('divides by the days since it was made and rounds', () => {
    expect(visitsPerDay(made(1000, NOW - 10 * DAY), NOW)).toBe(100);
    expect(visitsPerDay(made(10, NOW - 3 * DAY), NOW)).toBe(3);
    expect(visitsPerDay(made(0, NOW - 3 * DAY), NOW)).toBe(0);
  });

  it('counts a new experience as one day old, also with a clock that is behind', () => {
    expect(visitsPerDay(made(500, NOW - DAY / 4), NOW)).toBe(500);
    expect(visitsPerDay(made(500, NOW + DAY), NOW)).toBe(500);
  });

  it('counts from now unless told otherwise', () => {
    expect(visitsPerDay(made(1000, NOW - 20 * DAY))).toBe(50);
  });
});

describe('copyable', () => {
  it('copies the id it shows', async () => {
    const button = copyable(1234);
    expect(textOf(button)).toBe('1234');
    button.click();
    await vi.waitFor(() => expect(written).toEqual(['1234']));
    expect(toasted()).toBe('Copied');
  });
});

describe('experience facts', () => {
  it('shows the numbers below the description', async () => {
    const { errors, roblox } = await ready();
    expect(shown()).toEqual([
      ['Rating', '90%'],
      ['Updated', '3 days ago'],
      ['Created', 'Mar 7, 2026'],
      ['Visits per day', '100'],
      ['Place ID', '21'],
      ['Universe ID', '10'],
    ]);
    const hints = $$('.rn-experience-facts .rn-fact').map((fact) => fact.title);
    expect(hints).toEqual([
      '900 likes, 100 dislikes',
      moment(NOW - 3 * DAY),
      moment(NOW - 100 * DAY),
      '10,000 visits in total, divided by the days since it was created',
      '',
      '',
    ]);
    expect(textOf($('.rn-experience-facts h2'))).toBe('At a glance');
    expect($('.game-description-container').nextElementSibling?.firstElementChild).toBe($('.rn-experience-facts'));
    expect(roblox.to(WEEK)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('copies the ids', async () => {
    await ready();
    byName('21').click();
    byName('10').click();
    await vi.waitFor(() => expect(written).toEqual(['21', '10']));
  });

  it('says so when the browser will not copy', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('no'));
    await ready();
    byName('21').click();
    await vi.waitFor(() => expect(toasted()).toBe('Your browser did not allow copying'));
  });

  it('shows no rating without votes and writes zero visits as 0', async () => {
    await ready({ [GAMES]: { data: [details({ visits: 0 })] }, [VOTES]: { data: [{ id: 10, upVotes: 0, downVotes: 0 }] } });
    expect(value('Rating')).toBeUndefined();
    expect(value('Visits per day')).toBe('0');
  });

  it('does without votes that cannot be read', async () => {
    await ready({ [GAMES]: ROUTES[GAMES], [VOTES]: status(500) });
    expect(value('Rating')).toBeUndefined();
    expect(value('Updated')).toBe('3 days ago');
  });

  it('shows how long you played this week', async () => {
    signIn();
    await ready({ ...ROUTES, [WEEK]: { universeWeeklyScreentimes: [{ universeId: 10, weeklyMinutes: 200 }] } });
    expect(shown()[1]).toEqual(['Your week', '3 hr 20 min']);
    expect($$('.rn-experience-facts .rn-fact')[1]?.title).toBe(
      'How long you played this in the last seven days, counted by Roblox',
    );
  });

  it.each([
    ['played nothing', { universeWeeklyScreentimes: [{ universeId: 10, weeklyMinutes: 0 }] }],
    ['played only others', { universeWeeklyScreentimes: [{ universeId: 11, weeklyMinutes: 30 }] }],
    ['is refused', status(403)],
  ])('leaves the week out when the answer %s', async (_, answer) => {
    signIn();
    const { roblox } = await ready({ ...ROUTES, [WEEK]: answer });
    expect(roblox.to(WEEK)).toHaveLength(1);
    expect(value('Your week')).toBeUndefined();
    expect(value('Rating')).toBe('90%');
  });

  it('says that Roblox shares nothing when the experience is missing', async () => {
    await open({ [GAMES]: { data: [{ id: 10, name: 'broken' }] }, [VOTES]: ROUTES[VOTES] });
    await vi.waitFor(() =>
      expect(textOf($('.rn-experience-facts .rn-empty'))).toBe('Roblox shares no details about this experience.'),
    );
    expect(shown()).toEqual([]);
    expect(byName('Pin')).toBeDefined();
  });

  it('offers another try after an error', async () => {
    let down = true;
    await open({ ...ROUTES, [GAMES]: () => (down ? status(500) : ROUTES[GAMES]) });
    await vi.waitFor(() => expect($$('.rn-experience-facts [role=alert]')).toHaveLength(1));
    down = false;
    byName('Try again').click();
    await vi.waitFor(() => expect(value('Rating')).toBe('90%'));
  });

  it('pins the start place under the name of the experience, and unpins it', async () => {
    const { vault } = await ready();
    const other = { universeId: 99, placeId: 98, name: 'Other' };
    await vault.pins.set([other]);
    expect(byName('Pin').getAttribute('aria-pressed')).toBe('false');

    byName('Pin').click();
    await vi.waitFor(() => expect(toasted()).toBe('Pinned Game'));
    expect(await vault.pins.get()).toEqual([{ universeId: 10, placeId: 20, name: 'Game' }, other]);
    expect(byName('Unpin').getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(byName('Unpin'));
    expect(await vault.hidden.get()).toEqual([]);

    byName('Unpin').click();
    await vi.waitFor(() => expect(toasted()).toBe('Unpinned Game'));
    expect(await vault.pins.get()).toEqual([other]);
    expect(byName('Pin').getAttribute('aria-pressed')).toBe('false');
  });

  it('hides an experience and shows it again', async () => {
    const { vault } = await ready();
    byName('Hide').click();
    await vi.waitFor(() => expect(toasted()).toMatch(/^Game is now hidden from lists/));
    expect(await vault.hidden.get()).toEqual([{ universeId: 10, placeId: 20, name: 'Game' }]);
    expect(await vault.pins.get()).toEqual([]);

    byName('Show again').click();
    await vi.waitFor(() => expect(toasted()).toBe('Game shows up in lists again'));
    expect(await vault.hidden.get()).toEqual([]);
    expect(byName('Hide').getAttribute('aria-pressed')).toBe('false');
  });

  it('offers no Hide while hiding is switched off', async () => {
    page(HTML);
    await run('experienceFacts', WHERE, ROUTES, {}, ['pins']);
    await vi.waitFor(() => expect(value('Universe ID')).toBe('10'));
    expect(byName('Pin')).toBeDefined();
    expect(byName('Hide').closest('[hidden]')).not.toBeNull();
    expect(byName('Pin').closest('[hidden]')).toBeNull();
  });

  it('starts from what is saved and follows other tabs', async () => {
    const { vault } = await ready();
    await vault.pins.set([{ universeId: 10, placeId: 20, name: 'Game' }]);
    expect(byName('Unpin').getAttribute('aria-pressed')).toBe('true');
    await vault.pins.set([]);
    expect(byName('Pin').getAttribute('aria-pressed')).toBe('false');
    await vault.hidden.set([{ universeId: 10, placeId: 20, name: 'Game' }]);
    expect(byName('Show again').getAttribute('aria-pressed')).toBe('true');
  });

  it('pins under the name on the page when Roblox gives none', async () => {
    const { vault } = await open({ [GAMES]: { data: [] } });
    await vi.waitFor(() => expect(byName('Pin')).toBeDefined());
    byName('Pin').click();
    await vi.waitFor(() => expect(toasted()).toBe('Pinned Level 2'));
    expect(await vault.pins.get()).toEqual([{ universeId: 10, placeId: 20, name: 'Level 2' }]);
  });

  it('pins under the id when there is no name anywhere', async () => {
    page(HTML.replace('Level 2', ''));
    const { vault } = await run('experienceFacts', WHERE, { [GAMES]: { data: [] } });
    await vi.waitFor(() => expect(byName('Pin')).toBeDefined());
    byName('Pin').click();
    await vi.waitFor(async () => expect((await vault.pins.get())[0]?.name).toBe('10'));
  });

  describe('while the games service is down', () => {
    const listeners = process.listeners('unhandledRejection');
    // The press is not awaited by anyone, so its failure would end the whole run.
    beforeEach(() => {
      process.removeAllListeners('unhandledRejection');
      process.on('unhandledRejection', () => undefined);
    });
    afterEach(() => {
      process.removeAllListeners('unhandledRejection');
      for (const listener of listeners) process.on('unhandledRejection', listener);
    });

    // The name is only for show, so a failed lookup must not swallow the press.
    it('still pins', async () => {
      const { vault } = await open({ [GAMES]: status(500) });
      await vi.waitFor(() => expect($$('.rn-experience-facts [role=alert]')).toHaveLength(1));
      byName('Pin').click();
      await vi.waitFor(async () => expect(await vault.pins.get()).toHaveLength(1), { timeout: 300 });
    });
  });

  it('keeps a hostile name as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await ready({ ...ROUTES, [GAMES]: { data: [details({ name })] } });
    byName('Pin').click();
    await vi.waitFor(() => expect(toasted()).toBe(`Pinned ${name}`));
    expect($$('img')).toHaveLength(0);
  });

  it('leaves nothing behind when the page is left during a request', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open({
      ...ROUTES,
      [GAMES]: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await vi.waitFor(() => expect(roblox.to(GAMES)).toHaveLength(1));
    stop();
    answer(ROUTES[GAMES]);
    await new Promise((resolve) => setTimeout(resolve));
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes everything away when turned off and stops following storage', async () => {
    const { vault } = await ready();
    await vault.settings.update((saved) => ({ ...saved, experienceFacts: { on: false }, hiddenExperiences: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    const events = chrome.storage.local.onChanged as unknown as { size: number };
    // Only the settings themselves are still being followed.
    expect(events.size).toBe(1);
  });
});

const bought = (amount: number, universe: number, extra: Record<string, unknown> = {}) => ({
  at: NOW - 40 * DAY,
  amount,
  tickets: 0,
  type: 'GamePass',
  id: amount,
  name: 'Pass',
  place: 'Game',
  universe,
  who: 'Maker',
  ...extra,
});
const spending = (userId: number | null, list = [bought(1200, 10), bought(50, 11), bought(34, 10)]): Spent => ({
  userId,
  at: NOW - 2 * DAY,
  list,
});

describe('spentFact', () => {
  it('adds up what the account that is signed in spent in this experience', () => {
    signIn();
    const found = spentFact(spending(7), 10);
    expect(found?.label).toBe('You spent here');
    expect(textOf(found?.value as HTMLElement)).toBe('Robux 1,234');
    // Streamer mode covers what has this class.
    expect((found?.value as HTMLElement | undefined)?.className).toBe('rn-private');
    expect(found?.hint).toBe(`From Lifetime spending on the Transactions page, read on ${day(NOW - 2 * DAY)}`);
  });

  it.each([
    ['nothing was spent here', spending(7), 12],
    ['only Tickets were spent here', spending(7, [bought(0, 10, { tickets: 400 })]), 10],
    ['it was another account', spending(8), 10],
    ['nobody read it', spending(null), 10],
  ])('is not there when %s', (_, spent, universeId) => {
    signIn();
    expect(spentFact(spent, universeId)).toBeNull();
  });

  it('is not there for somebody who is signed out', () => {
    expect(spentFact(spending(7), 10)).toBeNull();
    expect(spentFact(spending(null), 10)).toBeNull();
  });
});

describe('what you spent in an experience', () => {
  it('stands with the other numbers, after your week', async () => {
    signIn();
    await chrome.storage.local.set({ spent: spending(7) });
    await ready({ ...ROUTES, [WEEK]: { universeWeeklyScreentimes: [{ universeId: 10, weeklyMinutes: 200 }] } });
    expect(shown().slice(1, 3)).toEqual([
      ['Your week', '3 hr 20 min'],
      ['You spent here', 'Robux 1,234'],
    ]);
  });

  it('is not shown to another account in the same browser', async () => {
    signIn(8);
    await chrome.storage.local.set({ spent: spending(7) });
    await ready();
    expect(value('You spent here')).toBeUndefined();
  });
});

describe('buttons that would do nothing', () => {
  const offered = () =>
    $$('.rn-experience-facts .rn-panel-actions button')
      .filter((button) => !button.closest('[hidden]'))
      .map((button) => textOf(button));
  const start = async (also: ('pins' | 'hiddenExperiences')[]) => {
    page(HTML);
    const running = await run('experienceFacts', WHERE, ROUTES, {}, also);
    await vi.waitFor(() => expect(value('Universe ID')).toBe('10'));
    const turn = (id: 'pins' | 'hiddenExperiences', on: boolean) =>
      running.vault.settings.update((saved) => ({ ...saved, [id]: { on } }));
    return { ...running, turn };
  };

  it('come and go with the switches of the other features while the page is open', async () => {
    const { turn } = await start([]);
    expect(offered()).toEqual([]);
    await turn('hiddenExperiences', true);
    expect(offered()).toEqual(['Hide']);
    await turn('pins', true);
    expect(offered()).toEqual(['Pin', 'Hide']);
    await turn('hiddenExperiences', false);
    expect(offered()).toEqual(['Pin']);
  });

  it('keep Unpin for what is pinned while the pins are off', async () => {
    const { vault } = await start(['hiddenExperiences']);
    await vault.pins.set([{ universeId: 10, placeId: 20, name: 'Game' }]);
    expect(offered()).toEqual(['Unpin', 'Hide']);
    byName('Unpin').click();
    await vi.waitFor(() => expect(offered()).toEqual(['Hide']));
  });

  it('offer to put what was just pinned into the folder that is open', async () => {
    const { vault } = await start(['pins']);
    await vault.shelves.set([{ name: 'Games', ids: [9], closed: false }]);
    await vault.view.update((view) => ({ ...view, shelf: 'Games' }));
    await vault.pins.set([{ universeId: 9, placeId: 90, name: 'Older' }]);
    byName('Pin').click();
    await vi.waitFor(() => expect(toasted()).toContain('Put in Games'));
    byName('Put in Games').click();
    await vi.waitFor(async () => expect((await vault.shelves.get())[0]?.ids).toEqual([9, 10]));
  });
});
