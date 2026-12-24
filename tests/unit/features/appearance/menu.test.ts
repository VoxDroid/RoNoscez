import { describe, expect, it, vi } from 'vitest';
import { findEntries } from '../../../../src/features/appearance/menu.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';

const HOME = 'https://www.roblox.com/home';
const entry = (href: string, label: string) =>
  `<li><a href="${href}"><span class="size-1000"></span><span class="text-truncate-end">${label}</span></a></li>`;
const ENTRIES = `<li><a href="/users/profile"><span class="size-1800"></span>me</a></li>
  ${entry('https://www.roblox.com/home', 'Home')}${entry('/users/friends#!/requests', 'Friends')}${entry('/trades', 'Trade')}
  <li><button>Official Store</button></li><li><a href="/games/5/event"><img alt=""></a></li>`;
const HTML = `<div class="left-nav"><div><nav><ul>${ENTRIES}</ul></nav></div></div>`;
const list = () => $('.left-nav ul');
const shown = () =>
  ([...list().children] as HTMLElement[])
    .filter((item) => !item.classList.contains('rn-row-off'))
    .sort((a, b) => Number(a.style.order) - Number(b.style.order))
    .map((item) => textOf(item));

async function open(html = HTML) {
  page(html);
  const running = await run('menuEntries', HOME);
  await vi.waitFor(() => byName('Arrange menu'));
  return running;
}

describe('arranging the menu', () => {
  it('knows the entries by where they lead, and leaves out the one about yourself', () => {
    page(HTML);
    expect(findEntries(list()).map(({ name, label }) => [name, label])).toEqual([
      ['/home', 'Home'],
      ['/users/friends', 'Friends'],
      ['/trades', 'Trade'],
      ['Official Store', 'Official Store'],
      ['/games/5/event', '/games/5/event'],
    ]);
  });

  it('skips what leads nowhere, and what is there twice', () => {
    page(`<ul id="odd"><li>text</li><li><button> </button></li>${entry('/home', 'A')}${entry('/home', 'B')}</ul>`);
    expect(findEntries($('#odd')).map(({ label }) => label)).toEqual(['A']);
  });

  it('moves and hides entries, and remembers it', async () => {
    const { vault, errors } = await open();
    byName('Arrange menu').click();
    byName('Move Trade up').click();
    byName('Show Friends').click();
    expect(shown()).toEqual(['me', 'Home', 'Trade', 'Official Store', '']);
    await vi.waitFor(async () =>
      expect(await vault.menu.get()).toEqual({
        order: ['/home', '/trades', '/users/friends', 'Official Store', '/games/5/event'],
        hidden: ['/users/friends'],
      }),
    );
    expect(errors).toEqual([]);
  });

  it('starts as it was left, also for entries that come later', async () => {
    await chrome.storage.local.set({ menu: { order: ['/trades', '/home'], hidden: [] } });
    await open();
    await vi.waitFor(() => expect(shown().slice(0, 4)).toEqual(['me', 'Trade', 'Friends', 'Home']));
    list().insertAdjacentHTML('beforeend', entry('/new', 'New'));
    await vi.waitFor(() => expect(shown().at(-1)).toBe('New'));
  });

  it('has nothing to arrange while Roblox draws its menu again', async () => {
    await chrome.storage.local.set({ menu: { order: ['/trades'], hidden: [] } });
    const { vault } = await open();
    const arrange = byName('Arrange menu');
    list().remove();
    arrange.click();
    expect($$('dialog .rn-row')).toHaveLength(0);
    await expect(vault.menu.set({ order: ['/home'], hidden: [] })).resolves.toBeUndefined();
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    byName('Back to Roblox’s order', $('dialog')).click();
  });

  it('puts everything back when turned off', async () => {
    await chrome.storage.local.set({ menu: { order: ['/trades', '/home'], hidden: ['/home'] } });
    const { stop } = await open();
    await vi.waitFor(() => expect($$('.rn-row-off')).toHaveLength(1));
    stop();
    expect($$('.rn, .rn-row-off, .left-nav [style*="order"]')).toHaveLength(0);
  });

  it('adds nothing when it is turned off while it reads what was saved', async () => {
    const running = await run('menuEntries', HOME);
    running.stop();
    page(HTML);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect($$('.rn')).toHaveLength(0);
  });
});
