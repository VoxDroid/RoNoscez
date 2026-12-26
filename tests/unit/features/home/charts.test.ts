import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BREAK, KEPT, SETTLED } from '../../../../src/features/home/charts.ts';
import { $, $$, byName, choose, page, run, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { experience, saveElsewhere, toastText } from './fixtures.ts';

const CHARTS = 'https://www.roblox.com/charts';
const SORTS = 'apis /explore-api/v1/get-sorts';
const GAMES = 'games /v1/games';

const game = (universeId: number, name: string, extra: Record<string, unknown> = {}) => ({
  universeId,
  rootPlaceId: universeId * 10,
  name,
  playerCount: universeId * 100,
  ...extra,
});

/** Three experiences in two charts. One is in both. */
const SOME = [
  {
    sortId: 'top-trending',
    sortDisplayName: 'Top Trending',
    games: [
      game(9, 'Paid for', { isSponsored: true }),
      game(1, 'Obby Tower', {
        genreL1: 'Obby',
        ageRecommendationDisplayName: 'Maturity: Mild',
        totalUpVotes: 9,
        totalDownVotes: 1,
      }),
      game(2, 'Cafe Tycoon', { genreL1: 'Tycoon', ageRecommendationDisplayName: 'Maturity: Minimal' }),
    ],
  },
  { sortId: 'up-and-coming', sortDisplayName: 'Up-and-Coming', games: [game(3, 'Sword Fight'), game(1, 'Obby Tower')] },
];

/** When each was made and changed, and how often it was visited and liked. */
const DETAILS: Record<number, Record<string, unknown>> = {
  1: { visits: 5_000, favoritedCount: 10, created: '2019-01-01T00:00:00Z', updated: '2026-01-10T09:00:00Z' },
  2: { visits: 9_000_000, favoritedCount: 30, created: '2026-01-01T12:00:00Z', updated: '2026-01-05T12:00:00Z' },
  3: { visits: 700, favoritedCount: 20, created: '2025-06-01T00:00:00Z', updated: '2025-07-01T00:00:00Z' },
};

const answer = (call: { url: URL }) => ({
  data: (call.url.searchParams.get('universeIds') ?? '')
    .split(',')
    .map(Number)
    .map((id) => experience(id, DETAILS[id])),
});

const routes = (extra: Record<string, unknown> = {}, charts: unknown = SOME) => ({
  [SORTS]: { sorts: charts },
  [GAMES]: answer,
  ...extra,
});

/** A promise that is answered when the test says so. */
function later() {
  let give: (value: unknown) => void = () => undefined;
  const promise = new Promise((resolve) => (give = resolve));
  return { promise, give };
}

const rest = () => vi.advanceTimersByTimeAsync(200);

async function open(where = CHARTS, over: Record<string, unknown> = routes()) {
  page('<div class="filters-container"></div><div class="games-list-container">Roblox</div>');
  const running = await run('chartFinder', where, over);
  await rest();
  return running;
}

const names = () => $$('.rn-found .game-card-name').map(textOf);
const results = () => $('.rn-results');
const note = () => textOf($('.rn-results .rn-note'));
const chips = () => $$('.rn-chip').map((chip) => [textOf(chip), chip.getAttribute('aria-pressed')]);
const chip = (genre: string) => $(`.rn-chip[data-genre="${genre}"]`);
const box = () => $<HTMLInputElement>('.rn-finder input');
const more = () => $('.rn-results > .rn:last-child');
const finding = () => document.documentElement.hasAttribute('data-rn-finding');
const kept = () => JSON.parse(sessionStorage.getItem(KEPT) ?? 'null');
const line = (name: string) => $$('.rn-found li').find((card) => textOf($('.game-card-name', card)) === name) as HTMLElement;

async function type(text: string) {
  box().value = text;
  box().dispatchEvent(new Event('input'));
  await rest();
}

async function pick(name: string, value: string) {
  choose(name, value);
  await rest();
}

async function press(element: HTMLElement) {
  element.click();
  await rest();
}

async function go(path: string) {
  history.pushState(null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
  await rest();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-10T12:00:00Z'));
  sessionStorage.clear();
  vi.stubGlobal('navigation', undefined);
});

describe('the search in all charts', () => {
  it('is under the filters of Roblox, and leaves its rows alone until something is asked', async () => {
    const { errors } = await open();
    expect($('.filters-container').nextElementSibling?.matches('.rn-finder')).toBe(true);
    expect($('.rn-finder').nextElementSibling).toBe(results());
    expect(results().hidden).toBe(true);
    expect(finding()).toBe(false);
    expect(byName('Clear').hidden).toBe(true);
    expect(chips()).toEqual([
      ['Obby1', 'false'],
      ['Tycoon1', 'false'],
    ]);
    expect(errors).toEqual([]);
  });

  it('does nothing on the search of Roblox, which looks alike', async () => {
    const { roblox } = await open('https://www.roblox.com/discover');
    expect(roblox.calls).toHaveLength(0);
    expect($$('.rn-finder, .rn-results')).toHaveLength(0);
  });

  it.each([
    ['', 'computer', 'all'],
    ['?device=phone&country=de', 'phone', 'de'],
  ])('asks for the charts of the device and country in the address "%s"', async (query, device, country) => {
    const { roblox } = await open(`${CHARTS}${query}`);
    const { searchParams } = (roblox.to(SORTS)[0] as { url: URL }).url;
    expect([searchParams.get('device'), searchParams.get('country')]).toEqual([device, country]);
  });

  it('neither shows nor counts what is hidden, also when that changes', async () => {
    const hidden = (placeId: number) => ({ universeId: placeId / 10, placeId, name: 'Hidden' });
    await chrome.storage.local.set({ hidden: [hidden(10)] });
    page('<div class="filters-container"></div><div class="games-list-container">Roblox</div>');
    const { vault } = await run('chartFinder', CHARTS, routes(), {}, ['hiddenExperiences']);
    await rest();
    await type('o');
    expect(names().sort()).toEqual(['Cafe Tycoon', 'Sword Fight']);
    expect(note()).toBe('2 of 2 experiences');
    expect(chips()).toEqual([['Tycoon1', 'false']]);
    await vault.hidden.set([hidden(20)]);
    await rest();
    expect(names().sort()).toEqual(['Obby Tower', 'Sword Fight']);
  });

  it('adds nothing when it is turned off while it reads what is hidden', async () => {
    page('<div class="filters-container"></div>');
    const get = chrome.storage.local.get.bind(chrome.storage.local);
    const { promise, give } = later();
    vi.spyOn(chrome.storage.local, 'get').mockImplementation((async (key: string) => {
      if (key === 'hidden') await promise;
      return get(key);
    }) as never);
    const { stop } = await run('chartFinder', CHARTS, routes(), {}, ['hiddenExperiences']);
    await rest();
    stop();
    give(null);
    await rest();
    expect($$('.rn-finder')).toHaveLength(0);
  });

  it('finds by name, with cards that link to the experiences', async () => {
    await open();
    await type('tycoon');
    expect(results().hidden).toBe(false);
    expect(finding()).toBe(true);
    expect(note()).toBe('1 of 3 experiences');
    expect(names()).toEqual(['Cafe Tycoon']);
    expect($('.rn-found a').getAttribute('href')).toBe('/games/20/experience');
    expect(more().hidden).toBe(true);
    expect(kept()).toMatchObject({ text: 'tycoon' });
  });

  it('writes on a card what the charts know', async () => {
    await open();
    await pick('Sort by', 'name');
    const card = line('Obby Tower');
    expect($$('.rn-card-lines p span', card).map((part) => [part.title, textOf(part)])).toEqual([
      ['Rating', '90%'],
      ['Playing', '100'],
    ]);
    expect($$('.rn-card-lines small', card).map(textOf)).toEqual(['Obby · Mild', '#1 in Top Trending']);
    expect($$('.rn-card-lines small', card)[1]?.title).toBe('#1 in Top Trending\n#2 in Up-and-Coming');
    expect($$('.rn-card-lines small', line('Sword Fight')).map(textOf)).toEqual(['', '#1 in Up-and-Coming']);
    expect($$('.rn-card-lines p span', line('Sword Fight'))).toHaveLength(1);
  });

  it('leaves out the line about a chart without a name', async () => {
    await open(CHARTS, routes({}, [{ sortId: 'x', games: [game(1, 'One')] }]));
    await type('one');
    expect($$('.rn-card-lines small')).toHaveLength(1);
  });

  it('says when nothing matches', async () => {
    await open();
    await type('nothing like it');
    expect(names()).toEqual([]);
    expect(note()).toBe('0 of 3 experiences');
    expect(textOf($('.rn-results .rn-empty'))).toBe('Nothing matches your search.');
  });

  it('filters by genre, and lets it go again, with the focus staying on the chip', async () => {
    await open();
    const obby = chip('Obby');
    obby.focus();
    await press(obby);
    expect(names()).toEqual(['Obby Tower']);
    expect(chip('Obby')).toBe(obby);
    expect(document.activeElement).toBe(obby);
    expect(obby.getAttribute('aria-pressed')).toBe('true');
    await press(chip('Tycoon'));
    expect(names()).toEqual(['Obby Tower', 'Cafe Tycoon']);
    await press(obby);
    await press(chip('Tycoon'));
    expect(results().hidden).toBe(true);
    expect(finding()).toBe(false);
    expect(sessionStorage.getItem(KEPT)).toBeNull();
  });

  it('counts in each genre what fits the rest of the wish', async () => {
    await open();
    await type('cafe');
    expect(chips().map(([text]) => text)).toEqual(['Obby0', 'Tycoon1']);
  });

  it.each([
    ['Playing', 'few', ['Obby Tower', 'Sword Fight', 'Cafe Tycoon']],
    ['Rating', '80', ['Obby Tower']],
    ['Maturity', 'Maturity: Minimal', ['Cafe Tycoon']],
  ])('filters by %s, and marks what is set', async (name, value, expected) => {
    await open();
    await pick(name, value);
    expect(names()).toEqual(expected);
    const set = () => byName(name).closest('label')?.hasAttribute('data-on');
    expect(set()).toBe(true);
    await pick(name, name === 'Maturity' ? '' : 'any');
    expect(set()).toBe(false);
  });

  it('has no choice of maturity when there is only one', async () => {
    await open(CHARTS, routes({}, [SOME[1]]));
    expect($$('.rn-finder select')).toHaveLength(4);
  });

  it('shows everything again with Clear, and goes to the empty search box', async () => {
    await open();
    await type('cafe');
    await pick('Sort by', 'name');
    await press(byName('Clear'));
    expect(box().value).toBe('');
    expect(document.activeElement).toBe(box());
    expect(results().hidden).toBe(true);
    expect(byName('Clear').hidden).toBe(true);
    expect(byName<HTMLSelectElement>('Sort by').value).toBe('place');
    expect(finding()).toBe(false);
    expect(kept()).toBeNull();
  });

  it('keeps names that look like markup as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await open(CHARTS, routes({}, [{ sortId: 'x', sortDisplayName: name, games: [game(1, name, { genreL1: name })] }]));
    await type('img');
    expect(names()).toEqual([name]);
    expect($$('.rn-found img, .rn-chips img')).toHaveLength(0);
    expect($$('.rn-card-lines small').map(textOf)).toEqual([name, `#1 in ${name}`]);
  });
});

