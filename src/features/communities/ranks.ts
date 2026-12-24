import type { Rank } from '../../api/communities.ts';
import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full, percent } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { openDialog } from '../../ui/overlays.ts';
import { shelf } from '../../ui/shelf.ts';

/** The ranks of a community from the top down, and how many people have each. */
export const communityRanks: Run<'communityRanks'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.group-profile-header');
  const me = currentUser();
  const [ranks, mine] = await Promise.all([
    api.communities.ranks(id, signal),
    me ? api.users.communities(me, signal).then((all) => all.find((community) => community.id === id)?.role) : undefined,
  ]);
  if (ranks.length === 0) return;
  const most = Math.max(1, ...ranks.map((rank) => rank.memberCount));
  const total = Math.max(
    1,
    ranks.reduce((sum, rank) => sum + rank.memberCount, 0),
  );
  const row = ({ name, rank, memberCount }: Rank) =>
    h(
      'li',
      { class: 'rn-bar' },
      h('span', {}, h('strong', {}, name), ' ', h('small', {}, name === mine ? `${rank} · ${t('you')}` : rank)),
      h('span', {}, full(memberCount)),
      h('small', {}, percent(memberCount / total, 1)),
      h('meter', { max: most, value: memberCount, 'aria-hidden': 'true' }),
    );
  const show = () => openDialog(t('ranks'), h('ul', {}, ranks.map(row)), signal);
  shelf(place, header, button({ label: plural('rankCount', ranks.length), icon: 'badge', size: 'small', onClick: show }));
};
