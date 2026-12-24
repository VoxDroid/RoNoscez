import type { Server } from '../../api/servers.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, full, moment } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import { serverLink } from '../../core/join.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { button, select } from '../../ui/controls.ts';
import { empty, failure, loadInto, panel, pill } from '../../ui/layout.ts';
import { copyText } from '../../ui/overlays.ts';
import { experienceMeta } from '../experiences/meta.ts';
import { type Prefer, room, SLOW_FPS, wellConnected } from './pick.ts';
import { joinAndRemember } from './remember.ts';

const STEP = 12;

export function pingLevel(ping: number): 'good' | 'fair' | 'poor' {
  return ping < 90 ? 'good' : ping < 180 ? 'fair' : 'poor';
}

export const serverBrowser: Run<'serverBrowser'> = async (context) => {
  const { api, vault, options, signal, place, first } = context;
  const { placeId, placeName } = await experienceMeta(context);
  const tab = await first('#game-instances');
  const { root, body, actions, detail } = panel(t('serverBrowser'), 'servers');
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

  const row = (server: Server) =>
    h(
      'li',
      {},
      h(
        'article',
        { class: 'rn-row' },
        h(
          'div',
          { class: 'rn-row-text' },
          h('strong', {}, t('playersOf', full(server.playing), full(server.maxPlayers))),
          h('meter', { min: 0, max: server.maxPlayers, value: server.playing, 'aria-hidden': 'true' }),
        ),
        server.friendCount > 0 && pill(plural('friendsHere', server.friendCount), 'users'),
        server.ping !== null &&
          h('span', { class: `rn-pill rn-ping-${pingLevel(server.ping)}`, title: t('pingHint') }, t('ping', full(server.ping))),
        server.fps !== null &&
          server.fps < SLOW_FPS &&
          pill(t('slowServer'), 'warning', t('slowServerHint', full(Math.round(server.fps)))),
        ...actionsFor(server.id),
      ),
    );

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
    const known: Server[] = [];
    let cursor: string | null = null;
    let shown = 0;
    const rows = h('ul', { class: 'rn-rows rn-two' });
    const note = h('div');
    const more = button({ label: t('showMore'), onClick: () => void grow() });
    more.classList.add('rn-wide');

    const next = async () => {
      if (sort === 'ping') known.push(...(await wellConnected(api, placeId, signal)));
      else {
        const page = await api.servers.list(placeId, sort, cursor, signal);
        const seen = new Set(known.map((server) => server.id));
        known.push(...page.data.filter((server) => !seen.has(server.id)));
        cursor = page.next;
      }
    };
    const fitting = () => known.filter((server) => room(server) >= needed);
    const grow = async () => {
      more.disabled = true;
      try {
        // Few servers may have enough room, so look a little further ahead.
        for (let page = 0; page < 3 && cursor && fitting().length < shown + STEP; page++) await next();
        fill(note);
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
      more.disabled = false;
      more.hidden = shown >= fitting().length && !cursor;
    };

    return loadInto({
      into: list,
      signal,
      load: async () => {
        known.length = 0;
        await next();
        await grow();
      },
      show: () => {
        detail.textContent = sort === 'ping' ? t('bestFirst') : '';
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
      iconOnly: true,
      onClick: () => {
        api.forget('https://games.roblox.com/');
        void show();
      },
    }),
  );
  body.append(recent, list);
  place(root, 'prepend', tab);
  await whenVisible(root, signal);
  await show();
};
