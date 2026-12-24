import { currentUser, type Membership } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { select } from '../../ui/controls.ts';

const SORTS = ['name', 'members', 'rank'] as const;
const LINK = '.groups-list-items-container a.groups-list-item';
type Sort = (typeof SORTS)[number];

/** Where each community goes, by its id. Roblox's own order is by name. */
export function places(all: readonly Membership[], sort: Sort): Map<number, number> {
  const by = {
    name: () => 0,
    members: (a: Membership, b: Membership) => b.memberCount - a.memberCount,
    rank: (a: Membership, b: Membership) => b.rank - a.rank || b.memberCount - a.memberCount,
  }[sort];
  return new Map([...all].sort(by).map((community, index) => [community.id, index]));
}

const idOf = (link: HTMLElement) => Number(/\/communities\/(\d+)/.exec(String(link.getAttribute('href')))?.[1]);

/** Your role in the list of your communities, and other ways to sort it. */
export const communityList: Run<'communityList'> = async ({ api, vault, signal, each, place, first }) => {
  const search = await first('.groups-list-search');
  const me = currentUser();
  if (!me) return;
  const [all, view] = await Promise.all([api.users.communities(me, signal), vault.view.get()]);
  if (signal.aborted) return;
  const known = new Map(all.map((community) => [community.id, community]));
  let sort: Sort = SORTS.find((value) => value === view.communities) ?? 'name';
  let order = places(all, sort);

  const arrange = (link: HTMLElement) => {
    link.style.order = sort === 'name' ? '' : String(order.get(idOf(link)) ?? all.length);
  };
  const choice = select(
    t('sort'),
    (['name', 'members', 'rank'] as const).map((value) => ({ value, label: t(`communities_${value}`) })),
    sort,
    (value) => {
      sort = value;
      order = places(all, sort);
      for (const link of document.querySelectorAll<HTMLElement>(LINK)) arrange(link);
      void vault.view.update((now) => ({ ...now, communities: value }));
    },
  );
  place(h('div', { class: 'rn rn-toolbar rn-communities-sort' }, choice), 'after', search);
  each<HTMLAnchorElement>(LINK, (link) => {
    // Only a column can be put in another order without touching Roblox's elements.
    link.parentElement?.classList.add('rn-column');
    arrange(link);
    const role = known.get(idOf(link))?.role;
    const line = link.querySelector('.group-list-item-info > :last-child');
    if (role && line) place(h('span', { class: 'rn-role' }, ` · ${role}`), 'append', line);
  });
  signal.addEventListener('abort', () => {
    for (const link of document.querySelectorAll<HTMLElement>(LINK)) {
      link.style.order = '';
      link.parentElement?.classList.remove('rn-column');
    }
  });
};
