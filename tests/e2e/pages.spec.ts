import { expect, newShell, shell, test } from './support.ts';

/**
 * Three made-up pages in one. The header and the menu of the second one come
 * late, as on Roblox, and every page writes down what its transition did.
 */
const PAGES = `<!doctype html><html lang="en"><head><title>Roblox</title>
  <meta name="user-data" data-userid="7" data-name="tester">
  <style>
    body { margin: 0; font: 16px sans-serif; background: #111216; color: #f7f7f8 }
    #header { height: 40px }
    .left-nav { position: fixed; top: 60px; left: 0 }
    .press { position: fixed; left: 300px; width: 240px; height: 60px; display: block }
  </style>
  <script>
    addEventListener('pagereveal', ({ viewTransition }) => {
      if (!viewTransition) return;
      const start = performance.now();
      window.arrived = { took: null };
      viewTransition.finished.finally(() => { window.arrived.took = performance.now() - start; });
    });
    addEventListener('click', ({ target }) => { (window.pressed ??= []).push(target.tagName); }, true);
  </script></head><body class="rbx-body dark-theme">
  <div id="container-main"><div class="content">
    <a class="press" id="on" style="top: 200px">On</a>
    <button class="press" style="top: 300px" onclick="window.bought = (window.bought ?? 0) + 1">Buy</button>
  </div></div>
  <script>
    const [, , number = '1'] = location.pathname.split('/');
    document.querySelector('#on').href = '/step/' + (Number(number) + 1);
    const frame = () => document.body.insertAdjacentHTML('afterbegin',
      '<div id="header"><ul class="navbar-right"><li>Account</li></ul></div><div class="left-nav"><a href="/home">Home</a></div>');
    if (number === '1') frame();
    else setTimeout(frame, 800);
  </script></body></html>`;

type Arrived = { arrived?: { took: number | null }; pressed?: string[]; bought?: number };

/** Goes on to the second page, and returns as soon as its picture is up. */
async function goOn(page: import('@playwright/test').Page): Promise<void> {
  // The content script has to be there, and has to have said that pages fade.
  await expect(page.locator('html')).toHaveAttribute('data-rn-motion', /pages/);
  await page.getByRole('link', { name: 'On' }).click();
  await page.waitForFunction(() => (window as Arrived).arrived !== undefined, undefined, { polling: 10 });
}

const took = (page: import('@playwright/test').Page) => page.evaluate(() => (window as Arrived).arrived?.took ?? null);

test('the old page stays until the header of the new one is there', async ({ visit, complaints }) => {
  const page = await visit('/step/1', PAGES);
  await goOn(page);
  expect(await took(page)).toBeNull();
  await expect.poll(() => took(page)).not.toBeNull();
  // Not before the header came, and well before the old one would have given up.
  expect(await took(page)).toBeGreaterThan(600);
  expect(await took(page)).toBeLessThan(1500);
  expect(complaints).toEqual([]);
});

test('a press on a link while the pages fade is not lost', async ({ visit, complaints }) => {
  const page = await visit('/step/1', PAGES);
  await goOn(page);
  expect(await took(page)).toBeNull();
  await page.mouse.click(420, 230);
  await page.waitForURL('**/step/3');
  expect(complaints).toEqual([]);
});

test('a press on a button while the pages fade is not passed on', async ({ visit, complaints }) => {
  const page = await visit('/step/1', PAGES);
  await goOn(page);
  expect(await took(page)).toBeNull();
  await page.mouse.click(420, 330);
  await expect.poll(() => took(page)).not.toBeNull();
  // The press ended the fade, long before the header was there.
  expect(await took(page)).toBeLessThan(600);
  await page.waitForTimeout(300);
  // It arrived at the page itself, not at the button.
  expect(await page.evaluate(() => (window as Arrived).pressed)).toEqual(['HTML']);
  expect(await page.evaluate(() => (window as Arrived).bought)).toBeUndefined();
  await page.getByRole('button', { name: 'Buy' }).click();
  expect(await page.evaluate(() => (window as Arrived).bought)).toBe(1);
  expect(page.url()).toContain('/step/2');
  expect(complaints).toEqual([]);
});

