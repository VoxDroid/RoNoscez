import type { ThumbnailKind } from '../../api/thumbnails.ts';
import { currentUser, type Person } from '../../api/users.ts';
import { fill, focusAfter, focusBefore, h } from '../../core/dom.ts';
import { NOTHING, unwantedNow, wantedBy } from '../../core/hiding.ts';
import { plural, t } from '../../core/i18n.ts';
import { onNavigate } from '../../core/router.ts';
import type { Context, Run } from '../../core/runtime.ts';
import { openSettings } from '../../core/settings-page.ts';
import { type IconName, icon } from '../../ui/icons.ts';
import { closeOnBackdrop, showModal } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';

export interface Result {
  title: string;
  detail: string;
  /** A picture of it, or an icon when there is none. */
  picture?: [kind: ThumbnailKind, id: number];
  icon: IconName;
  href: string;
  /** Does something other than following the address. */
  run?: () => void;
}

interface Group {
  name: string;
  results: Result[];
}

/** Places on Roblox that are worth a shortcut. */
export function pages(user: number | null): Result[] {
  const list: [title: string, href: string, icon: IconName][] = [
    [t('page_home'), '/home', 'home'],
    [t('page_charts'), '/charts', 'signal'],
    [t('page_marketplace'), '/catalog', 'bag'],
    [t('page_communities'), '/communities', 'users'],
  ];
  if (user) {
    list.push(
      [t('page_profile'), `/users/${user}/profile`, 'users'],
      [t('page_friends'), '/users/friends', 'users'],
      [t('page_avatar'), '/my/avatar', 'badge'],
      [t('page_inventory'), `/users/${user}/inventory`, 'bag'],
      [t('page_trades'), '/trades', 'refresh'],
      [t('page_transactions'), '/transactions', 'coin'],
      [t('page_messages'), '/my/messages', 'note'],
      [t('page_settings'), '/my/account', 'check'],
    );
  }
  return [
    ...list.map(([title, href, name]) => ({ title, href, icon: name, detail: '' })),
    { title: t('page_ronoscez'), detail: '', icon: 'mark', href: '#', run: openSettings },
  ];
}

/** All words have to appear, in any order. */
export function matches(text: string, title: string): boolean {
  const target = title.toLowerCase();
  return text
    .toLowerCase()
    .split(/\s+/)
    .every((word) => target.includes(word));
}

const personResult = ({ id, name, displayName }: Person): Result => ({
  title: displayName,
  detail: `@${name}`,
  icon: 'users',
  picture: ['AvatarHeadShot', id],
  href: `/users/${id}/profile`,
});

const DELAY = 160;
const SESSION = crypto.randomUUID();

/** Everything that is known without asking Roblox. */
async function local(context: Context<'palette'>, text: string): Promise<Group[]> {
  // What is switched off does not come up here either.
  const pinned = context.isOn('pins') ? await context.vault.pins.get() : [];
  const items = context.isOn('recentItems') ? await context.vault.items.get() : [];
  const experiences = pinned.map(
    (pin): Result => ({
      // Before 0.4.0, some were saved without a name.
      title: pin.name || t('noteOn_experience', String(pin.placeId)),
      detail: '',
      icon: 'pinned',
      picture: ['GameIcon', pin.universeId],
      href: `/games/${pin.placeId}/experience`,
    }),
  );
  const seen = items.map(
    (item): Result => ({
      title: item.name,
      detail: '',
      icon: 'bag',
      picture: [item.type === 'Asset' ? 'Asset' : 'BundleThumbnail', item.id],
      href: `/${item.type === 'Asset' ? 'catalog' : 'bundles'}/${item.id}/item`,
    }),
  );
  const fits = (result: Result) => matches(text, result.title);
  return [
    { name: t('pinnedExperiences'), results: experiences.filter(fits).slice(0, 5) },
    { name: t('pages'), results: pages(currentUser()).filter(fits) },
    { name: t('recentItems'), results: text ? seen.filter(fits).slice(0, 5) : [] },
  ];
}

