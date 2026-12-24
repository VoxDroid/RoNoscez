import type { Api } from '../api/index.ts';
import type { Person } from '../api/users.ts';
import { h } from '../core/dom.ts';
import { moreList } from './layout.ts';
import { picture } from './picture.ts';

/** A list of people, with their picture, a link to their profile and room for one detail. */
export function people(api: Pick<Api, 'thumbnails'>, list: readonly Person[], detail?: (person: Person) => string): HTMLElement {
  return moreList(
    list,
    (person) =>
      h(
        'article',
        { class: 'rn-row rn-person' },
        picture(api.thumbnails.get('AvatarHeadShot', person.id), 'round'),
        h(
          'div',
          { class: 'rn-row-text' },
          h('a', { href: `/users/${person.id}/profile` }, person.displayName),
          h('p', {}, `@${person.name}`),
        ),
        detail && h('div', { class: 'rn-row-side' }, h('small', {}, detail(person))),
      ),
    20,
    'rn-rows',
  );
}
