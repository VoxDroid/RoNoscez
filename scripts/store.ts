/**
 * Takes the pictures for the stores, on made-up pages with made-up answers, so
 * that nobody else's names, pictures or trademarks are in them. The parts that
 * RoNoscez draws are the real ones.
 * Usage: node scripts/store.ts   (after a build)
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import sharp from 'sharp';

const extension = resolve('dist/chrome');
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const ISLES = [
  'Kite Island',
  'Paper Harbor',
  'Lantern Valley',
  'Cloud Bakery',
  'Marble Run Park',
  'Tidepool Town',
  'Clockwork Garden',
];
const BADGES: [name: string, about: string, awarded: number, rate: number][] = [
  ['First Flight', 'Let your first kite rise above the trees.', 912_400, 0.84],
  ['Storm Chaser', 'Fly through a thunderstorm without a tear.', 48_120, 0.071],
  ['Lighthouse Keeper', 'Stay up until the sun comes back.', 21_870, 0.032],
  ['A Hundred Tails', 'Collect every tail there is on the island.', 3_415, 0.004],
  ['String Theory', 'Untangle the old mill on your own.', 812, 0.001],
];

/** Flat pictures: hills, water and a sun, in other colors and places for every number. */
function art(seed: number): string {
  const sets = [
    ['#8ecae6', '#219ebc', '#fb8500', '#ffb703'],
    ['#cdb4db', '#7b6cb0', '#f28482', '#ffe5b4'],
    ['#b7e4c7', '#40916c', '#e76f51', '#fefae0'],
    ['#f4d6cc', '#c8553d', '#28536b', '#f28f3b'],
    ['#a9def9', '#3d5a80', '#ee6c4d', '#e0fbfc'],
  ];
  const [sky, hill, sun, light] = sets[seed % sets.length] as string[];
  const x = 30 + ((seed * 37) % 90);
  const y = 34 + ((seed * 23) % 30);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 150"><rect width="150" height="150" fill="${sky}"/><circle cx="${x}" cy="${y}" r="17" fill="${sun}"/><path d="M0 ${96 - (seed % 3) * 9}Q40 ${60 + (seed % 4) * 8} 80 98T150 ${84 + (seed % 5) * 5}V150H0Z" fill="${hill}"/><path d="M0 124Q38 108 76 122T150 116V150H0Z" fill="${light}"/></svg>`;
}

const id = (at: number) => `0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1${(10 + at).toString(16).padStart(2, '0')}`;
const prices = Array.from({ length: 90 }, (_, day) => ({
  value: Math.round(1760 + 260 * Math.sin(day / 11) + 90 * Math.sin(day / 2.7) - day * 3),
  date: ago(90 - day),
}));

