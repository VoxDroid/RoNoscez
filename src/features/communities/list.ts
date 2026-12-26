import { currentUser, type Membership } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import type { Folder } from '../../core/vault.ts';
import { button, select } from '../../ui/controls.ts';
import { editFolders, type FolderChange, type FolderWords, turn } from '../../ui/folders.ts';
import { icon } from '../../ui/icons.ts';
import { picture } from '../../ui/picture.ts';
import { stack } from '../../ui/stack.ts';

const SORTS = ['name', 'members', 'rank'] as const;
const LINK = '.groups-list-items-container a.groups-list-item';
/** Room for the communities of one folder. More than anyone can join. */
const ROOM = 10_000;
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

const words = (): FolderWords => ({
  title: t('folders'),
  about: t('foldersAbout'),
  members: t('communitiesLabel'),
  count: (count) => plural('communityCount', count),
  name: t('folderName'),
  none: t('noFolder'),
  of: (name) => t('folderOf', name),
});

const idOf = (link: Element) => Number(/\/communities\/(\d+)/.exec(String(link.getAttribute('href')))?.[1]);

/** Your role in the list of your communities, folders for them, and other ways to sort them. */
export const communityList: Run<'communityList'> = async ({ api, vault, options, signal, each, place, first }) => {
  const search = await first('.groups-list-search');
  const me = currentUser();
  if (!me) return;
  const [all, view, saved] = await Promise.all([api.users.communities(me, signal), vault.view.get(), vault.folders.get()]);
  // Somebody in no community has nothing to sort or to file.
  if (signal.aborted || all.length === 0) return;
  const known = new Map(all.map((community) => [community.id, community]));
  let sort: Sort = SORTS.find((value) => value === view.communities) ?? 'name';
  let order = places(all, sort);
  /** The folders, and who is in them. */
  let filed: Folder[] = options.folders ? saved : [];
  /** The headings of the folders in each list. Roblox may have one for your own communities and one for the rest. */
  const headings = new Map<HTMLElement, (() => void)[]>();

  /** Changes made here that are not saved yet. What comes back from them is older than what is on the page. */
  let saving = 0;
  const change = (next: FolderChange) => {
    filed = next(filed);
    arrangeAll();
    saving++;
    void vault.folders.update(next).finally(() => saving--);
  };
  const heading = ({ name, closed }: Folder, count: number) =>
    h(
      'button',
      {
        type: 'button',
        class: 'rn rn-folder',
        title: name,
        'aria-expanded': String(!closed),
        onClick: () => {
          change(turn(name));
          [...document.querySelectorAll<HTMLElement>('.rn-folder')].find((other) => other.dataset['name'] === name)?.focus();
        },
        'data-name': name,
      },
      icon('chevron', 16),
      h('span', {}, name),
      h('small', {}, full(count)),
    );

  /** Only styles of Roblox's elements change. The folders come first, and are in the order they were made. */
  const arrange = (list: HTMLElement) => {
    for (const remove of headings.get(list) ?? []) remove();
    // Whoever searches wants to see what fits, wherever it is.
    const folders = search.querySelector('input')?.value.trim() ? [] : filed;
    const counts = folders.map(() => 0);
    for (const link of list.querySelectorAll<HTMLElement>('a.groups-list-item')) {
      const id = idOf(link);
      const at = folders.findIndex((folder) => folder.ids.includes(id));
      const rank = sort === 'name' ? 0 : (order.get(id) ?? all.length);
      if (at >= 0) counts[at] = (counts[at] as number) + 1;
      if (at >= 0) link.style.order = String((at - folders.length) * ROOM + 1 + rank);
      else link.style.order = sort === 'name' ? '' : String(rank);
      link.classList.toggle('rn-row-off', folders[at]?.closed === true);
      link.classList.toggle('rn-in-folder', at >= 0);
    }
    headings.set(
      list,
      folders.flatMap((folder, at) => {
        const count = counts[at] as number;
        if (count === 0) return [];
        const element = heading(folder, count);
        element.style.order = String((at - folders.length) * ROOM);
        return [place(element, 'append', list)];
      }),
    );
  };
  const arrangeAll = () => {
    for (const list of headings.keys()) arrange(list);
  };

  const choice = select(
    t('sort'),
    (['name', 'members', 'rank'] as const).map((value) => ({ value, label: t(`communities_${value}`) })),
    sort,
    (value) => {
      sort = value;
      order = places(all, sort);
      arrangeAll();
      void vault.view.update((now) => ({ ...now, communities: value }));
    },
  );
  const edit = button({
    label: t('folders'),
    icon: 'folder',
    size: 'small',
    iconOnly: true,
    onClick: () =>
      editFolders({
        words: words(),
        // By name whatever the list behind is sorted by, because one looks for a name here.
        all: [...all].sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name, role }) => ({ id, name, about: role })),
        picture: (id) => picture(api.thumbnails.get('GroupIcon', id)),
        now: () => filed,
        change,
        watch: (changed, open) => vault.folders.onChange(changed, open),
        signal,
      }),
  });
  // In one column with Requests waiting, which comes below, whichever answer of Roblox is first.
  const bar = h('div', { class: 'rn rn-toolbar rn-communities-sort' }, choice, options.folders && edit);
  stack(place, 'after', search, 'rn-communities-tools', 1, bar);

  search.addEventListener('input', arrangeAll, { signal });
  const waiting = new Set<HTMLElement>();
  each<HTMLAnchorElement>(LINK, (link) => {
    const list = link.parentElement as HTMLElement;
    // Only a column can be put in another order without touching Roblox's elements.
    list.classList.add('rn-column');
    if (waiting.size === 0) {
      queueMicrotask(() => {
        for (const list of waiting) arrange(list);
        waiting.clear();
      });
    }
    waiting.add(list);
    const role = known.get(idOf(link))?.role;
    const line = link.querySelector('.group-list-item-info > :last-child');
    // The same dot as Roblox has in this line. A long one is cut off.
    if (role && line) place(h('span', { class: 'rn-role', title: role }, ` • ${role}`), 'append', line);
  });
  if (options.folders) {
    vault.folders.onChange((next) => {
      if (saving > 0) return;
      filed = next;
      arrangeAll();
    }, signal);
  }
  signal.addEventListener('abort', () => {
    waiting.clear();
    for (const link of document.querySelectorAll<HTMLElement>(LINK)) {
      link.style.order = '';
      link.classList.remove('rn-row-off', 'rn-in-folder');
      link.parentElement?.classList.remove('rn-column');
    }
  });
};
