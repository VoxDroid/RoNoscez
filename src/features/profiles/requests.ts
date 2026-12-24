import { h } from '../../core/dom.ts';
import { ago, day, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';

/** Accounts made to send requests are often new. */
const NEW = 30 * 24 * 60 * 60_000;

/** Helps to tell friends from strangers: how old an account is, and whom you both know. */
export const friendRequests: Run<'friendRequests'> = ({ api, signal, each, place }) => {
  each('li.avatar-card .accept-friend', async (accept) => {
    const card = accept.closest('li') as HTMLElement;
    const caption = card.querySelector('.avatar-card-caption');
    const id = Number(card.id);
    if (!caption || !(id > 0)) return;
    // Roblox answers for a whole page of requests at once.
    const quietly = (error: unknown) => {
      if (error instanceof ApiError) return null;
      throw error;
    };
    const insight = await api.users.insight(id).catch(quietly);
    const created = insight?.created ?? (await api.users.get(id, signal).catch(quietly))?.created;
    if (!created || signal.aborted) return;
    const isNew = Date.now() - created < NEW;
    const mutual = insight?.mutual.length ?? 0;
    const line = h(
      'div',
      { class: 'rn rn-request' },
      h(
        'span',
        { class: isNew && 'rn-warn', title: `${moment(created)} (${ago(created)})` },
        isNew ? t('newAccount', ago(created)) : t('joinedOn', day(created)),
      ),
      mutual > 0 && h('strong', {}, plural('mutualCount', mutual)),
    );
    place(line, 'append', caption);
  });
};