const answers: Record<string, unknown> = {
  '/v1/games/votes': { data: [{ id: 1, upVotes: 94_210, downVotes: 5_830 }] },
  '/v1/games': {
    data: ISLES.map((name, index) => ({
      id: index + 1,
      rootPlaceId: (index + 1) * 10,
      name,
      creator: { id: 1, name: 'Windmill Studio', type: 'Group' },
      playing: 12_480 - index * 1_310,
      visits: 48_200_000,
      favoritedCount: 812_000,
      maxPlayers: 24,
      created: ago(1190),
      updated: ago(2),
    })),
  },
  '/v1/universes/1/badges': {
    data: BADGES.map(([displayName, displayDescription, awardedCount, winRatePercentage], index) => ({
      id: index + 1,
      displayName,
      displayDescription,
      enabled: true,
      created: ago(400),
      statistics: { pastDayAwardedCount: 40, awardedCount, winRatePercentage },
    })),
  },
  '/v1/users/7/badges/awarded-dates': {
    data: [
      { badgeId: 1, awardedDate: ago(210) },
      { badgeId: 2, awardedDate: ago(64) },
    ],
  },
  '/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe': {
    universeWeeklyScreentimes: [{ universeId: 1, weeklyMinutes: 260 }],
  },
  '/v2/games/10/servers/Public': {
    data: Array.from({ length: 12 }, (_, index) => ({
      id: id(index),
      playing: 23 - ((index * 5) % 13),
      maxPlayers: 24,
      ping: 28 + index * 9,
      fps: 60,
      friendCount: index === 0 ? 2 : 0,
    })),
  },
  '/search-api/omni-search': {
    searchResults: [
      {
        contents: ISLES.slice(0, 5).map((name, index) => ({
          universeId: index + 1,
          rootPlaceId: (index + 1) * 10,
          name,
          playerCount: 12_480 - index * 1_310,
        })),
      },
    ],
  },
  '/v1/usernames/users': { data: [] },
  '/v1/groups/search/lookup': { data: [{ id: 5, name: 'Kite Flyers', memberCount: 18_200 }] },
  '/v1/catalog/items/500/details': {
    id: 500,
    itemType: 'Asset',
    name: 'Paper Crown',
    itemCreatedUtc: ago(980),
    creatorName: 'Windmill Studio',
    price: 800,
    lowestResalePrice: 1390,
    favoriteCount: 28_410,
    totalQuantity: 2000,
    unitsAvailableForConsumption: 0,
    collectibleItemId: 'paper-crown',
    itemRestrictions: ['Collectible'],
  },
  '/marketplace-sales/v1/item/paper-crown/resale-data': {
    priceDataPoints: prices,
    volumeDataPoints: prices.map(({ date }, index) => ({ value: 2 + (index % 5), date })),
    recentAveragePrice: 1610,
  },
};

/** A quiet page around the parts of RoNoscez. It has the places that they look for, and nothing of anybody else. */
const site = (content: string, extra = '') => `<!doctype html><html lang="en"><head><title>A page</title>
  <meta name="user-data" data-userid="7" data-name="tester"><meta name="csrf-token" data-token="made-up">
  <style>
    html{scrollbar-width:none} body{margin:0;background:#f7f7f8;color:#202227;font:500 15px/1.45 "Segoe UI",system-ui,sans-serif}
    #header{display:flex;align-items:center;gap:28px;height:52px;padding:0 40px;background:#fff;box-shadow:0 1px 0 #e3e4e8;font-weight:600}
    #header i{width:26px;height:26px;border-radius:8px;background:#202227} #header b{flex:0 1 360px;height:32px;border-radius:8px;background:#f0f1f3}
    #container-main{width:1060px;margin:0 auto;padding:24px 0 40px} h1{margin:0;font-size:30px} p{margin:0}
    .top{display:grid;grid-template-columns:560px 1fr;gap:28px;margin-bottom:22px} .art{height:270px;border-radius:14px;background-size:cover;background-position:50% 60%}
    .play{display:block;width:100%;height:46px;margin:18px 0 10px;border:0;border-radius:10px;background:#202227;color:#fff;font:600 16px "Segoe UI"}
    .by{color:#61656f} [hidden]{display:none} ${extra}
  </style></head><body class="light-theme"><div id="header"><i></i><span>Explore</span><span>Shop</span><span>Create</span><b></b></div>
  <div id="container-main" class="container-main"><div id="content" class="content">${content}</div></div></body></html>`;
const scene = (seed: number) => `background-image:url('data:image/svg+xml,${encodeURIComponent(art(seed))}')`;
const experience = (tab: 'about' | 'servers') =>
  site(`<div id="game-detail-meta-data" data-universe-id="1" data-place-id="10" data-root-place-id="10" data-place-name="Kite Island"></div>
  ${tab === 'about' ? `<div class="top"><div class="art" style="${scene(5)}"></div><div class="game-calls-to-action"><h1>Kite Island</h1><p class="by">By Windmill Studio</p><div id="game-details-play-button-container"><button class="play">Play</button></div></div></div>` : '<h1>Kite Island</h1><p class="by" style="margin:0 0 20px">By Windmill Studio</p>'}
  <div class="game-about-tab-container" ${tab === 'servers' ? 'hidden' : ''}><div class="game-description-container"></div><div class="game-badges-list"></div></div>
  <div id="game-instances" class="tab-pane" ${tab === 'about' ? 'hidden' : ''}></div>`);