/** Your friends by name. Read once for as long as the page is open, and only when somebody searches. */
function friendsOf({ api }: Context<'palette'>): () => Promise<Person[]> {
  let known: Promise<Person[]> | null = null;
  return () => {
    const me = currentUser();
    if (!me) return Promise.resolve([]);
    known ??= api.users.friends(me).then((ids) => api.users.people(ids));
    // When Roblox was busy, the next search asks again.
    known.catch(() => (known = null));
    return known;
  };
}

/** What Roblox finds. A part that fails is left out; the others still show. */
async function remote(
  { api, vault, isOn }: Context<'palette'>,
  friends: () => Promise<Person[]>,
  text: string,
  signal: AbortSignal,
): Promise<{ groups: Group[]; failed: boolean }> {
  const wanted = wantedBy(isOn('hiddenExperiences') ? await unwantedNow(vault) : NOTHING);
  const answers = await Promise.allSettled([
    api.search.experiences(text, SESSION, signal),
    /^\w{3,20}$/.test(text) ? api.search.user(text, signal) : null,
    api.search.communities(text, signal),
    api.search.items(text, signal),
    friends(),
  ]);
  const [games, user, groups, items, all] = answers;
  const value = <T>(result: PromiseSettledResult<T>) => (result.status === 'fulfilled' ? result.value : null);
  const person = value(user);
  const fits = ({ displayName, name }: Person) => matches(text, `${displayName} @${name}`);
  const known = (value(all) ?? []).filter(fits).slice(0, 5);
  const found: Group[] = [
    { name: t('friends'), results: known.map(personResult) },
    {
      name: t('experiences'),
      results: (value(games) ?? [])
        .filter(({ rootPlaceId: placeId, name }) => wanted({ placeId, name }))
        .slice(0, 6)
        .map((game) => ({
          title: game.name,
          detail: plural('peoplePlaying', game.playerCount),
          icon: 'play',
          picture: ['GameIcon', game.universeId],
          href: `/games/${game.rootPlaceId}/experience`,
        })),
    },
    {
      name: t('people'),
      results: person && !known.some(({ id }) => id === person.id) ? [personResult(person)] : [],
    },
    {
      name: t('page_marketplace'),
      results: (value(items) ?? []).slice(0, 4).map(({ id, itemType, name, creatorName }) => ({
        title: name,
        detail: creatorName && t('by', creatorName),
        icon: 'bag',
        picture: [itemType === 'Asset' ? 'Asset' : 'BundleThumbnail', id],
        href: `/${itemType === 'Asset' ? 'catalog' : 'bundles'}/${id}/item`,
      })),
    },
    {
      name: t('page_communities'),
      results: (value(groups) ?? []).slice(0, 4).map((group) => ({
        title: group.name,
        detail: plural('members', group.memberCount),
        icon: 'users',
        picture: ['GroupIcon', group.id],
        href: `/communities/${group.id}/community`,
      })),
    },
  ];
  return { groups: found, failed: answers.some((answer) => answer.status === 'rejected') };
}

