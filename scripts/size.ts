/**
 * Fails when the extension grows past its limits. A page loads content.js,
 * content.css and bridge.js every time, so that is the number that matters.
 *
 *   node scripts/size.ts
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const LIMITS = { page: 240_000, everything: 430_000 };

async function total(folder: string): Promise<number> {
  const files = await readdir(folder, { recursive: true });
  const sizes = await Promise.all(files.map(async (file) => stat(join(folder, file))));
  return sizes.reduce((sum, entry) => sum + (entry.isFile() ? entry.size : 0), 0);
}

for (const browser of ['chrome', 'firefox']) {
  const folder = `dist/${browser}`;
  const parts = await Promise.all(['content.js', 'content.css', 'bridge.js'].map((file) => readFile(join(folder, file))));
  const page = parts.reduce((sum, part) => sum + part.length, 0);
  const packed = parts.reduce((sum, part) => sum + gzipSync(part).length, 0);
  const everything = await total(folder);
  const kb = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;
  console.log(`${browser}: ${kb(page)} on a page (${kb(packed)} compressed), ${kb(everything)} in all`);
  if (page > LIMITS.page || everything > LIMITS.everything) {
    console.error(`Over the limit of ${kb(LIMITS.page)} on a page or ${kb(LIMITS.everything)} in all.`);
    process.exitCode = 1;
  }
}
