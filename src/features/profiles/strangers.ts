import type { Api } from '../../api/index.ts';
import { type Child, h } from '../../core/dom.ts';
import { ago, day, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';

/** What helps to tell friends from strangers. */
export interface About {
  created: number;
  mutual: number;
}

/** Accounts made to send requests are often new. */
const NEW = 30 * 24 * 60 * 60_000;
export const isNew = (created: number) => Date.now() - created < NEW;

/** Nobody asked for these answers, so when Roblox is busy nothing is said about it. */
export const quietly = (error: unknown) => {
  if (error instanceof ApiError) return null;
  throw error;
};

/** How old an account is and whom you both know, or null when Roblox does not say. */
export async function about(api: Api, id: number, signal: AbortSignal): Promise<About | null> {
  // Roblox answers for a whole page of people at once.
  const insight = await api.users.insight(id).catch(quietly);
  const created = insight?.created ?? (await api.users.get(id, signal).catch(quietly))?.created;
  return created ? { created, mutual: insight?.mutual.length ?? 0 } : null;
}

/** A date or a time span stays on one line, while the words around it may go on to the next. */
export const whole = (text: string) => text.replaceAll(' ', '\u00a0');

/** The same in words, for a line under a name. */
export const factsOf = ({ created, mutual }: { created: number | null; mutual: number }): Child[] => [
  created !== null &&
    h(
      'span',
      { class: isNew(created) && 'rn-warn', title: `${moment(created)} (${ago(created)})` },
      isNew(created) ? t('newAccount', whole(ago(created))) : t('joinedOn', whole(day(created))),
    ),
  mutual > 0 && h('strong', {}, plural('mutualCount', mutual)),
];
