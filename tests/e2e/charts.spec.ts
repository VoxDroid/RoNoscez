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

const card = (universeId: number, name: string) =>
  `<li class="list-item game-card game-tile"><a class="game-card-link" id="${universeId}" href="https://www.roblox.com/games/${universeId * 10}/x"><div class="game-card-name game-name-title">${name}</div></a></li>`;

const listed = (url: URL) => (url.searchParams.get('universeIds') ?? '').split(',').map(Number);

test('a long list such as Continue is searched too, also while Roblox is still adding to it', async ({ visit, complaints }) => {
  const list = shell(
    `<div class="game-sort-detail-container"><h1>Continue</h1>
    <div class="game-sort-detail-grid-container"><ul>${card(1, 'Obby Tower')}${card(2, 'Cafe Tycoon')}</ul></div></div>`,
  );
  const page = await visit('/charts/v2/Continue', list, {
    'games /v1/games/votes': ({ url }: { url: URL }) => ({
      data: listed(url).map((id) => ({ id, upVotes: 9, downVotes: 1 })),
    }),
    'games /v1/games': ({ url }: { url: URL }) => ({
      data: listed(url).map((id) => ({
        id,
        rootPlaceId: id * 10,
        name: `Experience ${id}`,
        creator: { id: 1, name: 'Builder', type: 'User' },
        playing: 100,
        visits: 5,
        maxPlayers: 10,
        created: '2025-01-02T03:04:05Z',
        updated: '2025-01-02T03:04:05Z',
      })),
    }),
  });
  const finder = page.locator('.rn-finder');
  const theirs = page.locator('.game-sort-detail-grid-container');
  const names = page.locator('.rn-found .game-card-name');
  const search = finder.getByRole('searchbox');
  await expect(search).toHaveAttribute('placeholder', 'Find in this list');
  await expect(theirs).toBeVisible();

  await search.pressSequentially('ca');
  await expect(names).toHaveText(['Cafe Tycoon']);
  await expect(theirs).toBeHidden();
  await page.evaluate(
    (html) => document.querySelector('.game-sort-detail-grid-container ul')?.insertAdjacentHTML('beforeend', html),
    card(3, 'Castle'),
  );
  await expect(names).toHaveText(['Cafe Tycoon', 'Castle']);
  await expect(search).toBeFocused();
  await expect(page.locator('.rn-results').getByRole('status')).toHaveText('2 of 3 experiences');

  await finder.getByRole('button', { name: 'Clear' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(theirs).toBeVisible();
  await expect(page.locator('.rn-results')).toBeHidden();
  expect(complaints).toEqual([]);
});

test('the page of one chart has the search too, in the place of its list', async ({ visit, complaints }) => {
  const list = shell(
    `<div class="header-section"><h1>Trending</h1><p>About</p></div>
    <div class="game-sort-detail-container"><div class="game-grid"><ul>${card(1, 'Obby Tower')}${card(2, 'Cafe Tycoon')}</ul></div></div>`,
  );
  const page = await visit('/charts/top-trending?device=computer', list);
  const theirs = page.locator('.game-grid');
  await expect(theirs).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find in this list' }).fill('cafe');
  await expect(page.locator('.rn-found .game-card-name')).toHaveText(['Cafe Tycoon']);
  await expect(theirs).toBeHidden();
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(theirs).toBeVisible();
  expect(complaints).toEqual([]);
});

test('a row of Home that Roblox split in two is one row with one title', async ({ visit, complaints }) => {
  const row = (id: string, title: string) =>
    `<div id="${id}"><div class="home-sort-header-container"><h2>${title}</h2></div><p>Cards of ${id}</p></div>`;
  const home = shell(
    `<div id="HomeContainer">${row('first', 'Recommended For You')}${row('continue', 'Continue')}${row('rest', 'Recommended For You')}</div>`,
  );
  const page = await visit('/home', home);
  const titles = page.getByRole('heading', { name: 'Recommended For You' });
  const top = async (id: string) => (await page.locator(`#${id}`).boundingBox())?.y as number;
  await expect(titles).toHaveCount(1);
  await expect(page.locator('#first').getByRole('heading')).toBeVisible();
  expect(await top('continue')).toBeLessThan(await top('first'));
  expect(await top('first')).toBeLessThan(await top('rest'));

  await page.getByRole('button', { name: 'Arrange rows' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.rn-row strong')).toHaveText(['Continue', 'Recommended For You']);
  await dialog.getByRole('switch', { name: 'Show Recommended For You' }).click();
  await expect(page.locator('#first')).toBeHidden();
  await expect(page.locator('#rest')).toBeHidden();
  await expect(page.locator('#continue')).toBeVisible();
  expect(complaints).toEqual([]);
});
