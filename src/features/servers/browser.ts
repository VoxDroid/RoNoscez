import type { Server } from '../../api/servers.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, full, moment } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import { serverLink } from '../../core/join.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { isOtherServers } from '../../core/words.ts';
import { button, select } from '../../ui/controls.ts';
import { empty, failure, loadInto, panel, pill } from '../../ui/layout.ts';
import { copyText } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { experienceMeta } from '../experiences/meta.ts';
import { byPing, nearest, type Prefer, room, SLOW_FPS } from './pick.ts';
import { joinAndRemember } from './remember.ts';

/** As many as Roblox shows in its own list, and one more. */
const MOST_FACES = 6;

const STEP = 12;

export function pingLevel(ping: number): 'good' | 'fair' | 'poor' {
  return ping < 90 ? 'good' : ping < 180 ? 'fair' : 'poor';
}

export const serverBrowser: Run<'serverBrowser'> = async (context) => {
  const { api, vault, options, signal, place, first, each } = context;
  const { placeId, placeName } = await experienceMeta(context);
  const tab = await first('#game-instances');
  const { root, body, actions, detail } = panel(t('serverBrowser'), 'servers');
  // The newer layout has no names to go by, only its heading.
  each('#game-instances .flex.flex-col.gap-large', (section) => {
    const heading = section.querySelector('h3');
    if (heading && isOtherServers(heading.textContent)) section.classList.add('rn-other-servers');
  });
  let sort: Prefer = options.sort;
  let needed = 1;

  const actionsFor = (serverId: string) => [
    button({
      label: t('copyServerLink'),
      icon: 'link',
      kind: 'quiet',
      size: 'small',
      iconOnly: true,
      onClick: () => void copyText(serverLink(placeId, serverId)),
    }),
    button({
      label: t('join'),
      icon: 'play',
      size: 'small',
      onClick: () => void joinAndRemember(vault, { placeId, serverId, name: placeName }, options.remember),
    }),
  ];

  /** Friends come first, with their name and profile. The others are only a face, and there is room for a few. */
  const faces = ({ players, playerTokens }: Server) => {
    const known = new Set(players.map((player) => player.playerToken));
    const more = players.length - MOST_FACES;
    return [
      ...players
        .slice(0, MOST_FACES)
        .map((player) =>
          h(
            'a',
            { href: `/users/${player.id}/profile`, title: player.displayName, 'aria-label': player.displayName },
            picture(api.thumbnails.get('AvatarHeadShot', player.id), 'round'),
          ),
        ),
      ...playerTokens
        .filter((token) => !known.has(token))
        .slice(0, Math.max(0, MOST_FACES - players.length))
        .map((token) => h('span', { title: t('unnamedPlayer') }, picture(api.thumbnails.player(token), 'round'))),
      ...(more > 0
        ? [
            h(
              'small',
              {
                title: players
                  .slice(MOST_FACES)
                  .map((player) => player.displayName)
                  .join('\n'),
              },
              `+${full(more)}`,
            ),
          ]
        : []),
    ];
  };

  const row = (server: Server) => {
    const inside = faces(server);
    return h(
      'li',
      {},
      h(
        'article',
        { class: 'rn-row' },
        h(
          'div',
          { class: 'rn-row-text' },
          h('strong', {}, t('playersOf', full(server.playing), full(server.maxPlayers))),
          inside.length > 0 && h('div', { class: 'rn-inside' }, inside),
          h('meter', { min: 0, max: server.maxPlayers, value: server.playing, 'aria-hidden': 'true' }),
        ),
        h(
          'div',
          { class: 'rn-tags' },
          server.friendCount > 0 && pill(plural('friendsHere', server.friendCount), 'users'),
          server.fps !== null &&
            server.fps < SLOW_FPS &&
            pill(t('slowServer'), 'warning', t('slowServerHint', full(Math.round(server.fps)))),
          server.ping !== null &&
            h('span', { class: `rn-pill rn-ping-${pingLevel(server.ping)}`, title: t('pingHint') }, t('ping', full(server.ping))),
        ),
        ...actionsFor(server.id),
      ),
    );
  };

  const recent = h('div', { class: 'rn-recent' });
  const drawRecent = async () => {
    const mine = (await vault.servers.get()).filter((entry) => entry.placeId === placeId).slice(0, 3);
    fill(
      recent,
      mine.length > 0 && [
        h('h3', {}, t('recentServers')),
        h(
          'ul',
          { class: 'rn-rows' },
          mine.map((entry) =>
            h(
              'li',
              {},
              h(
                'article',
                { class: 'rn-row' },
                h('div', { class: 'rn-row-text' }, h('strong', { title: moment(entry.at) }, t('joinedAgo', ago(entry.at)))),
                ...actionsFor(entry.serverId),
              ),
            ),
          ),
        ),
        h('h3', {}, t('allServers')),
      ],
    );
  };
  if (options.remember) {
    await drawRecent();
    vault.servers.onChange(() => void drawRecent(), signal);
  }

  const list = h('div');
  const show = () => {
    const known = new Map<string, Server>();
    /** Where the next servers come from, or null at the end of the list. */
    let rest: { cursor: string | null } | null = { cursor: null };
    let closest = false;
    let shown = 0;
    const rows = h('ul', { class: 'rn-rows rn-two' });
    const note = h('div');
    const more = button({ label: t('showMore'), onClick: () => void grow() });
    more.classList.add('rn-wide');
    // What it said about the last order is not true of the one that is on its way.
    detail.textContent = '';

    const add = (servers: readonly Server[]) => {
      for (const server of servers) if (!known.has(server.id)) known.set(server.id, server);
    };
    const next = async (from: { cursor: string | null }) => {
      const page = await api.servers.list(placeId, sort === 'fewest' ? 'fewest' : 'most', from.cursor, signal);
      add(sort === 'ping' ? byPing(page.data) : page.data);
      rest = page.next ? { cursor: page.next } : null;
    };
    const fitting = () => [...known.values()].filter((server) => room(server) >= needed);
    const grow = async () => {
      more.disabled = true;
      fill(note);
      try {
        // Few servers may have enough room, so look a little further ahead.
        for (let page = 0; page < 3 && rest && fitting().length < shown + STEP; page++) await next(rest);
      } catch (error) {
        if (!signal.aborted)
          fill(
            note,
            failure(error, () => void grow()),
          );
      }
      const fresh = fitting().slice(shown, shown + STEP);
      shown += fresh.length;
      rows.append(...fresh.map(row));
      if (fresh.length === 0 && rest && !note.hasChildNodes()) fill(note, empty(t('noRoomSoFar', full(known.size)), 'server'));
      more.disabled = false;
      more.hidden = shown >= fitting().length && !rest;
    };

    return loadInto({
      into: list,
      signal,
      load: async () => {
        // Also runs again behind "Try again", so it starts from nothing.
        known.clear();
        rest = { cursor: null };
        try {
          if (sort === 'ping') add(await nearest(api, placeId, signal));
          closest = known.size > 0;
          if (!closest) await next(rest);
        } catch (error) {
          // Better Roblox's list than none.
          root.classList.remove('rn-instead');
          throw error;
        }
        root.classList.add('rn-instead');
        await grow();
      },
      show: () => {
        detail.textContent = sort === 'ping' ? t(closest ? 'closestFirst' : 'bestPingFirst') : '';
        return shown > 0 || note.hasChildNodes() ? [rows, note, more] : empty(t('noServers'), 'server');
      },
    });
  };

  const sorts = (['ping', 'fewest', 'most'] as const).map((value) => ({ value, label: t(`prefer_${value}`) }));
  const rooms = ['1', '2', '3', '5', '10'].map((value) => ({ value, label: plural('roomFor', Number(value)) }));
  actions.append(
    select(t('room'), rooms, '1', (value) => {
      needed = Number(value);
      void show();
    }),
    select(t('sort'), sorts, sort, (value) => {
      sort = value;
      void show();
    }),
    button({
      label: t('refresh'),
      icon: 'refresh',
      kind: 'quiet',
      size: 'small',
      iconOnly: true,
      onClick: () => {
        api.forget('https://games.roblox.com/');
        void show();
      },
    }),
  );
  body.append(recent, list);
  // In the place of Roblox's own list: after the private servers and the ones with friends.
  root.classList.add('rn-instead');
  place(root, 'end', tab);
  await whenVisible(root, signal);
  await show();
};