describe('what needs every experience to be asked about', () => {
  it.each([
    ['visits', ['Cafe Tycoon', 'Obby Tower', 'Sword Fight'], '9M visits'],
    ['favorites', ['Cafe Tycoon', 'Sword Fight', 'Obby Tower'], '30 favorites'],
    ['newest', ['Cafe Tycoon', 'Sword Fight', 'Obby Tower'], 'Made 9 days ago'],
    ['updated', ['Obby Tower', 'Cafe Tycoon', 'Sword Fight'], 'Updated 5 days ago'],
  ])('sorts by %s, and says it on the card', async (order, expected, said) => {
    await open();
    await pick('Sort by', order);
    expect(names()).toEqual(expected);
    expect(textOf($$('.rn-card-lines small', line('Cafe Tycoon'))[1])).toBe(said);
  });

  it.each([
    ['today', ['Obby Tower'], 'Updated 3 hours ago'],
    ['week', ['Obby Tower', 'Cafe Tycoon'], 'Updated 3 hours ago'],
    ['new', ['Cafe Tycoon'], 'Made 9 days ago'],
    ['year', ['Sword Fight', 'Cafe Tycoon'], 'Made 7 months ago'],
    ['old', ['Obby Tower'], 'Made 7 years ago'],
  ])('filters by age: %s', async (time, expected, said) => {
    await open();
    await pick('Time', time);
    expect(names()).toEqual(expected);
    expect(textOf($$('.rn-card-lines small')[1])).toBe(said);
  });

  it('says that it is looking, and asks only once', async () => {
    const late = later();
    const { roblox } = await open(CHARTS, routes({ [GAMES]: () => late.promise }));
    await pick('Sort by', 'visits');
    expect(note()).toBe('Looking up 3 experiences…');
    expect($$('.rn-results .rn-skeleton')).toHaveLength(1);
    expect(more().hidden).toBe(true);
    late.give({ data: [1, 2, 3].map((id) => experience(id, DETAILS[id])) });
    await rest();
    expect(names()).toHaveLength(3);
    await pick('Sort by', 'favorites');
    expect(roblox.to(GAMES)).toHaveLength(1);
  });

  it('keeps the cards in place while it looks up', async () => {
    await open(CHARTS, routes({ [GAMES]: () => later().promise }));
    await type('w');
    await pick('Sort by', 'visits');
    expect(names()).toEqual(['Obby Tower', 'Sword Fight']);
    expect($$('.rn-results .rn-skeleton')).toHaveLength(0);
  });

  it('puts last what Roblox does not answer for, and leaves it out when its age matters', async () => {
    const { errors } = await open(
      CHARTS,
      routes({
        [GAMES]: () => ({ data: [experience(2, DETAILS[2])] }),
      }),
    );
    await pick('Sort by', 'visits');
    expect(names()).toEqual(['Cafe Tycoon', 'Obby Tower', 'Sword Fight']);
    await pick('Time', 'new');
    expect(names()).toEqual(['Cafe Tycoon']);
    expect(errors).toEqual([]);
  });

  it('goes on when Roblox fails', async () => {
    const { errors } = await open(CHARTS, routes({ [GAMES]: status(500) }));
    await pick('Sort by', 'visits');
    expect(names()).toHaveLength(3);
    expect(errors).toEqual([]);
  });

  it('shows the newer wish when an older one is answered after it', async () => {
    const late = later();
    await open(CHARTS, routes({ [GAMES]: () => late.promise }));
    await pick('Sort by', 'visits');
    await pick('Sort by', 'name');
    late.give({ data: [1, 2, 3].map((id) => experience(id, DETAILS[id])) });
    await rest();
    expect(names()).toEqual(['Cafe Tycoon', 'Obby Tower', 'Sword Fight']);
  });

  it('shows nothing when turned off while Roblox is answering', async () => {
    const late = later();
    const { errors } = await open(CHARTS, routes({ [GAMES]: () => late.promise }));
    await pick('Sort by', 'visits');
    await saveElsewhere({ settings: { chartFinder: { on: false } } });
    late.give({ data: [experience(1, DETAILS[1])] });
    await rest();
    expect($$('.rn-finder, .rn-results')).toHaveLength(0);
    expect(finding()).toBe(false);
    expect(errors).toEqual([]);
  });
});

