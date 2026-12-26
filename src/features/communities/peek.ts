import type { Work } from '../../api/communities.ts';
import { currentUser, type Membership } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full, short } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import { join } from '../../core/join.ts';
import { matchPage } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { button, linkButton } from '../../ui/controls.ts';
import { facts } from '../../ui/layout.ts';
import { linkTo, onTile, peek } from '../../ui/peek.ts';
import { picture } from '../../ui/picture.ts';

/** Your own communities, next to the one that is open. A press there shows all of it anyway. */
const LIST = '.groups-list-sidebar';
/** Who made it, in the heading of an experience or an item. Play and Buy are right below. */
const CREATOR = '.game-creator, .item-details-creator-container';

/**
 * A small window about a community: who has it, what it made and whether you are
 * in it. Joining stays on its page, because Roblox may want to ask something
 * first, and RoNoscez changes nothing on an account.
 */
export const communityPeek: Run<'communityPeek'> = ({ api, signal }) => {
  const find = linkTo(/\/(?:communities|groups)\/(\d+)(?:\/|$)/);
  peek(
    {
      find: (target) => {
        const found = find(target);
        const page = matchPage(location.href);
        // Its own page says all of it, and has many links to itself.
        const here = page.kind === 'community' && page.id === found?.id;
        if (here || !found || found.link.closest(LIST)) return null;
        return { ...found, aside: found.link.closest(CREATOR) ?? undefined };
      },
      reach: true,
      draw: async ({ id, link }, show) => {
        const { name, src } = onTile(link);
        // Kept, so that it does not blink when the rest is drawn.
        const icon = picture(src ?? api.thumbnails.get('GroupIcon', id));
        const wait = () => h('span', { class: 'rn-wait' });
        if (name)
          show([
            h('div', { class: 'rn-peek-person rn-peek-place' }, icon, h('div', {}, h('strong', {}, name), h('p', {}, wait()))),
            facts(
              { label: t('membersLabel'), value: wait() },
              { label: t('experiences'), value: wait() },
              { label: t('visits'), value: wait() },
            ),
          ]);
        const community = await api.communities.get(id, signal);
        const me = currentUser();
        // Undefined is on its way, and null is not coming.
        let works: Work[] | null | undefined;
        /** After the numbers of a community that has made more than what was read. */
        let more = '';
        let mine: Membership | null | undefined;
        let known: HTMLElement | undefined;
        const draw = () => {
          /** What it is best known for. */
          const top = works?.[0];
          if (top) known ??= picture(api.thumbnails.get('GameIcon', top.id));
          const made = (read: (all: Work[]) => string) => (works ? read(works) + more : works === null ? '–' : wait());
          show([
            h(
              'div',
              // Streamer mode covers only the owner here: a community is no person.
              { class: 'rn-peek-person rn-peek-place' },
              icon,
              h(
                'div',
                {},
                h('strong', {}, community.name),
                h('p', {}, community.owner ? t('by', community.owner.displayName) : t('noOwner')),
              ),
            ),
            community.description && h('p', { class: 'rn-peek-about' }, community.description),
            facts(
              { label: t('membersLabel'), value: short(community.memberCount) },
              { label: t('experiences'), value: made((all) => full(all.length)) },
              { label: t('visits'), value: made((all) => short(all.reduce((sum, { placeVisits }) => sum + placeVisits, 0))) },
              mine ? { label: t('yourRole'), value: mine.role } : null,
            ),
            top &&
              h(
                'div',
                { class: 'rn-peek-from' },
                known,
                h('div', {}, h('strong', {}, top.name), h('p', {}, t('visitsCount', short(top.placeVisits)))),
              ),
            h(
              'div',
              { class: 'rn-peek-actions' },
              top &&
                button({
                  label: t('play'),
                  icon: 'play',
                  kind: mine === null ? 'standard' : 'primary',
                  size: 'small',
                  onClick: () => join(top.rootPlace.id),
                }),
              linkButton({
                label: t(mine === null ? (community.publicEntryAllowed ? 'joinThere' : 'askToJoin') : 'openCommunity'),
                kind: mine === null ? 'primary' : 'standard',
                size: 'small',
                href: `/communities/${id}/community`,
              }),
            ),
          ]);
        };
        draw();
        await Promise.all([
          api.communities
            .experiences(id, signal)
            .then(({ data, complete }) => {
              more = complete ? '' : '+';
              return [...data].sort((a, b) => b.placeVisits - a.placeVisits);
            })
            .catch(() => null)
            .then((all) => {
              works = all;
              draw();
            }),
          me !== null &&
            api.users.communities(me, signal).then(
              (all) => {
                mine = all.find((other) => other.id === id) ?? null;
                draw();
              },
              () => undefined,
            ),
        ]);
      },
    },
    signal,
  );
};