export const palette: Run<'palette'> = (context) => {
  const { signal } = context;
  const friends = friendsOf(context);
  let dialog: HTMLDialogElement | null = null;

  const open = () => {
    const list = h('div', { class: 'rn-palette-list', role: 'listbox', id: 'rn-palette-list', 'aria-label': t('results') });
    const status = h('p', { class: 'rn-palette-note', role: 'status' });
    let options: HTMLAnchorElement[] = [];
    /** What each option does, for the ones that are not links. */
    let actions: Result['run'][] = [];
    let active = 0;
    let search = new AbortController();
    let timer = 0;

    const run = (action: () => void) => {
      dialog?.close();
      action();
    };
    const mark = (index: number) => {
      options[active]?.setAttribute('aria-selected', 'false');
      active = options.length > 0 ? (index + options.length) % options.length : 0;
      const option = options[active];
      option?.setAttribute('aria-selected', 'true');
      option?.scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', option?.id ?? '');
    };
    const draw = (groups: Group[], note: string) => {
      options = [];
      actions = [];
      const parts = groups
        .filter((group) => group.results.length > 0)
        .map((group) =>
          h(
            'div',
            { role: 'group', 'aria-label': group.name },
            h('h3', { 'aria-hidden': 'true' }, group.name),
            group.results.map((result) => {
              const option = h(
                'a',
                {
                  role: 'option',
                  id: `rn-option-${options.length}`,
                  href: result.href,
                  tabindex: -1,
                  'aria-selected': 'false',
                  onClick: (event: MouseEvent) => {
                    if (!result.run) return;
                    event.preventDefault();
                    run(result.run);
                  },
                },
                result.picture
                  ? picture(
                      context.api.thumbnails.get(...result.picture),
                      result.picture[0] === 'AvatarHeadShot' ? 'round' : 'square',
                    )
                  : icon(result.icon),
                h('span', { title: result.title }, result.title),
                h('small', {}, result.detail),
              );
              options.push(option);
              actions.push(result.run);
              return option;
            }),
          ),
        );
      fill(list, parts);
      // The first one is chosen by itself. Streamer mode uncovers only what somebody went to with the arrow keys.
      list.removeAttribute('data-arrowed');
      status.textContent = note;
      mark(0);
    };
    const update = async () => {
      search.abort();
      search = new AbortController();
      const { signal: mine } = search;
      const text = input.value.trim();
      const known = await local(context, text);
      if (mine.aborted) return;
      if (text.length < 2) return draw(known, '');
      draw(known, t('searching'));
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const found = await remote(context, friends, text, mine);
        if (mine.aborted) return;
        const kept = active;
        const groups = [...known, ...found.groups];
        const nothing = groups.every((group) => group.results.length === 0);
        draw(groups, nothing ? (found.failed ? t('error_server') : t('noResults', text)) : '');
        mark(kept);
      }, DELAY) as unknown as number;
    };

    const input = h('input', {
      type: 'text',
      role: 'combobox',
      placeholder: t('paletteHint'),
      'aria-label': t('paletteHint'),
      'aria-controls': 'rn-palette-list',
      'aria-expanded': 'true',
      autocomplete: 'off',
      spellcheck: 'false',
      onInput: () => void update(),
      onKeydown: (event: KeyboardEvent) => {
        // While a word is being composed, as in Japanese, these keys belong to the keyboard.
        if (event.isComposing) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          list.setAttribute('data-arrowed', '');
          mark(active + (event.key === 'ArrowDown' ? 1 : -1));
        } else if (event.key === 'Enter') {
          const action = actions[active];
          if (action) run(action);
          else options[active]?.click();
        } else return;
        event.preventDefault();
      },
    });
    dialog = h(
      'dialog',
      { class: 'rn rn-palette', 'aria-label': t('palette') },
      h('label', {}, icon('search'), input),
      list,
      status,
    );
    dialog.addEventListener('close', () => {
      search.abort();
      clearTimeout(timer);
      dialog = null;
    });
    closeOnBackdrop(dialog);
    showModal(dialog, signal);
    input.focus();
    void update();
  };

  // Roblox's own search holds on to the Tab key, also while it is empty. Without a mouse, nobody would get past it.
  document.addEventListener(
    'keydown',
    (event) => {
      const { target } = event;
      if (event.key !== 'Tab' || event.defaultPrevented || !(target instanceof HTMLInputElement)) return;
      if (target.id !== 'navbar-search-input' || target.value) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.shiftKey) focusBefore(target);
      else focusAfter(target);
    },
    { signal, capture: true },
  );
  // Roblox goes from Home to Charts without loading a new page, and the window would stay on top of it.
  onNavigate(() => dialog?.close(), signal);
  document.addEventListener(
    'keydown',
    (event) => {
      // The window shows pins and items, so a script in the page must not be able to open it.
      if (
        !event.isTrusted ||
        event.key?.toLowerCase() !== 'k' ||
        !(event.ctrlKey || event.metaKey) ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      if (dialog) dialog.close();
      else open();
    },
    { signal, capture: true },
  );
};