test('a page has a shape until there is something to look at', async ({ visit, complaints }) => {
  const html = shell(
    `<div id="content" style="min-height:400px"></div>
     <script>setTimeout(() => { document.querySelector('#content').insertAdjacentHTML('afterbegin', '<div class="game-card">Tower</div>'); }, 2500);</script>`,
  );
  const page = await visit('/charts', html);
  const shapes = page.locator('.rn-shapes');
  await expect(shapes).toBeVisible();
  await expect(shapes.locator('span')).toHaveCount(14);
  await expect(page.getByText('Tower')).toBeVisible();
  await expect(shapes).toHaveCount(0);
  expect(complaints).toEqual([]);
});

test('the browser takes the rules for fetching pages ahead, and leaves out what does something', async ({
  visit,
  context,
  complaints,
}) => {
  const links = ['/games/1/x', '/users/7/profile', '/de/Login', '/Logout', '/games/start?placeId=1', '/de/download/client'];
  const page = await visit('/home', shell(links.map((path) => `<a href="${path}">${path}</a>`).join(' ')));
  await expect(page.locator('script[type="speculationrules"]')).toHaveCount(1);
  // What the developer tools of the browser are told: the rules it read, and the links they are for.
  const tools = await context.newCDPSession(page);
  const errors: (string | undefined)[] = [];
  let candidates: string[] = [];
  tools.on('Preload.ruleSetUpdated', ({ ruleSet }) => errors.push(ruleSet.errorMessage));
  tools.on('Preload.preloadingAttemptSourcesUpdated', ({ preloadingAttemptSources }) => {
    candidates = preloadingAttemptSources.map(({ key }) => new URL(key.url).pathname);
  });
  await tools.send('Preload.enable');
  await expect.poll(() => candidates.sort()).toEqual(['/games/1/x', '/my/account', '/users/7/profile']);
  // Read without a complaint.
  expect(errors.filter(Boolean)).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(complaints).toEqual([]);
});