const item = site(
  `<div class="top" style="grid-template-columns:96px 1fr;align-items:center"><div class="art" style="height:96px;${scene(2)}"></div><div><h1>Paper Crown</h1><p class="by">By Windmill Studio</p></div></div><div id="asset-resale-data-container"></div>`,
);

const profile = await mkdtemp(join(tmpdir(), 'ronoscez-store-'));
await mkdir('store', { recursive: true });
const context = await chromium.launchPersistentContext(profile, {
  ...(process.env['RN_CHROMIUM'] ? { executablePath: process.env['RN_CHROMIUM'] } : { channel: 'chromium' }),
  headless: !process.env['RN_CHROMIUM'],
  locale: 'en-US',
  reducedMotion: 'reduce',
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
  args: [
    ...(process.env['RN_CHROMIUM'] ? ['--headless=new'] : []),
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
    // Nothing of this gets to Roblox.
    '--host-resolver-rules=MAP * ~NOTFOUND',
  ],
});

let html = '';
await context.route(/^https:\/\/([a-z]+\.)?(roblox|rbxcdn)\.com\//, async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  if (request.resourceType() === 'document') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
  if (url.host.endsWith('rbxcdn.com'))
    return route.fulfill({ contentType: 'image/svg+xml', body: art(Number(url.pathname.replace(/\D/g, ''))) });
  const headers = {
    'access-control-allow-origin': 'https://www.roblox.com',
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
  };
  if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
  if (url.pathname === '/v1/batch') {
    const asked = request.postDataJSON() as { requestId: string; targetId: number }[];
    const data = asked.map(({ requestId, targetId }) => ({
      requestId,
      targetId,
      state: 'Completed',
      errorCode: 0,
      imageUrl: `https://tr.rbxcdn.com/${targetId}`,
    }));
    return route.fulfill({ headers, json: { data } });
  }
  const answer = answers[url.pathname];
  return route.fulfill(answer ? { headers, json: answer } : { status: 404, headers, json: { errors: [] } });
});

const save = async (page: Page, name: string) => {
  await page.waitForTimeout(1200);
  await sharp(await page.screenshot())
    .resize(1280, 800)
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toFile(`store/${name}.png`);
  console.log(`store/${name}.png`);
};

try {
  const page = await context.newPage();
  for (const other of context.pages()) if (other !== page) await other.close();

  html = experience('about');
  await page.goto('https://www.roblox.com/games/10/Kite-Island');
  await page.locator('.rn-badges .rn-row, .rn-badges li').first().waitFor();
  await save(page, '1-experience');

  html = experience('servers');
  await page.goto('https://www.roblox.com/games/10/Kite-Island#!/game-instances');
  await page.reload();
  await page.locator('.rn-servers .rn-row').first().waitFor();
  await save(page, '2-servers');

  html = item;
  await page.goto('https://www.roblox.com/catalog/500/Paper-Crown');
  await page.locator('.rn-chart-line').waitFor();
  await save(page, '3-price-history');

  html = experience('about');
  await page.goto('https://www.roblox.com/games/10/Kite-Island');
  await page.locator('.rn-badges li').first().waitFor();
  await page.keyboard.press('Control+k');
  await page.locator('.rn-palette input').pressSequentially('kite', { delay: 40 });
  await page.getByRole('option').filter({ hasText: 'Kite Island' }).first().waitFor();
  await save(page, '4-quick-search');

  await page.goto(`chrome-extension://${context.serviceWorkers()[0]?.url().split('/')[2]}/options.html`);
  await page.locator('.cards').waitFor();
  await save(page, '5-settings');
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
