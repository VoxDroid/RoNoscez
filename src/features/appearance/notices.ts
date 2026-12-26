import type { Notice } from '../../api/notifications.ts';
import { h, keepIn } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { ApiError } from '../../core/http.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';

/** The kinds that there are chips for, with their types on Roblox. Whatever else comes always stays in the list. */
const KINDS = {
  friends: ['FriendRequestAccepted', 'FriendRequestReceived'],
  communities: ['GroupShout'],
  events: ['VirtualEvent', 'VirtualEventRecommendation'],
  experiences: ['ExperienceInvitation', 'GameUpdate'],
};
type Kind = keyof typeof KINDS;
const KIND_OF = new Map(Object.entries(KINDS).flatMap(([kind, types]) => types.map((type) => [type, kind as Kind])));
const names: Record<Kind, () => string> = {
  friends: () => t('friendsLabel'),
  communities: () => t('communitiesLabel'),
  events: () => t('eventsLabel'),
  experiences: () => t('experiences'),
};
/** How many at a time, and how often at most, Roblox is asked for more while somebody scrolls down. */
const PAGE = 20;
const MOST = 10;
/** Roblox loads more when a scroll newly comes this near to the end of its list. */
const NEAR_END = 100;

const plain = (text: string | null) => String(text).replace(/\s+/g, ' ').trim();

/**
 * Which kind a line of the list is. Roblox gives its lines no number, so they
 * are known by their texts. One line can hold several of a kind. Without a
 * match, or with two kinds that fit, nothing is known.
 */
export function kindOf(row: Element, notices: readonly Notice[]): { known: boolean; kind: Kind | null } {
  const texts = new Set([...row.querySelectorAll('p, span, b')].map((element) => plain(element.textContent)));
  const found = new Set(
    notices
      .filter((notice) => notice.texts.length > 0 && notice.texts.every((text) => texts.has(plain(text))))
      .map((notice) => KIND_OF.get(notice.type) ?? null),
  );
  const [kind = null] = found;
  return { known: found.size > 0, kind: found.size === 1 ? kind : null };
}

/**
 * Chips above the list behind the bell, to see only one kind of notification.
 * The list is asked for only when the bell is opened, and nothing in it is
 * marked or removed. Every time it opens, everything is there.
 */
export const noticeFilter: Run<'noticeFilter'> = ({ api, signal, watcher, each }) => {
  const open = (stream: Element) => {
    const notices: Notice[] = [];
    let chosen: Kind | null = null;
    let pages = 0;
    let ended = false;
    let reading = false;
    /** The most lines that there were when more was asked for. */
    let most = 0;
    /** How many lines there were when Roblox was last made to load older ones, and how often it was. */
    let older = 0;
    let nudged = 0;
    const chips = h('div', { class: 'rn rn-chips rn-notice-chips', role: 'group', 'aria-label': t('filter') });
    const made = new Map<Kind | null, HTMLButtonElement>();
    const chip = (kind: Kind | null, count: number): HTMLButtonElement => {
      const button =
        made.get(kind) ??
        h(
          'button',
          {
            type: 'button',
            class: 'rn-chip',
            onClick: () => {
              chosen = kind;
              older = 0;
              draw();
            },
          },
          kind ? names[kind]() : t('show_all'),
          kind && h('small'),
        );
      made.set(kind, button);
      button.setAttribute('aria-pressed', String(chosen === kind));
      // The same text again would be a change to the page, and this looks at every change.
      const small = button.querySelector('small');
      if (small && small.textContent !== full(count)) small.textContent = full(count);
      return button;
    };

    const read = async (count: number) => {
      reading = true;
      try {
        for (let turn = 0; turn < count && !ended; turn++) {
          const found = await api.notifications.recent(pages++ * PAGE, signal);
          notices.push(...found);
          ended = found.length === 0 || pages === MOST;
        }
      } catch (error) {
        // Without an answer, the list stays as Roblox has it.
        if (!(error instanceof ApiError) && !signal.aborted) throw error;
        ended = true;
      }
      reading = false;
      if (!signal.aborted) draw();
    };

    /**
     * Roblox loads older notifications only when somebody comes near the end of its list, and a list with two lines
     * left cannot be scrolled. So it is told that the whole list is there, and then the short one, which looks like
     * coming to its end. All of that happens before anything is painted.
     */
    const loadOlder = (scroller: Element, rows: readonly Element[]) => {
      const left = rows.filter((row) => row.classList.contains('rn-filtered'));
      for (const row of left) row.classList.remove('rn-filtered');
      scroller.dispatchEvent(new Event('scroll'));
      for (const row of left) row.classList.add('rn-filtered');
      scroller.dispatchEvent(new Event('scroll'));
    };

    const draw = () => {
      const list = stream.querySelector('.notification-stream-scroll > ul');
      if (!list) return;
      const rows = [...list.children];
      const found = rows.map((row) => kindOf(row, notices));
      // Roblox has shown more than was read here.
      if (!reading && !ended && rows.length > most && found.some(({ known }) => !known)) {
        most = rows.length;
        void read(1);
      }
      const counts = (kind: Kind) => found.filter((one) => one.kind === kind).length;
      const present = (Object.keys(KINDS) as Kind[]).filter(counts);
      if (chosen && !present.includes(chosen)) chosen = null;
      rows.forEach((row, index) => {
        const kind = found[index]?.kind;
        row.classList.toggle('rn-filtered', chosen !== null && Boolean(kind) && kind !== chosen);
      });
      if (present.length === 0) {
        chips.remove();
        return;
      }
      keepIn(chips, [chip(null, 0), ...present.map((kind) => chip(kind, counts(kind)))]);
      if (chips.nextElementSibling !== list) list.before(chips);
      const scroller = list.parentElement as HTMLElement;
      // A list that can be scrolled by less than that is near its end wherever it is, so no scroll there is news to
      // Roblox. Not while the list is hidden, when it has no size at all.
      const short = scroller.clientHeight > 0 && scroller.scrollHeight - scroller.clientHeight <= NEAR_END;
      // Until there is enough to scroll or no more lines come, and no further than anything is read here.
      if (chosen && short && rows.length > older && nudged < MOST) {
        older = rows.length;
        nudged++;
        loadOlder(scroller, rows);
      }
    };

    const watch = new MutationObserver(draw);
    watch.observe(stream, { childList: true, subtree: true, characterData: true });
    const end = () => {
      watch.disconnect();
      chips.remove();
      for (const row of stream.querySelectorAll('.rn-filtered')) row.classList.remove('rn-filtered');
    };
    signal.addEventListener('abort', end);
    watcher.leaving(stream, signal, () => {
      signal.removeEventListener('abort', end);
      watch.disconnect();
    });
    // What Roblox itself asks for when the list opens.
    return read(2);
  };
  each('.notification-stream-base', open);
};
