import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const folder = resolve('src/styles');
const styles = readdirSync(folder)
  .filter((file) => file.endsWith('.css'))
  .map((file) => readFileSync(resolve(folder, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
  .join('\n');
const found = (pattern: RegExp) => [...styles.matchAll(pattern)].map(([text]) => text.trim());

/**
 * A browser asks a rule with :has() again whenever something changes inside of
 * the element before it. Version 0.2.0 had three of them for nearly the whole
 * page, and with them a page of an experience took four seconds more work. A
 * mark that a script sets once costs nothing.
 */
describe('the style sheets', () => {
  it('ask nothing about what is in the whole page', () => {
    expect(
      found(/(?:#content(?:-wrapper)?|#container-main|#HomeContainer|\bhtml|\bbody|:root|\bmain)[^\s>+~,{()]*:has\([^)]*\)/g),
    ).toEqual([
      // Only its own children, and only while a small window is open.
      'body:has(.rn-peek-in)',
    ]);
  });

  it('ask it of no element whatever it is', () => {
    const anything = found(/(?:^|[\s>+~,])(?::is\()?:has\([^)]*\)/gm);
    expect(anything.filter((text) => !/:focus-visible|sponsored/.test(text))).toEqual([':has(> .rn-last-online:not(:empty)']);
  });
});