test('parts of a page are tidied away from the gear menu, and stay away', async ({ visit, stored, complaints }) => {
  const part = (title: string, more = '') => `<div class="part"><h2>${title}</h2><p>About ${title}</p>${more}</div>`;
  const html = shell(
    `<div id="content">${part('News')}${part('Games')}${part('For you', '<div class="sponsored-tile">Ad</div>')}</div>`,
  );
  const page = await visit('/somewhere', html);
  await page.getByRole('button', { name: 'Tidy this page' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('switch', { name: 'Show News' })).toBeVisible();
  await expect(dialog.getByRole('switch', { name: /For you/ })).toHaveCount(0);
  await dialog.getByRole('switch', { name: 'Show Games' }).click();
  await dialog.getByRole('switch', { name: 'Show Links at the bottom of the page' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('About Games')).toBeHidden();
  await expect(page.locator('#footer-container')).toBeHidden();
  await expect.poll(() => stored('tidy')).toEqual({ 'other:somewhere': ['Games'], everywhere: ['footer'] });

  await page.reload();
  await expect(page.getByRole('button', { name: 'Tidy this page' })).toBeVisible();
  await expect(page.locator('#footer-container')).toBeHidden();
  await expect(page.getByText('About Games')).toBeHidden();
  await expect(page.getByText('About News')).toBeVisible();
  await expect(page.getByText('About For you')).toBeVisible();
  expect(complaints).toEqual([]);
});

test('what Roblox recommends is hidden on every page with one switch, but never what is paid for', async ({
  visit,
  store,
  complaints,
}) => {
  await store({ tidy: { everywhere: ['recommended'] } });
  const row = (more = '') => `<div data-testid="home-page-game-grid"><h2>Recommended For You</h2><p>Games</p>${more}</div>`;
  const home = await visit('/home', shell(`<div id="HomeContainer">${row()}</div>`));
  await expect(home.getByText('Games')).toBeHidden();
  const paid = await visit('/home', shell(`<div id="HomeContainer">${row('<div class="sponsored-tile">Ad</div>')}</div>`));
  await expect(paid.getByText('Games')).toBeVisible();
  const item = await visit(
    '/catalog/5/Hat',
    shell(
      '<h1>Hat</h1><div id="item-recommendations-container"><div class="recommendations-container"><h1>Recommendations</h1></div></div>',
    ),
  );
  await expect(item.getByRole('heading', { name: 'Hat' })).toBeVisible();
  await expect(item.getByRole('heading', { name: 'Recommendations' })).toBeHidden();
  const editor = await visit(
    '/my/avatar',
    newShell(
      '<h1>Avatar Editor</h1><div id="clothing"><div class="recommendations-container"><h2>Recommended</h2><p>Shop</p></div></div>',
    ),
  );
  await expect(editor.getByRole('heading', { name: 'Avatar Editor' })).toBeVisible();
  await expect(editor.getByText('Shop')).toBeHidden();
  const experience = await visit(
    '/games/1/x',
    shell('<div id="about"><h2>Description</h2><div class="container-list games-detail"><h3>People Also Join</h3></div></div>'),
  );
  await expect(experience.getByRole('heading', { name: 'Description' })).toBeVisible();
  await expect(experience.getByRole('heading', { name: 'People Also Join' })).toBeHidden();
  expect(complaints).toEqual([]);
});

test('a window keeps its shape while it fades away', async ({ visit }) => {
  const page = await visit('/somewhere', shell('<div id="content"><div><h2>News</h2><p>About News</p></div></div>'));
  await page.getByRole('button', { name: 'Tidy this page' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(500);
  const shapes = page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const seen: string[] = [];
        const look = () => {
          const dialog = document.querySelector<HTMLElement>('dialog.rn');
          if (!dialog?.getClientRects().length) return resolve(seen);
          seen.push(
            `${dialog.offsetWidth}x${dialog.offsetHeight}, title over ${dialog.children[1]?.className}: ${
              (dialog.children[0] as HTMLElement).offsetTop < (dialog.children[1] as HTMLElement).offsetTop
            }`,
          );
          requestAnimationFrame(look);
        };
        look();
      }),
  );
  await page.keyboard.press('Escape');
  const seen = await shapes;
  // It takes some pictures to fade, and it is the same in all of them.
  expect(seen.length).toBeGreaterThan(2);
  expect([...new Set(seen)]).toHaveLength(1);
  expect(seen[0]).toContain('true');
});

test('the newer pages of Roblox can be tidied too, though their parts have other names', async ({
  visit,
  stored,
  complaints,
}) => {
  const part = (title: string) => `<div><h2>${title}</h2><p>About ${title}</p></div>`;
  const page = await visit('/my/avatar', newShell(`<h1>Avatar Editor</h1>${part('Body')}${part('Clothes')}`));
  const footer = page.getByRole('link', { name: 'About Us' });
  await expect(footer).toBeVisible();
  await page.getByRole('button', { name: 'Tidy this page' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('switch', { name: 'Show Links at the bottom of the page' }).click();
  await dialog.getByRole('switch', { name: 'Show Clothes' }).click();
  await page.keyboard.press('Escape');
  await expect(footer).toBeHidden();
  await expect(page.getByText('About Clothes')).toBeHidden();
  await expect(page.getByText('About Body')).toBeVisible();
  // Not even the space around the links stays.
  expect(await page.evaluate(() => (document.querySelector('body > .left-nav-offset') as HTMLElement).offsetHeight)).toBe(0);
  await expect.poll(() => stored('tidy')).toEqual({ everywhere: ['footer'], avatar: ['Clothes'] });
  await page.reload();
  await expect(page.getByText('About Body')).toBeVisible();
  await expect(footer).toBeHidden();
  await expect(page.getByText('About Clothes')).toBeHidden();
  expect(complaints).toEqual([]);
});
