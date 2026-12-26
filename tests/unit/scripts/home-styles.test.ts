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
