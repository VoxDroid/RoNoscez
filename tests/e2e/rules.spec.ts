import { expect, newShell, shell, test } from './support.ts';

const link = '<a href="https://www.roblox.com/games/20/x">x</a>';
const hidden = { hidden: [{ universeId: 2, placeId: 20, name: 'x' }] };

test('hides cards of hidden experiences but never a paid one', async ({ visit, store }) => {
  await store(hidden);
  const page = await visit(
    '/charts',
    shell(`
      <ul><li class="game-card sponsored-game"><div data-testid="game-tile" id="paid-around">${link}</div></li></ul>
      <div class="game-card"><div data-testid="game-tile" id="paid-beside">${link}</div><span class="sponsored-label">Ad</span></div>
      <div class="game-card" id="paid-inside">${link}<span class="game-card-native-ad">Ad</span></div>
      <div class="game-card" id="outer"><div data-testid="game-tile" id="inner">${link}</div></div>
      <div class="game-card" id="other"><a href="/games/200/x">y</a></div>`),
  );
  await expect(page.locator('#outer')).toBeHidden();
  await expect(page.locator('#inner')).toBeHidden();
  for (const id of ['paid-around', 'paid-beside', 'paid-inside', 'other']) await expect(page.locator(`#${id}`)).toBeVisible();
});

test('leaves out ads only when somebody asks for it, and nothing else', async ({ visit, store }) => {
  const tile = (id: string, ad: boolean, more = '') =>
    `<li class="list-item game-card" id="${id}"><a class="game-card-link" href="/games/9/x?isAd=${ad}">x</a>${more}</li>`;
  const page = await visit(
    '/home',
    shell(`
      <div class="game-sort-carousel-wrapper" id="mixed"><ul>${tile('plain', false)}${tile('quiet', true)}
        ${tile('labelled', false, '<div class="game-card-info sponsored-footer"><span class="info-label sponsored-ad-label">Sponsored</span></div>')}</ul></div>
      <div class="game-sort-carousel-wrapper" id="paid"><h2>Row</h2><ul>${tile('all', true)}</ul></div>
      <div class="container-list sponsored-layer recommendations-container" id="populated-sponsored-catalog-items"><h2>Sponsored</h2></div>
      <div class="container-list recommendations-container" id="recommended"><h2>Recommended</h2></div>`),
  );
  const ads = ['quiet', 'labelled', 'paid', 'populated-sponsored-catalog-items'];
  for (const id of [...ads, 'plain', 'mixed', 'recommended']) await expect(page.locator(`#${id}`)).toBeVisible();
  await store({ settings: { hideAds: { on: true } } });
  for (const id of ads) await expect(page.locator(`#${id}`)).toBeHidden();
  for (const id of ['plain', 'mixed', 'recommended']) await expect(page.locator(`#${id}`)).toBeVisible();
  await store({ settings: {} });
  for (const id of ads) await expect(page.locator(`#${id}`)).toBeVisible();
});

test('tidies up only what was chosen, and undoes it at once', async ({ visit, store }) => {
  await store({ settings: { declutter: { on: true, robux: false } } });
  const page = await visit(
    '/catalog',
    shell('<div class="catalog-header"></div><a class="buy-robux">Buy</a><div class="app-download-banner">Get the app</div>'),
  );
  await expect(page.locator('.app-download-banner')).toBeHidden();
  await expect(page.locator('.buy-robux')).toBeVisible();
  await store({ settings: {} });
  await expect(page.locator('.app-download-banner')).toBeVisible();
});

test('streamer mode blurs private things until the pointer is on them', async ({ visit, store }) => {
  await store({ settings: { streamerMode: { on: true }, exactRobux: { on: false } } });
  const page = await visit('/home', shell('<div id="HomeContainer"></div>', { user: 7 }));
  const balance = page.locator('#nav-robux-amount');
  await expect(balance).toHaveCSS('filter', 'blur(9px)');
  await balance.hover();
  await expect(balance).toHaveCSS('filter', 'none');
});

test('streamer mode covers names, balance and messages in the middle of a page too', async ({ visit, store }) => {
  await store({ settings: { streamerMode: { on: true } } });
  const covered = 'blur(9px)';
  const profile = await visit(
    '/users/7/profile',
    shell(
      '<span id="profile-header-title-container-name">Tester</span><div><span class="stylistic-alts-username">@tester</span></div><p id="about">About</p>',
      { user: 7 },
    ),
  );
  await expect(profile.locator('#profile-header-title-container-name')).toHaveCSS('filter', covered);
  await expect(profile.locator('.stylistic-alts-username')).toHaveCSS('filter', covered);
  await expect(profile.locator('#about')).toHaveCSS('filter', 'none');
  const money = await visit(
    '/transactions',
    shell(
      '<h2 class="transactions-title-with-input"><a href="/users/7/profile">tester</a><div class="balance-label">My Balance: 5</div></h2>',
      { user: 7 },
    ),
  );
  await expect(money.locator('h2 > a')).toHaveCSS('filter', covered);
  await expect(money.locator('.balance-label')).toHaveCSS('filter', covered);
  const messages = await visit('/my/messages', newShell('<h1>Messages</h1><div class="private-message-row">A secret</div>'));
  await expect(messages.locator('.private-message-row')).toHaveCSS('filter', covered);

  // What a stream would show of everybody else, and of where somebody signed in.
  const more = await visit(
    '/trades',
    shell(
      `<div class="trade-row-details"><b class="text-lead">Friend</b></div>
      <div class="trades-header-nowrap">Trade with <b class="paired-name">Friend</b></div>
      <button class="friend-tile-dropdown-button">Chat with Friend</button>
      <div id="settings-container"><div class="tab-pane" id="security">Signed in from a city</div>
        <div class="tab-pane" id="info"><div class="setting-section"><div class="container-header">Personal</div><div id="day">A day</div></div></div></div>
      <div class="rn rn-notes" id="none">Add a note</div><div class="rn rn-notes rn-open" id="note"><textarea></textarea></div>
      <div id="chat-container"><div class="react-chat-root" style="position:fixed;bottom:0">Chat</div></div>`,
      { user: 7 },
    ),
  );
  for (const name of [
    '.text-lead',
    '.paired-name',
    '.friend-tile-dropdown-button',
    '#security',
    '#day',
    '#note',
    '.react-chat-root',
  ])
    await expect(more.locator(name)).toHaveCSS('filter', covered);
  for (const name of ['.container-header', '#info', '#none']) await expect(more.locator(name)).toHaveCSS('filter', 'none');
  // The chat stays at the bottom of the window.
  expect(
    await more.locator('.react-chat-root').evaluate((chat) => Math.round(innerHeight - chat.getBoundingClientRect().bottom)),
  ).toBe(0);
  // Nobody writes a note without seeing it.
  await more.locator('#note textarea').focus();
  await expect(more.locator('#note')).toHaveCSS('filter', 'none');
});

test('colours change what Roblox itself uses, and only while the feature is on', async ({ visit, store }) => {
  await store({ settings: { theme: { on: true, accent: '#ff8800', black: true } } });
  const page = await visit('/home', shell('<div id="HomeContainer"></div>'));
  const read = () =>
    page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--color-action-emphasis-background').trim());
  await expect.poll(read).toBe('#ff8800');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await store({ settings: {} });
  await expect.poll(read).toBe('');
});
