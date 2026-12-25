/**
 * Fails when the extension grows past its limits. A page loads content.js,
 * content.css and bridge.js every time, so that is the number that matters. The
 * texts are counted apart, because nobody reads more than one language of them.
 *
 *   node scripts/size.ts
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const LIMITS = { page: 242_000, everything: 445_000, language: 110_000 };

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
  const texts = join(folder, '_locales');
  const languages = await Promise.all((await readdir(texts)).map((name) => total(join(texts, name))));
  const longest = Math.max(...languages);
  const everything = (await total(folder)) - languages.reduce((sum, size) => sum + size, 0);
  const kb = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;
  console.log(`${browser}: ${kb(page)} on a page (${kb(packed)} compressed), ${kb(everything)} in all`);
  console.log(`  and ${languages.length} languages of up to ${kb(longest)}`);
  if (page > LIMITS.page || everything > LIMITS.everything || longest > LIMITS.language) {
    console.error(
      `Over the limit of ${kb(LIMITS.page)} on a page, ${kb(LIMITS.everything)} in all or ${kb(LIMITS.language)} for a language.`,
    );
    process.exitCode = 1;
  }
}