describe('a long list', () => {
  const many = [{ sortId: 'x', games: Array.from({ length: 130 }, (_, index) => game(index + 1, `Game ${index + 1}`)) }];

  it('grows by sixty, with the focus on the first new card', async () => {
    await open(CHARTS, routes({}, many));
    await type('game');
    expect(names()).toHaveLength(60);
    expect(more().hidden).toBe(false);
    await press(byName('Show more'));
    expect(names()).toHaveLength(120);
    expect(document.activeElement).toBe($$('.rn-found a')[60]);
    await press(byName('Show more'));
    expect(names()).toHaveLength(130);
    expect(more().hidden).toBe(true);
  });

  it('starts short again after a new wish', async () => {
    await open(CHARTS, routes({}, many));
    await type('game');
    await press(byName('Show more'));
    await pick('Sort by', 'players');
    expect(names()).toHaveLength(60);
  });

  it('has no card to go to while more is still being looked up', async () => {
    const { errors } = await open(CHARTS, routes({ [GAMES]: () => later().promise }, many));
    await type('game');
    await pick('Sort by', 'visits');
    box().focus();
    await press(byName('Show more'));
    expect(names()).toHaveLength(60);
    expect(document.activeElement).toBe(box());
    expect(errors).toEqual([]);
  });
});

