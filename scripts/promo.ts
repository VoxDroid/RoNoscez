/**
 * Draws the pictures that stand next to the name, from the one drawing of the
 * mark and the fonts of the settings page: two for the Chrome store, the banner
 * of the README, and the one that a link to the repository shows elsewhere.
 * Usage: node scripts/promo.ts
 */
import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const mark = await readFile('assets/icons/mark.svg', 'utf8');
const font = async (name: string) =>
  `data:font/woff2;base64,${(await readFile(`assets/fonts/${name}.woff2`)).toString('base64')}`;
const [gabarito, figtree] = await Promise.all([font('gabarito'), font('figtree')]);

/** The mark, larger than the picture, and the name next to it. */
const page = (width: number, height: number, unit: number, shown: number) => `<!doctype html><style>
  @font-face{font-family:Gabarito;src:url(${gabarito});font-weight:400 900}
  @font-face{font-family:Figtree;src:url(${figtree});font-weight:300 900}
  *{box-sizing:border-box;margin:0}
  body{width:${width}px;height:${height}px;overflow:hidden;display:flex;background:#D8CEFF;color:#170B45}
  .mark{flex:none;width:${height * shown}px;height:${height}px;overflow:hidden}
  .mark svg{display:block;width:${height * 1.12}px;height:${height * 1.12}px;margin:${height * -0.06}px 0 0 ${height * (shown - 1.12)}px}
  .words{flex:1;display:flex;flex-direction:column;justify-content:center;gap:${unit * 1.1}px;padding:0 ${unit * 2.4}px}
  h1{font:800 ${unit * 5}px/0.95 Gabarito;letter-spacing:-0.02em}
  p{font:500 ${unit * 2.1}px/1.25 Figtree;text-wrap:balance}
</style><div class="mark">${mark}</div><div class="words"><h1>RoNoscez</h1><p>What the website leaves out</p></div>`;

/** What RoNoscez says on a page, as small leaves. Made up, but in the words and the form in which it says them. */
const LEAVES: readonly [label: string, value: string, tone?: 'good'][] = [
  ['Ping', '48 ms', 'good'],
  ['Badge won', '3 days ago', 'good'],
  ['Last sold', '1,250 Robux'],
  ['Last online', '2 hours ago'],
  ['Price today', '14% below average', 'good'],
  ['1,000 Robux', '≈ $9.99'],
];

/** The same, with some of what it adds: next to the name where there is room, and below it otherwise. */
function wide(width: number, height: number, unit: number, shown: number, beside: boolean): string {
  const leaves = LEAVES.slice(0, beside ? 6 : 4).map(
    ([label, value, tone = '']) => `<li><small>${label}</small><strong class="${tone}">${value}</strong></li>`,
  );
  const list = `<ul>${leaves.join('')}</ul>`;
  const style = `
  .words{gap:${unit * 0.75}px;padding:0 0 0 ${unit * 2.2}px}
  p{font-size:${unit * 1.75}px}
  ul{flex:none;align-self:${beside ? 'center' : 'start'};display:grid;grid-template-columns:repeat(2,auto);gap:${unit * 0.6}px;
    margin:${beside ? `0 ${unit * 1.5}px 0 0` : `${unit * 0.8}px 0 0`};padding:0;list-style:none}
  li{padding:${unit * 0.65}px ${unit * 1.2}px ${unit * 0.7}px;border-radius:${unit * 1.3}px 0;background:#fff}
  small{display:block;font:500 ${unit * 0.85}px/1.3 Figtree;color:#5B5378}
  strong{font:700 ${unit * 1.1}px/1.3 Figtree;white-space:nowrap}
  .good{color:#0B6B3A}
</style>`;
  return page(width, height, unit, shown)
    .replace('</style>', style)
    .replace('What the website leaves out', 'What the Roblox website leaves out')
    .replace('</p></div>', beside ? `</p></div>${list}` : `</p>${list}</div>`);
}

const browser = await chromium.launch(process.env['RN_CHROMIUM'] ? { executablePath: process.env['RN_CHROMIUM'] } : {});
try {
  for (const [file, width, height, html] of [
    ['store/promo-small.png', 440, 280, page(440, 280, 7.6, 0.8)],
    ['store/promo-wide.png', 1400, 560, page(1400, 560, 24, 0.86)],
    ['docs/images/banner.png', 1600, 480, wide(1600, 480, 24, 0.92, true)],
    // The size that GitHub asks for. It is set by hand in the settings of the repository.
    ['docs/images/social-preview.png', 1280, 640, wide(1280, 640, 27, 0.8, false)],
  ] as const) {
    await mkdir(dirname(file), { recursive: true });
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await tab.setContent(html);
    await tab.evaluate(() => document.fonts.ready);
    // The store wants pictures that nothing shines through.
    await sharp(await tab.screenshot())
      .resize(width, height)
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toFile(file);
    console.log(file);
  }
} finally {
  await browser.close();
}
