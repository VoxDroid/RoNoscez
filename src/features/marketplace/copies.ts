import type { Copy } from '../../api/items.ts';
import { currentUser, type Person } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, moment } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, select } from '../../ui/controls.ts';
import { empty, failure, moreList, panel, skeleton } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { ITEM_ANCHOR, type ItemPage } from './facts.ts';

type Order = 'Asc' | 'Desc';

/** Who owns the copies of a limited item. Roblox tells this only about its own older ones. */
export const itemOwners: Run<'itemOwners'> = async ({ api, page, signal, place, first }) => {
  const { id, type } = page as ItemPage;
  if (type === 'Bundle') return;
  const anchor = await first(ITEM_ANCHOR);
  if (!currentUser()) return;
  const { itemRestrictions } = await api.items.get(id, type, signal);
  if (!itemRestrictions.some((name) => name.startsWith('Limited'))) return;

  const { root, body, actions } = panel(t('itemOwners'), 'item-owners');
  const list = h('div');
  const status = h('p', { class: 'rn-note', role: 'status' });
  const more = button({ label: t('readMore'), onClick: () => void read() });
  more.classList.add('rn-wide');
  let order: Order = 'Asc';
  let copies: Copy[] = [];
  let cursor: string | null = null;
  let turn = new AbortController();
  const names = new Map<number, Person>();

  const row = ({ serial, since, owner }: Copy & { owner: number }) => {
    const person = names.get(owner) as Person;
    return h(
      'article',
      { class: 'rn-row rn-person' },
      picture(api.thumbnails.get('AvatarHeadShot', owner), 'round'),
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/users/${owner}/profile` }, person.displayName),
        h('p', {}, `@${person.name}`),
      ),
      h(
        'div',
        { class: 'rn-row-side' },
        serial !== null && h('strong', {}, `#${full(serial)}`),
        h('small', { title: `${moment(since)} (${ago(since)})` }, t('ownedSince', day(since))),
      ),
    );
  };

  const read = async () => {
    const mine = turn;
    const scope = AbortSignal.any([signal, mine.signal]);
    more.disabled = true;
    const waiting = skeleton(3);
    list.append(waiting);
    try {
      const { data, next } = await api.items.copies(id, order, cursor, scope);
      const open = data.flatMap(({ owner }) => (owner === null || names.has(owner) ? [] : [owner]));
      for (const person of await api.users.people([...new Set(open)], scope)) names.set(person.id, person);
      copies = [...copies, ...data];
      more.hidden = !next || next === cursor;
      cursor = next;
      const known = copies.filter((copy): copy is Copy & { owner: number } => copy.owner !== null && names.has(copy.owner));
      status.textContent = plural('copiesHidden', copies.length - known.length, full(copies.length));
      fill(list, known.length > 0 ? moreList(known, row, 100, 'rn-rows rn-two') : empty(t('noOwners')));
    } catch (error) {
      if (scope.aborted) return;
      waiting.replaceWith(
        failure(error, () => {
          fill(list);
          void read();
        }),
      );
    } finally {
      if (turn === mine) more.disabled = false;
    }
  };

  const start = () => {
    turn.abort();
    turn = new AbortController();
    copies = [];
    cursor = null;
    status.textContent = '';
    more.hidden = true;
    fill(list);
    fill(body, status, list, more);
    void read();
  };
  fill(
    body,
    button({
      label: t('itemOwnersLook'),
      icon: 'users',
      onClick: () => {
        actions.append(
          select<Order>(
            t('sort'),
            [
              { value: 'Asc', label: t('oldestCopies') },
              { value: 'Desc', label: t('newestCopies') },
            ],
            order,
            (value) => {
              order = value;
              start();
            },
          ),
        );
        start();
      },
    }),
  );
  place(root, 'before', anchor);
};
