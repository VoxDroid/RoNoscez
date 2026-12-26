import type { Rank } from '../../api/communities.ts';
import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full, percent } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { openDialog } from '../../ui/overlays.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** A bar that is this many times longer than the next one is left off the scale. */
const MUCH = 4;
/** So few people are nothing to compare the others with. */
const FEW = 10;
/** Anything smaller would be written as 0%. */
const TINY = 0.0005;

const share = (part: number) => (part > 0 && part < TINY ? t('underShare', percent(0.001, 1)) : percent(part, 1));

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
  const counts = ranks.map((rank) => rank.memberCount).sort((a, b) => b - a);
  const [largest, next] = [counts[0] as number, counts[1] ?? 0];
  // The rank that everybody starts in can be so large that no other bar would show. Then the next one sets the scale.
  const most = Math.max(1, next >= FEW && largest > next * MUCH ? next : largest);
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
      h('small', {}, share(memberCount / total)),
      h('meter', { class: memberCount > most && 'rn-off-scale', max: most, value: memberCount, 'aria-hidden': 'true' }),
    );
  const show = () => openDialog(t('ranks'), h('ul', {}, ranks.map(row)), signal);
  const open = button({ label: plural('rankCount', ranks.length), icon: 'badge', size: 'small', onClick: show });
  shelf(place, header, at('ranks', open));
};
