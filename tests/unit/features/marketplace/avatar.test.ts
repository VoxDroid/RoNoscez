import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';

const card = (name: string) => `<li class="item-card"><div class="item-card-name">${name}</div></li>`;
const visible = () => $$('.item-card:not([data-rn-out])').map(textOf);
const count = () => textOf($('.rn-avatar-search [role=status]'));

async function open() {
  page(
    `<div class="tab-content rbx-tab-content"><ul id="avatar-items-container">${['Red Hat', 'Blue hat', 'Shoes'].map(card).join('')}</ul></div>`,
  );
  const running = await run('avatarSearch', 'https://www.roblox.com/my/avatar');
  await vi.waitFor(() => byName('Search your items'));
  return running;
}
async function search(text: string) {
  const box = byName<HTMLInputElement>('Search your items');
  box.value = text;
  box.dispatchEvent(new Event('input'));
}

describe('avatar search', () => {
  it('leaves only what matches, also of what comes later', async () => {
    await open();
    expect(count()).toBe('');
    await search('HAT');
    await vi.waitFor(() => expect(visible()).toEqual(['Red Hat', 'Blue hat']));
    expect(count()).toBe('2 of 3');
    $('#avatar-items-container').insertAdjacentHTML('beforeend', `${card('Top hat')}${card('Shirt')}<li class="item-card"></li>`);
    await vi.waitFor(() => expect(count()).toBe('3 of 6'));
    expect(visible()).toEqual(['Red Hat', 'Blue hat', 'Top hat']);
    await search('');
    await vi.waitFor(() => expect(visible()).toHaveLength(6));
    expect(count()).toBe('');
  });

  it('counts only the tab that is open', async () => {
    await open();
    const pane = (state: string, name: string) =>
      `<div class="tab-pane ${state}"><ul id="avatar-items-container">${card(name)}</ul></div>`;
    $('.tab-content').insertAdjacentHTML('beforeend', `${pane('active', 'Hat')}${pane('', 'Shoes')}`);
    $('#avatar-items-container').remove();
    await search('hat');
    await vi.waitFor(() => expect(count()).toBe('1 of 1'));
    const [first, second] = $$('.tab-pane');
    first?.classList.remove('active');
    second?.classList.add('active');
    await vi.waitFor(() => expect(count()).toBe('0 of 1'));
  });

  it('forgets the cards of another tab', async () => {
    await open();
    await search('shoes');
    await vi.waitFor(() => expect(count()).toBe('1 of 3'));
    $('#avatar-items-container').innerHTML = card('Old Shoes');
    await vi.waitFor(() => expect(count()).toBe('1 of 1'));
  });

  it('gives everything back when turned off', async () => {
    const { stop } = await open();
    await search('shoes');
    await vi.waitFor(() => expect(visible()).toEqual(['Shoes']));
    stop();
    expect(visible()).toHaveLength(3);
    expect($$('.rn')).toHaveLength(0);
  });

  it('says that nothing matches where the cards are, below the heading of the list', async () => {
    await open();
    $('.tab-content').insertAdjacentHTML(
      'beforeend',
      '<div class="breadcrumb">Recent</div><div class="tab-pane active"></div><div class="tab-pane"></div>',
    );
    await search('zzz');
    await vi.waitFor(() => expect($('.rn-avatar-none').hidden).toBe(false));
    await vi.waitFor(() => expect($('.rn-avatar-none').previousElementSibling).toBe($('.breadcrumb')));
    expect($('.rn-avatar-none').nextElementSibling).toBe($('.tab-pane.active'));
  });
});
