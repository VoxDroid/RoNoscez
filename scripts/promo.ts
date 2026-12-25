/**
 * Draws the two pictures that the Chrome store shows next to a name, from the
 * one drawing of the mark and the font of the settings page.
 * Usage: node scripts/promo.ts
 */
import { mkdir, readFile } from 'node:fs/promises';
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

const browser = await chromium.launch(process.env['RN_CHROMIUM'] ? { executablePath: process.env['RN_CHROMIUM'] } : {});
await mkdir('store', { recursive: true });
try {
  for (const [name, width, height, unit, shown] of [
    ['promo-small', 440, 280, 7.6, 0.8],
    ['promo-wide', 1400, 560, 24, 0.86],
  ] as const) {
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await tab.setContent(page(width, height, unit, shown));
    await tab.evaluate(() => document.fonts.ready);
    // The store wants pictures that nothing shines through.
    await sharp(await tab.screenshot())
      .resize(width, height)
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toFile(`store/${name}.png`);
    console.log(`store/${name}.png`);
  }
} finally {
  await browser.close();
}
