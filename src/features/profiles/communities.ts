import { currentUser, type Membership } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** The communities that both of you are in. */
export const sharedCommunities: Run<'sharedCommunities'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.user-profile-header');
  const me = currentUser();
  if (!me || me === id) return;
  const [mine, theirs] = await Promise.all([api.users.communities(me, signal), api.users.communities(id, signal)]);
  const known = new Set(mine.map((community) => community.id));
  const shared = theirs.filter((community) => known.has(community.id));
  if (shared.length === 0) return;

  const row = (community: Membership) =>
    h(
      'article',
      { class: 'rn-row' },
      picture(api.thumbnails.get('GroupIcon', community.id)),
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/communities/${community.id}/community` }, community.name),
        // A role can be in a language that goes the other way.
        h('p', {}, h('bdi', {}, community.role), ' · ', h('bdi', {}, plural('members', community.memberCount))),
      ),
    );
  const show = () => openDialog(t('sharedCommunities'), moreList(shared, row, 20, 'rn-rows'), signal);
  const open = button({ label: plural('sharedCount', shared.length), icon: 'home', size: 'small', onClick: show });
  shelf(place, header, at('shared', open));
};
