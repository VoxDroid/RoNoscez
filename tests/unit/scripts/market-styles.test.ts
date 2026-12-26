import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const sheets = ['base.css', 'content.css'].map((file) => readFileSync(resolve('src/styles', file), 'utf8')).join('\n');

/** How the first element that matches looks, with the style sheets of the extension. */
const looks = (selector: string) => getComputedStyle(document.querySelector(selector) as Element);

/** The made-up page does not know `:has` well enough, so these rules are read as they are written. */
const written = sheets.replace(/\s+/g, ' ');

beforeEach(() => {
  document.head.innerHTML = `<style>${sheets}</style>`;
});

describe('the looks of the parts about money and things', () => {
  it('puts the money below the amount in every group of facts', () => {
    document.body.innerHTML = `<div class="rn"><dl class="rn-facts"><dd><span class="rn-robux"></span></dd></dl>
      <span id="alone" class="rn-robux"></span></div>`;
    expect([looks('dd .rn-robux').flexDirection, looks('dd .rn-robux').alignItems]).toEqual(['column', 'flex-start']);
    expect(looks('#alone').flexDirection).not.toBe('column');
    document.querySelector('dd .rn-robux')?.append(Object.assign(document.createElement('small'), { className: 'rn-worth' }));
    expect(looks('.rn-worth').whiteSpace).toBe('normal');
  });

  it('keeps the year apart from its sum, and the number of entries on one line with the sums', () => {
    document.body.innerHTML = `<div class="rn"><section class="rn-time"><header></header></section>
      <section class="rn-month"><header></header></section>
      <div class="rn-sums"><p class="rn-note"></p></div></div>`;
    expect([looks('.rn-time > header').gap, looks('.rn-month > header').gap]).toEqual(['8px', '8px']);
    expect(looks('.rn-note').marginBottom).toBe('0px');
  });

  it('sets the time of reading in the middle of its button, where the heading is out of the line', () => {
    document.body.innerHTML = `<div class="rn"><div class="rn-view"><section class="rn-panel">
      <header class="rn-panel-header"><span class="rn-panel-detail"></span></header></section></div></div>`;
    expect(looks('.rn-panel-detail').alignSelf).toBe('center');
  });

  it('centers the words before anything was read, under no empty heading', () => {
    document.body.innerHTML = '<div class="rn"><section class="rn-begin"><p></p></section></div>';
    expect(looks('p').textAlign).toBe('center');
    expect(written).toContain('.rn-spending:has(.rn-begin) > .rn-panel-header { min-height: 0; margin: 0; }');
    expect(written).toContain('.rn .rn-spending:has(.rn-begin) .rn-note:empty { margin: 0; }');
  });

  it('starts the button for watching a price where the lines above it start, where there is room at the side', () => {
    const { happyDOM } = window as unknown as { happyDOM: { setViewport: (size: { width: number }) => void } };
    const at = (width: number) => {
      happyDOM.setViewport({ width });
      document.body.innerHTML = '<div class="rn rn-watch-price"><button class="rn-button"></button></div>';
      return looks('button').marginInlineStart;
    };
    expect([at(992), at(991), at(390)]).toEqual(['-8px', '', '']);
    happyDOM.setViewport({ width: 1024 });
  });

  it('gives the buttons on a watched item a ground of their own', () => {
    document.body.innerHTML = `<div class="rn"><div class="rn-watched-item">
      <button class="rn-button rn-standard"></button></div></div>`;
    expect([looks('button').backgroundColor, looks('button').color]).toEqual(['rgb(18 18 21 / 88%)', '#fff']);
  });

  it('leaves room under the search of an inventory, and no hole where nothing is said', () => {
    document.body.innerHTML = '<div class="rn rn-inventory-bar"></div><div class="rn rn-inventory"><div></div></div>';
    expect(looks('.rn-inventory-bar').marginBottom).toBe('24px');
    expect(looks('.rn-inventory > div').display).toBe('none');
    document.querySelector('.rn-inventory')?.insertAdjacentHTML('beforeend', '<p class="rn-note"></p>');
    expect(looks('.rn-note').marginBottom).toBe('0px');
  });

  it('gives the number of hits in the avatar editor no room while there is none', () => {
    document.body.innerHTML = '<div class="rn rn-avatar-search"><span class="rn-panel-detail"></span></div>';
    expect(looks('span').marginInlineStart).toBe('-12px');
  });

  it('turns the arrow of a trade over where the sides stand the other way, and keeps an open row at the top', () => {
    expect(written).toContain('[data-rn-dir="rtl"] .rn-swap > .rn-icon { scale: -1 1; }');
    expect(written).toContain('.rn .rn-row:has(> .rn-row-text > .rn-traded[open]) { align-items: start; }');
  });
});
