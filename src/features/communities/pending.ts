import type { Community } from '../../api/communities.ts';
import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { plural } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { stack } from '../../ui/stack.ts';

/** The communities that have not let you in yet. Roblox shows this nowhere. */
export const pendingCommunities: Run<'pendingCommunities'> = async ({ api, signal, place, first }) => {
  const search = await first('.groups-list-search');
  if (!currentUser()) return;
  const waiting = await api.communities.pending(signal);
  if (waiting.length === 0) return;
  const label = plural('waitingFor', waiting.length);
  const row = ({ id, name, memberCount }: Community) =>
    h(
      'article',
      { class: 'rn-row' },
      picture(api.thumbnails.get('GroupIcon', id)),
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/communities/${id}/about` }, name),
        h('p', {}, plural('members', memberCount)),
      ),
    );
  const show = () => openDialog(label, moreList(waiting, row, 20, 'rn-rows'), signal);
  const open = h('div', { class: 'rn rn-waiting' }, button({ label, icon: 'clock', size: 'small', onClick: show }));
  // Below the sorting of Your communities, which shares this column.
  stack(place, 'after', search, 'rn-communities-tools', 2, open);
};