describe('the wish that is kept', () => {
  it('is there again on the way back', async () => {
    sessionStorage.setItem(
      KEPT,
      JSON.stringify({
        text: 'o',
        genres: ['Obby'],
        maturity: 'Maturity: Mild',
        players: 'few',
        rating: '80',
        time: 'any',
        order: 'name',
      }),
    );
    await open();
    expect(box().value).toBe('o');
    expect(names()).toEqual(['Obby Tower']);
    expect(chips()[0]).toEqual(['Obby1', 'true']);
    expect(byName<HTMLSelectElement>('Maturity').value).toBe('Maturity: Mild');
    // The made-up browser shows the wrong one, so what is marked is read.
    expect(byName<HTMLSelectElement>('Sort by').value).toBe('name');
    for (const name of ['Playing', 'Rating', 'Maturity', 'Sort by']) {
      expect(byName(name).closest('label')?.hasAttribute('data-on')).toBe(true);
    }
    expect(byName('Time').closest('label')?.hasAttribute('data-on')).toBe(false);
  });

  it('can be let go even where its genre and maturity are not', async () => {
    sessionStorage.setItem(
      KEPT,
      JSON.stringify({
        text: '',
        genres: ['Horror'],
        maturity: 'Maturity: Restricted',
        players: 'any',
        rating: 'any',
        time: 'any',
        order: 'place',
      }),
    );
    await open(CHARTS, routes({}, [SOME[1]]));
    expect(chips()).toContainEqual(['Horror0', 'true']);
    expect(byName<HTMLSelectElement>('Maturity').value).toBe('Maturity: Restricted');
    await press(chip('Horror'));
    await pick('Maturity', '');
    expect(chips().map(([text]) => text)).not.toContain('Horror0');
    expect(results().hidden).toBe(true);
  });

  it.each(['not json', 'null', '7', '{"text":"x"}', '{"players":"lots"}'])('is forgotten when it is %s', async (odd) => {
    sessionStorage.setItem(KEPT, odd);
    const { errors } = await open();
    expect(results().hidden).toBe(true);
    expect(box().value).toBe('');
    expect(errors).toEqual([]);
  });

  it('is done without when the browser keeps nothing', async () => {
    const no = () => {
      throw new Error('No room');
    };
    vi.stubGlobal('sessionStorage', { getItem: no, setItem: no, removeItem: no });
    const { errors } = await open();
    await type('cafe');
    expect(names()).toEqual(['Cafe Tycoon']);
    await press(byName('Clear'));
    expect(results().hidden).toBe(true);
    expect(errors).toEqual([]);
  });
});

