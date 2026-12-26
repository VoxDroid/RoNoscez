import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, moment } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { t } from '../../core/i18n.ts';
import { EVERY, isOnline, look, type Seen, type Sighting, sighting } from '../../core/online.ts';
import type { Run } from '../../core/runtime.ts';
import { eye, type Open } from '../../ui/eye.ts';
import { shelf } from '../../ui/shelf.ts';

const DAY = 24 * 60 * 60_000;

/** The eye is open for who is there, and closes a day after they left. */
export function openness(person: Sighting | undefined, now: boolean): Open {
  if (now) return 2;
  return person && Date.now() - person.at < DAY ? 1 : 0;
}

/** When your friends were last online: on their profile, in your friends list and on Home. */
export const lastOnline: Run<'lastOnline'> = async ({ api, vault, page, signal, each, follow, place, first }) => {
  await first('body');
  const me = currentUser();
  if (!me) return;
  let seen: Seen = await vault.seen.get();
  if (signal.aborted) return;
  const drawings = new Set<() => void>();
  vault.seen.onChange((next) => {
    seen = next;
    for (const draw of drawings) draw();
  }, signal);

  /** Nobody asked for these answers, so when Roblox is busy nothing is said about it. */
  const quietly = (error: unknown) => {
    if (!signal.aborted && !(error instanceof ApiError)) throw error;
  };
  const check = () => look(api, vault, me, signal).catch(quietly);
  const timer = setInterval(check, EVERY);
  signal.addEventListener('abort', () => clearInterval(timer));

  const hint = (person: Sighting | undefined) => {
    if (!person) return t('notSeenHint');
    return person.game ? `${moment(person.at)}\n${t('lastPlaying', person.game)}` : moment(person.at);
  };

  /** A short time in the lists, for people who are not there right now. */
  const tag = (id: number, here: AbortSignal, room: Element, separator: string) => {
    const text = h('span', { class: 'rn rn-last-online' });
    const remove = place(text, 'append', room);
    const draw = () => {
      const person = sighting(seen, me, id);
      const gone = person && !isOnline(seen, person, Date.now());
      text.textContent = gone ? separator + ago(person.at) : '';
      text.title = gone ? hint(person) : '';
    };
    drawings.add(draw);
    here.addEventListener('abort', () => {
      drawings.delete(draw);
      remove();
    });
    draw();
  };
  each('li.avatar-card', (card) => {
    follow(card, (id, here) => {
      const last = [...card.querySelectorAll('.avatar-card-caption .avatar-card-label')].at(-1);
      if (last) tag(id, here, last, ' · ');
    });
  });
  each('.friends-carousel-tile [data-testid="friends-carousel-tile-labels"]', (labels) => {
    follow(labels.parentElement as Element, (id, here) => tag(id, here, labels, ''));
  });

  const profile = async () => {
    if (page.kind !== 'profile' || page.id === me) return;
    const { id } = page;
    const header = await first('.user-profile-header');
    if (!sighting(seen, me, id) && !(await api.users.isFriend(me, id, signal).catch(quietly))) return;
    const slot = h('span', { class: 'rn-slot' });
    shelf(place, header, slot);
    const draw = () => {
      const person = sighting(seen, me, id);
      const now = person !== undefined && isOnline(seen, person, Date.now());
      const text = now ? t('onlineNow') : person ? t('lastOnline', ago(person.at)) : t('notSeen');
      fill(slot, h('span', { class: 'rn-pill rn-seen', title: hint(person) }, eye(openness(person, now), 20), text));
    };
    drawings.add(draw);
    draw();
  };
  await Promise.all([check(), profile()]);
};
