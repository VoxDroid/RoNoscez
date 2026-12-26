import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(path), 'utf8');
const page = read('site/index.html');
/** The names that GitHub gives to headings. */
const anchors = (text: string) =>
  [...text.matchAll(/^#+ (.+)$/gm)].map(([, title = '']) =>
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .replaceAll(' ', '-'),
  );

describe('the website', () => {
  it('loads nothing from anywhere else, as it promises', () => {
    const loaded = [...page.matchAll(/<(?:script|img|link|iframe|source)\b[^>]*(?:src|srcset|href)="([^"]+)"/g)].map(
      ([, address]) => address,
    );
    expect(loaded.length).toBeGreaterThan(5);
    expect(loaded.filter((address) => /^https?:/.test(String(address)))).toEqual([]);
    expect(read('site/site.css')).not.toMatch(/url\("?https?:|@import/);
    expect(page).toContain("default-src 'none'");
  });

  it.each(['site/index.html', 'site/404.html'])('lets the browser refuse everything else: %s', (file) => {
    expect(read(file)).toContain("content=\"default-src 'none';");
  });

  it('leads to places of this project that exist', () => {
    const own = [...page.matchAll(/href="https:\/\/github\.com\/VoxDroid\/RoNoscez(?:\/blob\/main\/([^"#]+))?(?:#([^"]+))?"/g)]
      .map(([, file = 'README.md', anchor = '']) => ({ file, anchor }))
      .filter(({ file }) => file.endsWith('.md') || file === 'LICENSE');
    expect(own.length).toBeGreaterThan(5);
    for (const { file, anchor } of own) {
      expect(existsSync(resolve(file)), file).toBe(true);
      if (anchor) expect(anchors(read(file)), file).toContain(anchor);
    }
  });

  it('has a length for every bar', () => {
    const bars = [...page.matchAll(/data-bar="(\d+)"/g)].map(([, bar]) => Number(bar));
    expect(bars).toHaveLength(6);
    const lengths = read('site/site.css').replace(/\s+/g, ' ');
    for (const bar of bars) expect(lengths).toContain(`[data-bar="${bar}"] { --share: ${bar * 1.5}; }`);
  });

  it('says the same about speed as the comparison', () => {
    const seconds = (text: string) => (Number(text.replace(',', '')) / 1000).toFixed(1);
    const table = read('docs/comparison.md');
    const busy = (place: string, who: string) => {
      const from = table.indexOf(`| ${place}`, table.indexOf('| Page '));
      const line = table
        .slice(from)
        .split('\n')
        .find((row) => row.split('|')[2]?.trim() === who);
      return seconds(String(line?.split('|')[3]).replace('ms', '').trim());
    };
    for (const place of ['An experience', 'A profile']) {
      expect(page).toContain(
        `<dt>${place}</dt><dd data-bar="${Number(busy(place, 'RoNoscez')) * 10}"><span>${busy(place, 'RoNoscez')} s</span>`,
      );
      expect(page).toContain(`data-bar="${Number(busy(place, 'none')) * 10}"><span>${busy(place, 'none')} s</span> without</dd>`);
    }
    // Five visits were too few for this one.
    expect(table).toContain('was 5.2 seconds with RoNoscez and 4.6 without');
    expect(page).toContain(
      '<dt>Charts</dt><dd data-bar="52"><span>5.2 s</span> with RoNoscez</dd><dd class="without" data-bar="46"><span>4.6 s</span> without</dd>',
    );
  });
});
