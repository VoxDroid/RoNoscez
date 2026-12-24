import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { searchBox } from '../../ui/controls.ts';

const OUT = 'data-rn-out';

/**
 * Finds things in the avatar editor. The cards stay those of Roblox, so they
 * work as always. With fewer of them on the screen, Roblox loads the next ones
 * by itself, until the screen is full or there are no more.
 */
export const avatarSearch: Run<'avatarSearch'> = async ({ signal, each, place, first }) => {
  const editor = await first('.tab-content.rbx-tab-content');
  const cards = new Set<HTMLElement>();
  const count = h('span', { class: 'rn-panel-detail', role: 'status' });
  let text = '';

  const sift = (card: HTMLElement) => {
    const name = card.querySelector('.item-card-name')?.textContent ?? '';
    card.toggleAttribute(OUT, !name.toLowerCase().includes(text));
  };
  const tally = () => {
    for (const card of cards) if (!card.isConnected) cards.delete(card);
    const found = [...cards].filter((card) => !card.hasAttribute(OUT)).length;
    count.textContent = text && t('foundOf', full(found), full(cards.size));
  };
  const search = searchBox(t('searchAvatar'), (value) => {
    text = value.toLowerCase();
    for (const card of cards) sift(card);
    tally();
  });
  place(h('div', { class: 'rn rn-toolbar rn-avatar-search' }, search, count), 'prepend', editor);
  each('#avatar-items-container .item-card', (card) => {
    cards.add(card);
    sift(card);
    tally();
  });
  signal.addEventListener('abort', () => {
    for (const card of cards) card.removeAttribute(OUT);
  });
};
