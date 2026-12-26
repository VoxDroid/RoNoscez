import { h } from '../../core/dom.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { about, factsOf } from './strangers.ts';

/** Says about everybody in a search for people what the friend requests say: how old the account is, and whom you both know. */
export const peopleFound: Run<'peopleFound'> = ({ api, signal, each, follow, place }) => {
  each('article.player-search-card', (card) => {
    follow(card, async (id, here) => {
      await whenVisible(card, here);
      const caption = card.querySelector('.player-search-card-caption');
      if (!caption) return;
      const found = await about(api, id, signal);
      if (!found || here.aborted) return;
      const remove = place(h('div', { class: 'rn rn-stranger' }, factsOf(found)), 'append', caption);
      here.addEventListener('abort', remove);
    });
  });
};
