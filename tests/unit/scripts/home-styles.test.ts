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

describe('names that run the other way than RoNoscez does', () => {
  /** A hover window, the one in Roblox's menu of a friend, a chip and a result of the quick search. */
  const NAMED = `<div class="rn rn-peek"><strong></strong><div class="rn-peek-from"><div><strong></strong></div></div>
      <p class="rn-peek-about"></p><p class="rn-peek-presence"><span><small></small></span></p>
      <dl class="rn-facts"><div class="rn-fact"><dd></dd></div></dl></div>
    <div class="rn rn-peek-in"><div class="rn-peek-person"><div><strong></strong><p></p></div></div></div>
    <div class="rn rn-chips"><button class="rn-chip"><span></span></button></div>
    <dialog class="rn rn-palette"><div class="rn-palette-list"><a role="option"><span></span><small></small></a></div></dialog>`;
  const parts = () => [...document.querySelectorAll('strong, p, small, dd, .rn-chip > span, [role=option] > span')];

  it.each([
    ['rtl', 'right'],
    ['ltr', 'left'],
    [null, 'left'],
  ])('run their own way and stay on the side that RoNoscez starts from (%s)', (turned, side) => {
    document.body.innerHTML = NAMED;
    if (turned) document.body.dataset['rnDir'] = turned;
    const found = parts().map((part) => [getComputedStyle(part).unicodeBidi, getComputedStyle(part).textAlign]);
    delete document.body.dataset['rnDir'];
    expect(found).toEqual(Array(11).fill(['plaintext', side]));
  });

  it('leave money the way of the amount beside it, so that its sign stays between the two', () => {
    document.body.innerHTML = `<div class="rn rn-peek" id="x"><span class="rn-robux"><small class="rn-worth"></small></span></div>
      <div class="rn rn-peek-in"><span class="rn-robux"><small class="rn-worth"></small></span></div>`;
    document.body.dataset['rnDir'] = 'rtl';
    const found = [...document.querySelectorAll('small')].map((money) => getComputedStyle(money).unicodeBidi);
    delete document.body.dataset['rnDir'];
    expect(found).not.toContain('plaintext');
  });
});

/** The made-up browser does not know which window a rule is meant for, so these rules are read as they are written. */
const written = sheets.replace(/\s+/g, ' ');

describe('the looks of quick join', () => {
  it('lets the words take a second line where they are too long for one', () => {
    document.body.innerHTML = '<div class="rn rn-split"><button class="rn-button"><span></span></button></div>';
    const { whiteSpace, overflow } = looks('span');
    expect([whiteSpace, overflow]).toEqual(['normal', 'hidden']);
    expect(written).toContain('-webkit-box-orient: vertical; -webkit-line-clamp: 2; }');
  });
});

describe('the rules for windows of some widths', () => {
  it('leave the icon of quick join out where Roblox makes its column narrow, but not while its menu is folded', () => {
    const button = ':root:not([data-rn-folded]) .rn-split .rn-button:first-child';
    expect(written).toContain(
      `@media (1140px < width < 1280px) { ${button} { padding-inline: 12px 8px; } ${button} > .rn-icon { display: none; } }`,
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
