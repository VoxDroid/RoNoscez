/**
 * Writes the icons that ship from the one drawing, assets/icons/mark.svg.
 * Usage: node scripts/art.ts
 */
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const mark = await readFile('assets/icons/mark.svg');

for (const size of [16, 32, 48, 128]) {
  // The drawing sits on a grid of 16, so every edge falls on a whole pixel. The
  // store asks for more space around the 128 px icon.
  const drawn = size === 128 ? 112 : size;
  const pad = (size - drawn) / 2;
  await sharp(mark, { density: (72 * drawn) / 128 })
    .resize(drawn, drawn)
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: '#0000' })
    .png({ compressionLevel: 9 })
    .toFile(`assets/icons/${size}.png`);
}
console.log('Icons written to assets/icons');
