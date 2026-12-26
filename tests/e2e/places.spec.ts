import type { Page } from '@playwright/test';
import { expect, shell, test } from './support.ts';

const ISO = '2025-01-02T03:04:05Z';
/** The page of an experience, of which Roblox adds a part here and there after RoNoscez has started. */
const LATE = shell(
  `<div id="game-detail-meta-data" data-universe-id="1" data-place-id="10" data-root-place-id="10" data-place-name="Kite Island"></div>
   <div class="game-calls-to-action"></div>
   <div id="game-details-about-tab-container"><div class="game-about-tab-container" id="about">
     <div class="game-description-container">About</div>
     <div class="container-list"><div class="game-badges-list">Badges of Roblox</div></div></div></div>
   <div id="game-instances" class="tab-pane"></div>
   <script>
     setTimeout(() => {
       document.querySelector('.game-calls-to-action').insertAdjacentHTML('beforeend',
         '<div id="title"><h1>Kite Island</h1></div><div id="game-details-play-button-container"><button>Play</button></div>');
       document.querySelector('.game-badges-list').insertAdjacentHTML('beforebegin', '<div id="late">Something new</div>');
     }, 700);
   </script>`,
  { user: 7 },
);
const badge = (id: number) => ({
  id,
  displayName: `Badge ${id}`,
  enabled: true,
  created: ISO,
  statistics: { pastDayAwardedCount: 1, awardedCount: 9, winRatePercentage: 0.1 },
});
const place = (id: number) => ({ id, universeId: 1, name: `Place ${id}`, created: ISO, updated: ISO, isRootPlace: id === 10 });
const SERVICES = {
  'games /v1/games/votes': { data: [{ id: 1, upVotes: 90, downVotes: 10 }] },
  'games /v2/games/10/servers/Public': { data: [{ id: 'one', playing: 5, maxPlayers: 10, ping: 20, fps: 60 }] },
  'games /v1/games': {
    data: [
      { id: 1, rootPlaceId: 10, name: 'Kite Island', creator: { id: 1, name: 'C', type: 'User' }, visits: 5, maxPlayers: 10 },
    ].map((game) => ({ ...game, created: ISO, updated: ISO })),
  },
  'badges /v1/universes/1/badges': { data: [badge(1), badge(2)] },
  'badges /v1/users/7/badges/awarded-dates': { data: [{ badgeId: 1, awardedDate: ISO }] },
  'apis /parental-controls-api': { universeWeeklyScreentimes: [{ universeId: 1, weeklyMinutes: 200 }] },
  'develop /v2/universes/1/places': { data: [place(10), place(11)] },
};
/** The same answers, each after a time of its own. */
const slowly = (times: number[]) =>
  Object.fromEntries(
    Object.entries(SERVICES).map(([name, answer], index) => [
      name,
      () => new Promise((resolve) => setTimeout(() => resolve(answer), times[index % times.length])),
    ]),
  );

/** What stands on the page, from top to bottom: some parts of Roblox and all of RoNoscez. */
const standing = (page: Page) =>
  page.evaluate(() => {
    const parts = '#title, .game-description-container, #late, .rn-panel, .game-calls-to-action > .rn-shelf';
    return [...document.querySelectorAll<HTMLElement>(parts)]
      .filter((part) => part.offsetHeight > 0)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      .map((part) => part.id || part.className);
  });
const EXPECTED = [
  'title',
  'rn rn-pills rn-shelf',
  'game-description-container',
  expect.stringContaining('rn-experience-facts'),
  'late',
  expect.stringContaining('rn-badges'),
  expect.stringContaining('rn-places'),
  expect.stringContaining('rn-servers'),
];

for (const [name, times] of [
  ['at once', [0]],
  ['the first ones last', [1500, 1200, 900, 600, 300, 0]],
  ['the last ones last', [0, 300, 600, 900, 1200, 1500]],
  ['all mixed up', [900, 0, 1400, 200]],
] as const)
  test(`everything stands in its place when the answers come ${name}`, async ({ visit, complaints }) => {
    const page = await visit('/games/10/Kite-Island', LATE, slowly([...times]));
    await expect.poll(() => standing(page)).toEqual(EXPECTED);
    expect(complaints).toEqual([]);
  });

test('what is switched off and on again on an open page comes back to its place', async ({ visit, store, complaints }) => {
  const page = await visit('/games/10/Kite-Island', LATE, SERVICES);
  await expect.poll(() => standing(page)).toEqual(EXPECTED);
  for (const id of ['notes', 'experienceFacts', 'experienceBadges', 'experiencePlaces', 'serverBrowser']) {
    await store({ settings: { [id]: { on: false } } });
    await expect.poll(async () => (await standing(page)).length).toBe(EXPECTED.length - 1);
    await store({ settings: {} });
    await expect.poll(() => standing(page)).toEqual(EXPECTED);
  }
  expect(complaints).toEqual([]);
});
