import { fill, h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox } from '../../ui/controls.ts';
import { empty, loadInto } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { people } from '../../ui/people.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** Long enough to finish typing a name, because every look is a question to Roblox. */
const TYPING = 500;

/** Says whether somebody is in a community, and as what. */
export const communityMember: Run<'communityMember'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.group-profile-header');
  const show = () => {
    const body = h('div', {}, h('p', { class: 'rn-note' }, t('findMemberAbout')));
    const closing = new AbortController();
    const here = AbortSignal.any([signal, closing.signal]);
    const look = (typed: string) => {
      const name = typed.replace(/^@/, '');
      // Shorter names do not exist.
      if (name.length < 3) return fill(body, h('p', { class: 'rn-note' }, t('findMemberAbout')));
      void loadInto({
        into: body,
        signal: here,
        load: async () => {
          const person = await api.users.byName(name, here);
          if (!person) return null;
          const role = (await api.users.communities(person.id, here)).find((community) => community.id === id)?.role;
          return { person, role: role ?? t('notMember') };
        },
        show: (found) => (found ? people(api, [found.person], () => found.role) : empty(t('noSuchName'), 'search')),
      });
    };
    openDialog(
      t('findMember'),
      [h('div', { class: 'rn-toolbar' }, searchBox(t('username'), look, TYPING)), body],
      signal,
    ).addEventListener('close', () => closing.abort());
  };
  shelf(place, header, at('member', button({ label: t('findMember'), icon: 'search', size: 'small', onClick: show })));
};
