import { h } from '../../core/dom.ts';
import { ago, day, full, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { select } from '../../ui/controls.ts';

/** Accounts made to send requests are often new. */
const NEW = 30 * 24 * 60 * 60_000;
const OUT = 'data-rn-out';

type Show = 'all' | 'mutual' | 'old';

interface About {
  created: number;
  mutual: number;
}

const isNew = ({ created }: About) => Date.now() - created < NEW;
const FILTERS: Record<Show, (about: About) => boolean> = {
  all: () => true,
  mutual: ({ mutual }) => mutual > 0,
  old: (about) => !isNew(about),
};

/** Helps to tell friends from strangers: how old an account is, and whom you both know. */
export const friendRequests: Run<'friendRequests'> = ({ api, signal, each, follow, place }) => {
  // Nobody asked for these answers, so when Roblox is busy nothing is said about it.
  const quietly = (error: unknown) => {
    if (error instanceof ApiError) return null;
    throw error;
  };
  const about = async (id: number): Promise<About | null> => {
    // Roblox answers for a whole page of requests at once.
    const insight = await api.users.insight(id).catch(quietly);
    const created = insight?.created ?? (await api.users.get(id, signal).catch(quietly))?.created;
    return created ? { created, mutual: insight?.mutual.length ?? 0 } : null;
  };
  const lineOf = ({ created, mutual }: About) =>
    h(
      'div',
      { class: 'rn rn-request' },
      h(
        'span',
        { class: isNew({ created, mutual }) && 'rn-warn', title: `${moment(created)} (${ago(created)})` },
        isNew({ created, mutual }) ? t('newAccount', ago(created)) : t('joinedOn', day(created)),
      ),
      mutual > 0 && h('strong', {}, plural('mutualCount', mutual)),
    );

  let filter: Show = 'all';
  /** What is known about the cards on the page. Whoever is not in here is never left out. */
  const known = new Map<Element, About>();
  const left = h('span', { class: 'rn-panel-detail', role: 'status' });
  const tally = () => {
    const out = [...known.keys()].filter((card) => card.hasAttribute(OUT)).length;
    left.textContent = out > 0 ? t('leftOut', full(out)) : '';
  };
  const sift = (card: Element) => {
    const about = known.get(card);
    card.toggleAttribute(OUT, about !== undefined && !FILTERS[filter](about));
  };
  const choice = h(
    'div',
    { class: 'rn rn-toolbar rn-request-filter' },
    select(
      t('filter'),
      (['all', 'mutual', 'old'] as const).map((value) => ({ value, label: t(`requests_${value}`) })),
      filter,
      (value) => {
        filter = value;
        for (const card of known.keys()) sift(card);
        tally();
      },
    ),
    left,
  );
  let offered: Element | null = null;
  each('li.avatar-card', (card) => {
    follow(card, async (id, here) => {
      const caption = card.querySelector('.avatar-card-caption');
      if (!caption || !card.querySelector('.accept-friend')) return;
      const list = card.parentElement as Element;
      if (offered !== list) {
        offered = list;
        place(choice, 'before', list);
      }
      const found = await about(id);
      if (!found || here.aborted) return;
      known.set(card, found);
      sift(card);
      tally();
      const remove = place(lineOf(found), 'append', caption);
      here.addEventListener('abort', () => {
        remove();
        known.delete(card);
        sift(card);
        tally();
      });
    });
  });
};
