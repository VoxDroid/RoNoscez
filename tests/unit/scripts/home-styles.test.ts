import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const sheets = ['base.css', 'content.css'].map((file) => readFileSync(resolve('src/styles', file), 'utf8')).join('\n');

/** How the first element that matches looks, with the style sheets of the extension. */
const looks = (selector: string) => getComputedStyle(document.querySelector(selector) as Element);

beforeEach(() => {
  document.head.innerHTML = `<style>${sheets}</style>`;
});

describe('the looks of the search in messages', () => {
  it('lets the search take what its row leaves, so that "Only from people" stays beside it', () => {
    document.body.innerHTML = '<div class="rn rn-message-search"><label class="rn-search"></label></div>';
    expect([looks('.rn-search').flexGrow, looks('.rn-search').flexBasis]).toEqual(['1', '0%']);
  });
});

/** The made-up browser does not know which window a rule is meant for, so these rules are read as they are written. */
const written = sheets.replace(/\s+/g, ' ');

describe('the rules for windows of some widths', () => {
  it('leave the icon of quick join out where Roblox makes its column so narrow that the words would be cut', () => {
    expect(written).toContain(
      '@media (1140px < width < 1280px) { .rn-split .rn-button:first-child { padding-inline: 12px 8px; } .rn-split .rn-button:first-child > .rn-icon { display: none; } }',
    );
  });

  it('raise "Arrange rows" with the smaller title of a narrow window', () => {
    expect(written).toContain('@media (width < 768px) { .rn-arrange .rn-button { margin-top: 8px; } }');
  });

  it('show one price chart in a wide window, where Roblox has no tabs but its chart stays marked as chosen', () => {
    expect(written).toContain(
      '@media (width >= 768px) { .rn-item-panels:has(> .rn-instead) ~ #asset-resale-data-container #price-chart { display: none !important; } }',
    );
  });
});
