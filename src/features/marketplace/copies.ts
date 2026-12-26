import type { Copy } from '../../api/items.ts';
import { currentUser, type Person } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, full, moment } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button, select } from '../../ui/controls.ts';
import { empty, failure, moreList, skeleton } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { ITEM_ANCHOR, type ItemPage } from './facts.ts';
import { ownersPanel } from './panels.ts';

type Order = 'Asc' | 'Desc';

/** Owners shown at once, so that the page below them stays in reach. */
const STEP = 12;

/** Who owns the copies of a limited item. Roblox tells this only about its own older ones. */
export const itemOwners: Run<'itemOwners'> = async ({ api, page, signal, place, first }) => {
  const { id, type } = page as ItemPage;
  if (type === 'Bundle') return;
  const anchor = await first(ITEM_ANCHOR);
  if (!currentUser()) return;
  const { itemRestrictions } = await api.items.get(id, type, signal);
  if (!itemRestrictions.some((name) => name.startsWith('Limited'))) return;

  const { body, actions } = ownersPanel(place, anchor, t('itemOwners'));
  const list = h('div', { class: 'rn-owners-list' });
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

  const read = async (held = document.activeElement === more) => {
    const mine = turn;
    /** What the keyboard goes on at, once this is read. */
    let goOn: HTMLElement | null = null;
    const scope = AbortSignal.any([signal, mine.signal]);
    more.disabled = true;
    const waiting = skeleton(3);
    list.append(waiting);
    try {
      const { data, next } = await api.items.copies(id, order, cursor, scope);
      const open = data.flatMap(({ owner }) => (owner === null || names.has(owner) ? [] : [owner]));
      for (const person of await api.users.people([...new Set(open)], scope)) names.set(person.id, person);
      const shows = (copy: Copy): copy is Copy & { owner: number } => copy.owner !== null && names.has(copy.owner);
      copies = [...copies, ...data];
      more.hidden = !next || next === cursor;
      cursor = next;
      status.textContent = plural('copiesHidden', copies.filter((copy) => !shows(copy)).length, full(copies.length));
      // What was read before stays as it is, and the new ones come below it, a few at a time.
      waiting.remove();
      const known = data.filter(shows);
      if (known.length > 0) {
        list.querySelector(':scope > .rn-empty')?.remove();
        const added = moreList(known, row, STEP, 'rn-rows rn-two');
        list.append(added);
        goOn = added.querySelector('a');
      } else if (!list.hasChildNodes()) fill(list, empty(t('noOwners')));
    } catch (error) {
      if (scope.aborted) return;
      const problem = failure(error, () => {
        const pressed = problem.contains(document.activeElement);
        problem.remove();
        void read(pressed);
      });
      waiting.replaceWith(problem);
      goOn = problem.querySelector('button');
    } finally {
      if (turn === mine) {
        more.disabled = false;
        // A button that is switched off loses the keyboard. The answer can be late, so the page does not move to it.
        if (held && [more, document.body].includes(document.activeElement as HTMLButtonElement))
          (goOn ?? (more.hidden ? (head.querySelector('select') as HTMLElement) : more)).focus({ preventScroll: true });
      }
    }
  };

  const head = h('div', { class: 'rn-part-head' }, h('h3', {}, t('allOwners')));
  const part = h('div', { class: 'rn-item-owners', hidden: true }, head, status, list, more);
  const start = () => {
    turn.abort();
    turn = new AbortController();
    copies = [];
    cursor = null;
    status.textContent = '';
    more.hidden = true;
    fill(list);
    void read();
  };
  const sorts = select<Order>(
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
  );
  const open = button({
    label: t('itemOwnersLook'),
    icon: 'users',
    size: 'small',
    onClick: () => {
      const held = document.activeElement === open;
      open.hidden = true;
      part.hidden = false;
      head.append(sorts);
      if (held) sorts.querySelector('select')?.focus();
      start();
    },
  });
  place(open, 'append', actions);
  place(part, 'append', body);
};