describe('what Roblox does not answer about at once', () => {
  /** Answers about these only, as long as it has not had enough of a break. */
  const onlyAbout = (...ids: number[]) => {
    let all = false;
    return {
      route: (call: { url: URL }) =>
        all ? answer(call) : { data: answer(call).data.filter((entry) => ids.includes((entry as { id: number }).id)) },
      recover: () => {
        all = true;
      },
    };
  };
  const breaks = (rounds: number) => vi.advanceTimersByTimeAsync(BREAK * rounds + 200);

  it('is asked for again after a break, and what is known is shown in the meantime', async () => {
    const some = onlyAbout(2);
    const { roblox, errors } = await open(CHARTS, routes({ [GAMES]: some.route }));
    await pick('Sort by', 'visits');
    expect(note()).toBe('Looking up 2 experiences…');
    expect(names()).toEqual(['Cafe Tycoon', 'Obby Tower', 'Sword Fight']);
    expect($$('.rn-results .rn-skeleton')).toHaveLength(0);
    some.recover();
    await vi.advanceTimersByTimeAsync(BREAK - 1000);
    expect(roblox.to(GAMES)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1200);
    expect(roblox.to(GAMES).map((call) => call.url.searchParams.get('universeIds'))).toHaveLength(2);
    expect(note()).toBe('3 of 3 experiences');
    expect(textOf($$('.rn-card-lines small', line('Obby Tower'))[1])).toBe('5K visits');
    expect(errors).toEqual([]);
  });

  it('is asked for nine times in all, and the rest is counted at the end', async () => {
    const { roblox, errors } = await open(CHARTS, routes({ [GAMES]: status(403) }));
    await pick('Sort by', 'visits');
    await breaks(7);
    expect(roblox.to(GAMES)).toHaveLength(8);
    expect(note()).toBe('Looking up 3 experiences…');
    await breaks(1);
    expect(roblox.to(GAMES)).toHaveLength(9);
    expect(note()).toBe('3 of 3 experiences · Roblox did not answer about 3.');
    await breaks(3);
    expect(roblox.to(GAMES)).toHaveLength(9);
    expect(errors).toEqual([]);
  });

  it('does not say that nothing fits while there may still be something', async () => {
    await open(CHARTS, routes({ [GAMES]: status(403) }));
    await pick('Time', 'new');
    await breaks(1);
    expect($$('.rn-results .rn-skeleton')).toHaveLength(1);
    expect($$('.rn-results .rn-empty')).toHaveLength(0);
    await breaks(8);
    expect(textOf($('.rn-results .rn-empty'))).toBe('Nothing matches your search.');
    expect($$('.rn-results .rn-skeleton')).toHaveLength(0);
  });

  it.each([
    [
      'something else is looked for',
      async () => {
        await pick('Sort by', 'place');
      },
    ],
    [
      'turned off',
      async () => {
        await saveElsewhere({ settings: { chartFinder: { on: false } } });
      },
    ],
  ])('is not asked for any more once %s', async (_, leave) => {
    const { roblox, errors } = await open(CHARTS, routes({ [GAMES]: status(403) }));
    await pick('Sort by', 'visits');
    await leave();
    await breaks(10);
    expect(roblox.to(GAMES)).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('counts in the genres only what is of the age that is looked for', async () => {
    await open();
    await pick('Time', 'new');
    expect(chips()).toEqual([
      ['Obby0', 'false'],
      ['Tycoon1', 'false'],
    ]);
    await pick('Time', 'any');
    expect(chips()).toEqual([
      ['Obby1', 'false'],
      ['Tycoon1', 'false'],
    ]);
  });

  it('writes a rating on a card as Roblox does, cut and not rounded', async () => {
    const liked = game(1, 'Liked', { totalUpVotes: 929, totalDownVotes: 71 });
    await open(CHARTS, routes({}, [{ sortId: 'x', sortDisplayName: 'X', games: [liked] }]));
    await type('liked');
    expect(textOf($('.rn-found .rn-card-lines p span'))).toBe('92%');
  });
});

describe('charts that take their time or fail', () => {
  it('shows that it loads, without cutting off what is being typed', async () => {
    const late = later();
    await open(CHARTS, routes({ [SORTS]: () => late.promise }));
    box().focus();
    const before = box();
    await type('cafe');
    expect($$('.rn-results .rn-skeleton')).toHaveLength(1);
    expect(more().hidden).toBe(true);
    late.give({ sorts: SOME });
    await rest();
    expect(box()).toBe(before);
    expect(document.activeElement).toBe(before);
    expect(names()).toEqual(['Cafe Tycoon']);
  });

  it('says what went wrong, keeps saying it, and tries again', async () => {
    let broken = true;
    const { errors } = await open(CHARTS, routes({ [SORTS]: () => (broken ? status(500) : { sorts: SOME }) }));
    await type('cafe');
    expect(textOf($('.rn-results [role="alert"] p'))).toBe('Something went wrong. Try again in a moment.');
    await type('obby');
    expect($$('.rn-results [role="alert"]')).toHaveLength(1);
    expect($$('.rn-results .rn-skeleton')).toHaveLength(0);
    expect(note()).toBe('');
    broken = false;
    await press(byName('Try again'));
    expect(names()).toEqual(['Obby Tower']);
    expect($$('.rn-results [role="alert"]')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('loads again when the address asks for other charts', async () => {
    const { roblox } = await open();
    await type('o');
    await go('/charts?genre=all#top');
    expect(roblox.to(SORTS)).toHaveLength(1);
    await go('/charts?device=phone');
    expect(roblox.to(SORTS)).toHaveLength(2);
    expect(names()).toEqual(['Obby Tower', 'Sword Fight', 'Cafe Tycoon']);
  });

  it.each([
    ['answers', { sorts: [] }],
    ['fails', status(500)],
  ])('does not let older charts that come late replace newer ones, when it %s', async (_, old) => {
    const late = later();
    await open(
      CHARTS,
      routes({
        [SORTS]: (call: { url: URL }) => (call.url.searchParams.get('device') === 'phone' ? { sorts: SOME } : late.promise),
      }),
    );
    await type('cafe');
    await go('/charts?device=phone');
    late.give(old);
    await rest();
    expect(names()).toEqual(['Cafe Tycoon']);
    expect(note()).toBe('1 of 3 experiences');
  });

  it('is quiet when turned off while the charts are on their way', async () => {
    const { errors, stop } = await open(CHARTS, routes({ [SORTS]: () => later().promise }));
    await type('cafe');
    stop();
    await rest();
    expect($$('.rn-finder, .rn-results')).toHaveLength(0);
    expect(finding()).toBe(false);
    expect(errors).toEqual([]);
  });
});

describe('one long list, such as Continue', () => {
  const CONTINUE = 'https://www.roblox.com/charts/v2/Continue';
  const VOTES = 'games /v1/games/votes';

  const votes = (call: { url: URL }) => ({
    data: (call.url.searchParams.get('universeIds') ?? '').split(',').map((id) => ({ id: Number(id), upVotes: 9, downVotes: 1 })),
  });
  const listRoutes = (extra: Record<string, unknown> = {}) => ({ [GAMES]: answer, [VOTES]: votes, ...extra });

  /** A card as Roblox draws it there. It arrives on its own, so that the watcher sees it in happy-dom too. */
  function addCard(id: number | string, name: string, href = `/games/${Number(id) * 10}/x`, classes = ''): void {
    const holder = document.createElement('li');
    holder.className = 'game-card';
    $('.game-sort-detail-grid-container ul').append(holder);
    holder.insertAdjacentHTML(
      'beforeend',
      `<a class="game-card-link ${classes}" id="${id}" href="https://www.roblox.com${href}"></a>`,
    );
    $('a', holder).insertAdjacentHTML('beforeend', '<div class="game-card-name"></div>');
    $('.game-card-name', holder).textContent = name;
  }

  async function openList(
    cards: [number, string][] = [
      [1, 'Obby Tower'],
      [2, 'Cafe Tycoon'],
    ],
    over = listRoutes(),
  ) {
    page(
      '<div class="game-sort-detail-container"><h1>Continue</h1><div class="game-sort-detail-grid-container"><ul></ul></div></div>',
    );
    for (const [id, name] of cards) addCard(id, name);
    const running = await run('chartFinder', CONTINUE, over);
    await rest();
    return running;
  }

  const settle = () => vi.advanceTimersByTimeAsync(SETTLED + 100);

  describe('what a search of Roblox has found', () => {
    const SEARCH = 'https://www.roblox.com/discover/?Keyword=tower';
    const result = (id: number, name: string, more = '') =>
      `<li class="list-item ${more}" id="${id}"><a class="game-card-link" href="https://www.roblox.com/games/${id * 10}/x?universeId=${id}"><div class="game-card-name">${name}</div></a></li>`;
    const results = `<div class="game-search-feed-container"><div class="search-game-grid">${result(1, 'Obby Tower')}${result(2, 'Cafe Tower')}${result(3, 'Paid Tower', 'sponsored')}</div></div>`;

    it('can be filtered like a list, and leaves out paid ones', async () => {
      page(results);
      const { errors } = await run('chartFinder', SEARCH, listRoutes());
      await rest();
      expect($('.game-search-feed-container').previousElementSibling?.previousElementSibling?.matches('.rn-finder')).toBe(true);
      expect(box().placeholder).toBe('Find in this list');
      await type('cafe');
      expect(names()).toEqual(['Cafe Tower']);
      expect(note()).toBe('1 of 2 experiences');
      expect(errors).toEqual([]);
    });
  });

  it('is under its heading, and leaves the list of Roblox alone until something is asked', async () => {
    const { roblox, errors } = await openList();
    expect($('.game-sort-detail-container > h1').nextElementSibling?.matches('.rn-finder')).toBe(true);
    expect(box().placeholder).toBe('Find in this list');
    expect(results().hidden).toBe(true);
    expect(finding()).toBe(false);
    expect($('option[value="place"]', byName('Sort by')).textContent).toBe('As Roblox has it');
    expect(roblox.to(SORTS)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('is on the page of one chart too, below what Roblox says about it', async () => {
    page(
      '<div class="header-section"><h1>Trending</h1><p>About</p></div><div class="game-sort-detail-container"><div class="game-grid"></div></div>',
    );
    await run('chartFinder', 'https://www.roblox.com/charts/top-trending?device=computer', listRoutes());
    await rest();
    expect($('.header-section').nextElementSibling?.matches('.rn-finder')).toBe(true);
    expect(box().placeholder).toBe('Find in this list');
  });

  it('finds what is on the page, with what Roblox says about each', async () => {
    await openList();
    await type('obby');
    expect(finding()).toBe(true);
    expect(names()).toEqual(['Obby Tower']);
    expect(note()).toBe('1 of 2 experiences');
    expect($('.rn-found a').getAttribute('href')).toBe('/games/10/experience');
    expect($$('.rn-card-lines p span').map(textOf)).toEqual(['90%', '1.2K']);
    expect($$('.rn-card-lines small').map(textOf)).toEqual(['Adventure', 'Updated 3 hours ago']);
    await type('');
    await pick('Sort by', 'name');
    expect(names()).toEqual(['Cafe Tycoon', 'Obby Tower']);
    await pick('Sort by', 'place');
    expect(results().hidden).toBe(true);
  });

  it('lists a card without a name too', async () => {
    await openList([]);
    addCard(1, 'Obby Tower');
    $('.game-card-name').remove();
    await settle();
    await pick('Sort by', 'name');
    expect(names()).toEqual(['']);
  });

  it('counts each experience once, and leaves out paid and unclear cards', async () => {
    await openList();
    addCard(1, 'Obby Tower');
    addCard(3, 'Paid for', '/games/30/x', 'sponsored-card');
    addCard('odd', 'No number', '/games/40/x');
    addCard(5, 'No place', '/somewhere');
    await settle();
    await type('o');
    expect(note()).toBe('2 of 2 experiences');
  });

  it('takes in the cards that Roblox adds, while the focus stays in the box', async () => {
    const { roblox } = await openList();
    box().focus();
    await type('c');
    expect(names()).toEqual(['Cafe Tycoon']);
    addCard(3, 'Castle');
    await settle();
    expect(names()).toEqual(['Cafe Tycoon', 'Castle']);
    expect(note()).toBe('2 of 3 experiences');
    expect(document.activeElement).toBe(box());
    const asked = roblox.calls.length;
    // The same card drawn again is nothing new.
    addCard(3, 'Castle');
    await settle();
    expect(roblox.calls).toHaveLength(asked);
  });

  it('keeps the later cards when an earlier answer comes late', async () => {
    const late = later();
    let held = true;
    const { errors } = await openList(
      [[1, 'Obby Tower']],
      listRoutes({ [VOTES]: (call: { url: URL }) => (held ? late.promise : votes(call)) }),
    );
    held = false;
    $('.game-sort-detail-grid-container li').remove();
    addCard(2, 'Cafe Tycoon');
    await settle();
    await type('o');
    expect(names()).toEqual(['Cafe Tycoon']);
    expect(note()).toBe('1 of 1 experiences');
    late.give({ data: [] });
    await rest();
    expect(note()).toBe('1 of 1 experiences');
    expect(names()).toEqual(['Cafe Tycoon']);
    expect(errors).toEqual([]);
  });

  it('waits for the first card', async () => {
    const { roblox } = await openList([]);
    await type('obby');
    expect(names()).toEqual([]);
    expect(roblox.calls).toHaveLength(0);
    addCard(1, 'Obby Tower');
    await settle();
    expect(names()).toEqual(['Obby Tower']);
  });

  it('says that it is loading, not that something went wrong, before the first card is there', async () => {
    await openList([]);
    await press(byName('Surprise me'));
    expect(toastText()).toBe('Loading');
  });

  it('shows that it loads while Roblox is answering', async () => {
    const late = later();
    await openList([[1, 'Obby Tower']], listRoutes({ [VOTES]: () => late.promise }));
    await type('obby');
    expect($$('.rn-results .rn-skeleton')).toHaveLength(1);
    late.give({ data: [] });
    await rest();
    expect(names()).toEqual(['Obby Tower']);
  });

  it('lists by name alone what Roblox says nothing about', async () => {
    const { errors } = await openList([[1, 'Obby Tower']], listRoutes({ [GAMES]: status(500), [VOTES]: status(500) }));
    await type('obby');
    expect(names()).toEqual(['Obby Tower']);
    expect($$('.rn-card-lines small').map(textOf)).toEqual(['']);
    expect($$('.rn-card-lines p span').map(textOf)).toEqual(['0']);
    expect(errors).toEqual([]);
  });

  it('keeps what was looked for apart from all charts', async () => {
    sessionStorage.setItem(KEPT, JSON.stringify({ text: 'x' }));
    await openList();
    expect(box().value).toBe('');
    await type('cafe');
    expect(JSON.parse(sessionStorage.getItem(`${KEPT}:Continue`) ?? 'null')).toMatchObject({ text: 'cafe' });
    expect(kept()).toEqual({ text: 'x' });
    await press(byName('Clear'));
    expect(sessionStorage.getItem(`${KEPT}:Continue`)).toBeNull();
  });

  it('keeps names that look like markup as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await openList([[1, name]]);
    await type('img');
    expect(names()).toEqual([name]);
    expect($$('.rn-found .game-card-name img')).toHaveLength(0);
  });

  it('is gone when turned off, also while cards are settling and Roblox is answering', async () => {
    const late = later();
    const { roblox, errors } = await openList([[1, 'Obby Tower']], listRoutes({ [VOTES]: () => late.promise }));
    await type('obby');
    addCard(2, 'Cafe Tycoon');
    await vi.advanceTimersByTimeAsync(10);
    await saveElsewhere({ settings: { chartFinder: { on: false } } });
    late.give({ data: [] });
    await settle();
    expect(roblox.to(GAMES)).toHaveLength(1);
    expect($$('.rn-finder, .rn-results')).toHaveLength(0);
    expect(finding()).toBe(false);
    expect(errors).toEqual([]);
  });
});

describe('Surprise me', () => {
  const gone = () => vi.spyOn(location, 'assign').mockImplementation(() => undefined);

  /** Presses it with each of these as the throw of the dice, and says where it went. */
  async function thrown(...throws: number[]) {
    const assign = gone();
    const dice = vi.spyOn(Math, 'random');
    for (const value of throws) {
      dice.mockReturnValueOnce(value);
      await press(byName('Surprise me'));
    }
    return assign.mock.calls.map(([where]) => where);
  }

  it('opens any one experience of the charts when nothing is asked for, never a paid one', async () => {
    await open();
    const opened = await thrown(0, 0.34, 0.999);
    expect(opened.sort()).toEqual(['/games/10/experience', '/games/20/experience', '/games/30/experience']);
  });

  it('opens one of those that fit the wish, also after it is let go again', async () => {
    await open();
    await type('obby');
    const assign = gone();
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    await press(byName('Surprise me'));
    expect(assign).toHaveBeenLastCalledWith('/games/10/experience');
    await press(byName('Clear'));
    await press(byName('Surprise me'));
    expect(assign).toHaveBeenLastCalledWith('/games/20/experience');
  });

  it('can open one that is not among the first sixty cards', async () => {
    const many = [{ sortId: 'x', games: Array.from({ length: 70 }, (_, index) => game(index + 1, `Game ${index + 1}`)) }];
    await open(CHARTS, routes({}, many));
    await type('game');
    expect(await thrown(0.999)).toEqual(['/games/700/experience']);
  });

  it('never opens one that is hidden', async () => {
    await chrome.storage.local.set({ hidden: [{ universeId: 1, placeId: 10, name: 'Obby Tower' }] });
    page('<div class="filters-container"></div><div class="games-list-container">Roblox</div>');
    await run('chartFinder', CHARTS, routes(), {}, ['hiddenExperiences']);
    await rest();
    expect((await thrown(0, 0.999)).sort()).toEqual(['/games/20/experience', '/games/30/experience']);
  });

  it('says so when nothing fits', async () => {
    await open();
    await type('nothing like it');
    expect(await thrown(0.5)).toEqual([]);
    expect(toastText()).toBe('Nothing matches your search.');
  });

  it('says that it is loading while it looks up what was asked for, and then opens one that fits', async () => {
    const late = later();
    await open(CHARTS, routes({ [GAMES]: () => late.promise }));
    await pick('Sort by', 'visits');
    expect(await thrown(0)).toEqual([]);
    expect(toastText()).toBe('Loading');
    late.give({ data: [1, 2, 3].map((id) => experience(id, DETAILS[id])) });
    await rest();
    expect(await thrown(0)).toEqual(['/games/20/experience']);
  });

  it('opens nothing of an older wish while a newer one is looked up', async () => {
    await open(CHARTS, routes({ [GAMES]: () => later().promise }));
    await type('obby');
    await pick('Time', 'new');
    expect(await thrown(0)).toEqual([]);
    expect(toastText()).toBe('Loading');
  });

  it('opens nothing of the charts of another device while the new ones are on their way', async () => {
    await open(
      CHARTS,
      routes({
        [SORTS]: (call: { url: URL }) => (call.url.searchParams.get('device') === 'phone' ? later().promise : { sorts: SOME }),
      }),
    );
    await type('obby');
    await go('/charts?device=phone');
    expect(await thrown(0)).toEqual([]);
    expect(toastText()).toBe('Loading');
  });

  it('says what went wrong when the charts did not come', async () => {
    await open(CHARTS, routes({ [SORTS]: status(500) }));
    expect(await thrown(0.5)).toEqual([]);
    expect(toastText()).toBe('Something went wrong. Try again in a moment.');
  });

  it('says that it is loading while the charts are on their way', async () => {
    await open(CHARTS, routes({ [SORTS]: () => later().promise }));
    expect(await thrown(0.5)).toEqual([]);
    expect(toastText()).toBe('Loading');
  });
});

describe('how far somebody was in a search', () => {
  const many = [{ sortId: 'x', sortDisplayName: 'X', games: Array.from({ length: 130 }, (_, id) => game(id + 1, `Game ${id}`)) }];
  const places: number[] = [];
  const arrive = (type: string) => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type } as unknown as PerformanceEntry]);
  };
  const scrolled = (y: number) => {
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(y);
  };
  const leavePage = () => dispatchEvent(new Event('pagehide'));
  const searching = () =>
    sessionStorage.setItem(
      KEPT,
      JSON.stringify({ text: 'game', genres: [], maturity: '', players: 'any', rating: 'any', time: 'any', order: 'place' }),
    );
  const load = () => open(CHARTS, routes({}, many));

  beforeEach(() => {
    places.length = 0;
    vi.spyOn(window, 'scrollTo').mockImplementation(((_: number, top: number) => {
      places.push(top);
    }) as typeof scrollTo);
  });

  it('is kept: how many results were open, and the place on the way back', async () => {
    const first = await load();
    await type('game');
    await press(byName('Show more'));
    scrolled(2700.4);
    leavePage();
    first.stop();
    document.body.innerHTML = '';
    arrive('back_forward');
    await load();
    expect(names()).toHaveLength(120);
    expect(places).toEqual([2700]);
    // Only once, not with everything that is chosen afterwards.
    await pick('Sort by', 'name');
    expect(places).toEqual([2700]);
  });

  it('is gone back to once, not again when the feature is switched off and on in the same page', async () => {
    searching();
    sessionStorage.setItem(`${KEPT}:far`, '[120,900]');
    arrive('back_forward');
    const first = await load();
    expect(places).toEqual([900]);
    first.stop();
    document.body.innerHTML = '';
    await load();
    expect(names()).toHaveLength(120);
    expect(places).toEqual([900]);
  });

  it('does not take somebody to the place who came another way, or has gone on already', async () => {
    searching();
    sessionStorage.setItem(`${KEPT}:far`, '[120,900]');
    arrive('navigate');
    const first = await load();
    expect(names()).toHaveLength(120);
    first.stop();
    document.body.innerHTML = '';
    arrive('back_forward');
    page('<div class="filters-container"></div><div class="games-list-container">Roblox</div>');
    const charts = later();
    await run('chartFinder', CHARTS, routes({ [SORTS]: () => charts.promise }, many));
    await rest();
    // Somebody scrolls while Roblox is still answering.
    dispatchEvent(new Event('wheel'));
    charts.give({ sorts: many });
    await rest();
    expect(names()).toHaveLength(120);
    expect(places).toEqual([]);
  });

  it('is let go by somebody who scrolled before it was there, also after switching off and on', async () => {
    searching();
    sessionStorage.setItem(`${KEPT}:far`, '[120,900]');
    arrive('back_forward');
    page('<div class="filters-container"></div><div class="games-list-container">Roblox</div>');
    const first = await run('chartFinder', CHARTS, routes({ [SORTS]: () => later().promise }, many));
    await rest();
    dispatchEvent(new Event('wheel'));
    first.stop();
    document.body.innerHTML = '';
    await load();
    expect(places).toEqual([]);
  });

  it('starts over with what is looked for next', async () => {
    await load();
    await type('game');
    await press(byName('Show more'));
    expect(sessionStorage.getItem(`${KEPT}:far`)).toBe('[120,0]');
    await type('game 1');
    expect(sessionStorage.getItem(`${KEPT}:far`)).toBeNull();
    // Without a search, the page is Roblox's own, and it keeps its own place.
    await press(byName('Clear'));
    leavePage();
    expect(sessionStorage.getItem(`${KEPT}:far`)).toBeNull();
  });

  it.each(['not json', '7', '["many",1]', '[5,"down"]', '[1,0]'])('begins at the top with %s', async (odd) => {
    searching();
    sessionStorage.setItem(`${KEPT}:far`, odd);
    arrive('back_forward');
    const { errors } = await load();
    expect(names()).toHaveLength(60);
    expect(places).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('follows the switch of "Hidden experiences" while the page is open', async () => {
    await saveElsewhere({ hidden: [{ universeId: 1, placeId: 10, name: 'Obby Tower' }] });
    page('<div class="filters-container"></div><div class="games-list-container">Roblox</div>');
    const { vault } = await run('chartFinder', CHARTS, routes(), {}, ['hiddenExperiences']);
    await rest();
    await pick('Sort by', 'name');
    expect(names()).toEqual(['Cafe Tycoon', 'Sword Fight']);
    await vault.settings.update((saved) => ({ ...saved, hiddenExperiences: { on: false } }));
    await rest();
    expect(names()).toEqual(['Cafe Tycoon', 'Obby Tower', 'Sword Fight']);
  });
});
