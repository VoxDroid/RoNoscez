/**
 * Renders the artwork with headless Blender and writes the sizes that ship.
 * Usage: node scripts/art.ts   (set BLENDER to the program if it is not found)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '..');
const raw = join(root, 'artifacts', 'art');
const blender =
  process.env.BLENDER ??
  [
    'C:/Program Files/Blender Foundation/Blender 5.1/blender.exe',
    '/usr/bin/blender',
    '/Applications/Blender.app/Contents/MacOS/Blender',
  ].find(existsSync) ??
  'blender';

function render(script: string, out: string): void {
  console.log(`Rendering ${script}`);
  execFileSync(
    blender,
    [
      '--background',
      '--factory-startup',
      '--python-exit-code',
      '1',
      '--python',
      join(root, 'design', 'blender', script),
      '--',
      out,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
}

mkdirSync(raw, { recursive: true });
render('owl.py', raw);
render('sections.py', join(raw, 'sections'));

const icons = join(root, 'assets', 'icons');
const sections = join(root, 'assets', 'sections');
for (const folder of [icons, sections]) mkdirSync(folder, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  const source = join(raw, size <= 32 ? 'icon-small.png' : 'icon.png');
  // Trim first, so that small icons use every pixel. The store asks for a 96 px
  // mark with clear space around it in the 128 px icon.
  const mark = size === 128 ? 112 : size;
  const pad = (size - mark) / 2;
  await sharp(await sharp(source).trim().toBuffer())
    .resize(mark, mark, { fit: 'contain', background: '#0000', kernel: 'lanczos3' })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: '#0000' })
    .sharpen(size <= 32 ? { sigma: 0.5 } : { sigma: 0.3 })
    .png({ compressionLevel: 9, palette: size > 48 })
    .toFile(join(icons, `${size}.png`));
}

for (const file of readdirSync(join(raw, 'sections'))) {
  await sharp(join(raw, 'sections', file))
    .resize(112, 112, { kernel: 'lanczos3' })
    .webp({ quality: 88, alphaQuality: 90, effort: 6 })
    .toFile(join(sections, file.replace('.png', '.webp')));
}
console.log('Artwork written to assets/');
