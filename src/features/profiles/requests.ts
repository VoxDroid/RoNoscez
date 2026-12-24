import { h } from '../../core/dom.ts';
import { ago, day, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';

/** Accounts made to send requests are often new. */
const NEW = 30 * 24 * 60 * 60_000;

/** Helps to tell friends from strangers: how old an account is, and whom you both know. */
export const friendRequests: Run<'friendRequests'> = ({ api, signal, each, follow, place }) => {
  // Nobody asked for these answers, so when Roblox is busy nothing is said about it.
  const quietly = (error: unknown) => {
    if (error instanceof ApiError) return null;
    throw error;
  };
  /** What there is to say about somebody, or null. */
  const about = async (id: number) => {
    // Roblox answers for a whole page of requests at once.
    const insight = await api.users.insight(id).catch(quietly);
    const created = insight?.created ?? (await api.users.get(id, signal).catch(quietly))?.created;
    if (!created) return null;
    const isNew = Date.now() - created < NEW;
    const mutual = insight?.mutual.length ?? 0;
    return h(
      'div',
      { class: 'rn rn-request' },
      h(
        'span',
        { class: isNew && 'rn-warn', title: `${moment(created)} (${ago(created)})` },
        isNew ? t('newAccount', ago(created)) : t('joinedOn', day(created)),
      ),
      mutual > 0 && h('strong', {}, plural('mutualCount', mutual)),
    );
  };
  each('li.avatar-card', (card) => {
    follow(card, async (id, here) => {
      const caption = card.querySelector('.avatar-card-caption');
      if (!caption || !card.querySelector('.accept-friend')) return;
      const line = await about(id);
      if (!line || here.aborted) return;
      here.addEventListener('abort', place(line, 'append', caption));
    });
  });
};
