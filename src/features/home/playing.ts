import type { Api } from '../../api/index.ts';
import { currentUser, type Person, type Presence } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { type Named, NOTHING, unwanted, wantedBy } from '../../core/hiding.ts';
import { plural, t } from '../../core/i18n.ts';
import { EVERY, isOnline, type Present, type Seen } from '../../core/online.ts';
import type { Run } from '../../core/runtime.ts';
import { moreList, panel } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';
import { HOME_ANCHOR, homePanel } from './panels.ts';

const FACES = 3;
/** How long Play waits to hear where the friends are. The browser still lets a press start Roblox after this. */
const SOON = 3000;

export interface Playing {
  placeId: number;
  game: string;
  friends: number[];
}

/** The experiences that friends are in, the ones with the most friends first. */
export function gather(present: readonly Present[], wanted: (entry: Named) => boolean = wantedBy(NOTHING)): Playing[] {
  const places = new Map<number, Playing>();
  for (const { id, game, placeId } of present) {
    if (!game || !placeId || !wanted({ placeId, name: game })) continue;
    const place = places.get(placeId) ?? { placeId, game, friends: [] };
    place.friends.push(id);
    places.set(placeId, place);
  }
  return [...places.values()].sort((a, b) => b.friends.length - a.friends.length || a.game.localeCompare(b.game));
}

/** Who is there according to what _Last online_ wrote down a moment ago, or null when it did not. */
function noted(seen: Seen, me: number): Present[] | null {
  const now = Date.now();
  if (seen.userId !== me || now - seen.at >= EVERY) return null;
  return Object.entries(seen.people).flatMap(([key, person]) => {
    const [account, friend] = key.split(':').map(Number);
    return account === me && friend && isOnline(seen, person, now) ? [{ ...person, id: friend }] : [];
  });
}

/** Who a tile of this row is about. */
export const friendsOn = new WeakMap<Element, readonly number[]>();

/**
 * The server where most of these friends are right now, as long as they are still in this experience. It is asked for
 * at the moment of the press: what was written down a moment ago has no server, and friends move on.
 */
export async function serverOf(api: Pick<Api, 'users'>, friends: readonly number[], placeId: number, signal: AbortSignal) {
  // Without an answer, Play starts the experience as it always does.
  const soon = AbortSignal.any([signal, AbortSignal.timeout(SOON)]);
  const all = await api.users.presences(friends, soon).catch((): Presence[] => []);
  const there = all.filter((one) => one.userPresenceType === 2 && one.rootPlaceId === placeId && one.gameId);
  const count = ({ gameId }: Presence) => there.filter((other) => other.gameId === gameId).length;
  const [most] = there.sort((a, b) => count(b) - count(a));
  return most ? { placeId: most.placeId ?? placeId, serverId: most.gameId } : null;
}

/** A row on Home with what your friends are playing right now. */
export const friendsPlaying: Run<'friendsPlaying'> = async ({ api, vault, isOn, signal, place, first }) => {
  const anchor = await first(HOME_ANCHOR);
  const me = currentUser();
  if (!me) return;
  const { root, body } = panel(t('friendsPlaying'), 'friends-playing');
  root.hidden = true;

  const icon = async (placeId: number) => {
    const universe = await api.experiences.ofPlace(placeId, signal);
    return universe === null ? null : api.thumbnails.get('GameIcon', universe);
  };
  const tile = ({ placeId, game, friends }: Playing, names: Map<number, Person>) => {
    const people = friends.map((friend) => names.get(friend)?.displayName).filter(Boolean);
    const link = h(
      'a',
      { class: 'rn-tile', href: `/games/${placeId}/experience`, title: game },
      picture(icon(placeId)),
      h('span', { class: 'rn-tile-name' }, game),
      h(
        'span',
        { class: 'rn-tile-numbers rn-faces' },
        friends.slice(0, FACES).map((friend) => picture(api.thumbnails.get('AvatarHeadShot', friend), 'round')),
        // The names are in the hint of the text that streamer mode covers, and not in that of the whole tile.
        h('span', { title: people.join(', ') }, people.length === 1 ? people : plural('friendsHere', friends.length)),
      ),
    );
    friendsOn.set(link, friends);
    return link;
  };

  let shown = '[]';
  let latest: readonly Present[] = [];
  let wanted = wantedBy(NOTHING);
  const draw = async (present: readonly Present[]) => {
    latest = present;
    const playing = gather(present, wanted);
    const now = JSON.stringify(playing);
    // The same friends in the same places, so there is nothing to disturb.
    if (now === shown) return;
    shown = now;
    const names = await api.users.people(
      playing.flatMap(({ friends }) => friends),
      signal,
    );
    if (shown !== now) return;
    const known = new Map(names.map((person) => [person.id, person]));
    root.hidden = playing.length === 0;
    fill(
      body,
      moreList(playing, (entry) => tile(entry, known), 12, 'rn-tiles'),
    );
  };

  const rules = await unwanted(
    vault,
    () => isOn('hiddenExperiences'),
    signal,
    (next) => {
      wanted = wantedBy(next);
      void draw(latest).catch(() => undefined);
    },
  );
  wanted = wantedBy(rules);
  const seen = noted(await vault.seen.get(), me);
  homePanel(place, anchor, 'friends', root);
  // Later on, this follows what "Last online" finds out, and asks nothing itself.
  vault.seen.onChange((next) => {
    const present = noted(next, me);
    if (present) void draw(present).catch(() => undefined);
  }, signal);
  await draw(seen ?? (await api.users.online(me, signal)));
};
