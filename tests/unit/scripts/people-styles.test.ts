import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const sheets = ['base.css', 'content.css'].map((file) => readFileSync(resolve('src/styles', file), 'utf8')).join('\n');

/** How the first element that matches looks, with the style sheets of the extension. */
const looks = (selector: string) => getComputedStyle(document.querySelector(selector) as Element);

/** The made-up page puts `:has` and `:not` together wrongly, so these rules are read as they are written. */
const written = sheets.replace(/\s+/g, ' ');

beforeEach(() => {
  document.head.innerHTML = `<style>${sheets}</style>`;
});

describe('the looks of the parts about people', () => {
  it('gives headings in dialogs the weight and the room of headings, and leaves titles of groups', () => {
    document.body.innerHTML = `<dialog class="rn rn-dialog"><div class="rn-dialog-body">
      <h3 id="kind">Hats</h3><h3 class="rn-group-title">On every page</h3></div></dialog>`;
    expect([looks('#kind').fontWeight, looks('#kind').marginTop]).toEqual(['600', '12px']);
    expect(looks('.rn-group-title').marginTop).toBe('4px');
  });

  it('puts the marks on a tile of its own as low as on those of Roblox', () => {
    document.body.innerHTML = '<div class="rn rn-friend-tile"><a><span class="rn rn-friend-marks">x</span></a></div>';
    expect(looks('.rn-friend-marks').paddingTop).toBe('4px');
  });

  it('writes what is typed into a search its own way', () => {
    document.body.innerHTML = '<div class="rn"><label class="rn-search"><input></label></div>';
    expect(looks('input').unicodeBidi).toBe('plaintext');
  });

  it('keeps one distance in the column under the title of the friends page', () => {
    document.body.innerHTML = '<div class="rn rn-stack rn-friends-top"><section class="rn rn-panel"></section></div>';
    expect([looks('.rn-friends-top').gap, looks('.rn-friends-top').marginBottom]).toEqual(['16px', '16px']);
    expect(looks('.rn-panel').marginTop).toBe('0px');
  });

  it('keeps the sorting of communities and its button apart, in a column that stands clear of the list', () => {
    document.body.innerHTML = `<div class="rn rn-stack rn-communities-tools">
      <div class="rn rn-toolbar rn-communities-sort"></div></div>`;
    expect(looks('.rn-communities-sort').gap).toBe('8px');
    expect(looks('.rn-communities-tools').marginBottom).toBe('12px');
  });

  it('gives a long button of a window about a link a line of its own instead of cutting both', () => {
    document.body.innerHTML = '<div class="rn rn-peek"><div class="rn-peek-actions"></div></div>';
    expect(looks('.rn-peek-actions').flexWrap).toBe('wrap');
  });

  it('keeps the facts of such a window clear of its title while nothing stands between them', () => {
    document.body.innerHTML = '<div class="rn rn-peek"><strong>Name</strong><dl class="rn-facts"></dl></div>';
    expect(looks('.rn-facts').marginTop).toBe('10px');
  });

  it('writes the heading of the friend changes as small as that of Roblox beside it in narrow windows', () => {
    expect(written).toContain(':is(#about, #store, #item-details-container, .rn-friend-changes) .rn-panel-header h2');
  });

  it('keeps a menu with fifty labels inside the window', () => {
    document.body.innerHTML = '<div class="rn rn-menu"><button><span>School</span></button></div>';
    expect([looks('.rn-menu').overflowY, looks('.rn-menu span').marginInlineStart]).toEqual(['auto', '32px']);
  });

  it('leaves the last time online out of every card on which Roblox writes what is played', () => {
    expect(written).toContain(
      ':is(.friends-carousel-tile, .avatar-card):has(.avatar-status > span) .rn-last-online { display: none; }',
    );
  });

  it('lets the button of a long label on a profile get as narrow as its row', () => {
    document.body.innerHTML = `<div class="rn rn-pills rn-shelf"><span class="rn-slot">
      <button class="rn-button rn-label-button"></button></span></div>`;
    const { flexShrink, minWidth } = looks('button');
    expect([flexShrink, minWidth]).toEqual(['1', '0']);
  });

  it('uncovers a label and a name in a menu when the keyboard is on their button', () => {
    expect(written).toContain('.rn-label:not(:focus-visible > *),');
    expect(written).toContain('.rn-about-person > span:not(:focus-visible > *),');
  });

  it('covers the name in the heading of the pages of somebody else, and leaves your own', () => {
    expect(written).toContain('#friends-web-app:not(:has(#requests)) h1.friends-title,');
    expect(written).toContain('#inventory-container:not(:has(a[href^="#!/private-servers"])) h1,');
  });

  it('covers the user ID on a profile, which leads to the name', () => {
    expect(written).toContain('.stylistic-alts-username, .rn-user-id,');
  });

  it('covers only the owner in the window about a community while streamer mode is on', () => {
    expect(written).toContain('.rn-peek-person:not(.rn-peek-place), .rn-peek-place p,');
  });
});
