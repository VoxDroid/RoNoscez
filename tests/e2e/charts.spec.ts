import { expect, shell, test } from './support.ts';

const game = (universeId: number, name: string, genreL1: string, playerCount: number) => ({
  universeId,
  rootPlaceId: universeId * 10,
  name,
  genreL1,
  playerCount,
  totalUpVotes: 9,
  totalDownVotes: 1,
});

const sorts = [
  {
    sortId: 'top-trending',
    sortDisplayName: 'Top Trending',
    games: [game(1, 'Obby Tower', 'Obby', 50), game(2, 'Cafe Tycoon', 'Tycoon', 900)],
  },
  { sortId: 'up-and-coming', sortDisplayName: 'Up-and-Coming', games: [game(3, 'Sword Obby', 'Obby', 70)] },
];

const html = shell(
  `<div class="filters-container">Filters</div>
  <div class="games-list-container">Roblox row one</div>
  <div class="games-list-container">Roblox row two</div>`,
);

test('all charts are searched in the filters that Roblox has, and Clear brings its rows back', async ({ visit, complaints }) => {
  const page = await visit('/charts', html, { 'apis /explore-api/v1/get-sorts': { sorts } });
  const finder = page.locator('.rn-finder');
  const rows = page.locator('.games-list-container');
  const names = page.locator('.rn-found .game-card-name');
  const search = finder.getByRole('searchbox');
  const obby = finder.getByRole('button', { name: /^Obby/ });
  await expect(obby).toHaveText('Obby2');
  await expect(rows.first()).toBeVisible();
  await expect(page.locator('.rn-results')).toBeHidden();

  await obby.click();
  await expect(names).toHaveText(['Sword Obby', 'Obby Tower']);
  await expect(obby).toBeFocused();
  await expect(obby).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.first()).toBeHidden();
  await expect(rows.last()).toBeHidden();

  await search.pressSequentially('sword');
  await expect(names).toHaveText(['Sword Obby']);
  await expect(search).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'experiences' })).toHaveText('1 of 3 experiences');
  await expect(page.locator('.rn-found a')).toHaveAttribute('href', /^\/games\/30\//);

  await finder.getByRole('button', { name: 'Clear' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(rows.first()).toBeVisible();
  await expect(rows.last()).toBeVisible();
  await expect(page.locator('.rn-results')).toBeHidden();
  await expect(obby).toHaveAttribute('aria-pressed', 'false');
  expect(complaints).toEqual([]);
});

test('what was looked for is still there on the way back', async ({ visit, complaints }) => {
  const page = await visit('/charts', html, { 'apis /explore-api/v1/get-sorts': { sorts } });
  const sort = page.getByLabel('Sort by');
  // Typed, as a person would: an option that a script chooses does not count.
  await sort.focus();
  await page.keyboard.type('by n');
  await expect(page.locator('.rn-found .game-card-name')).toHaveText(['Cafe Tycoon', 'Obby Tower', 'Sword Obby']);
  await page.reload();
  await expect(sort).toHaveValue('name');
  await expect(page.locator('.rn-found .game-card-name')).toHaveText(['Cafe Tycoon', 'Obby Tower', 'Sword Obby']);
  expect(complaints).toEqual([]);
});
