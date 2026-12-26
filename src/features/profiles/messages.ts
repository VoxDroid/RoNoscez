import type { Message } from '../../api/messages.ts';
import { fill, h, keepIn } from '../../core/dom.ts';
import { day, full, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import { onNavigate } from '../../core/router.ts';
import type { Run } from '../../core/runtime.ts';
import { button, searchBox } from '../../ui/controls.ts';
import { empty, failure, skeleton } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';

/** How many of Roblox's pages of twenty are read at most. */
const PAGES = 50;
const STEP = 50;
/** As much of a message as a line can show at its widest. */
const PREVIEW = 200;
/** Only the inbox is searched. The other tabs of Roblox have their name in the address. */
const ELSEWHERE = /^#!?\/(sent|notifications|archive)\b/i;

interface Found extends Message {
  /** The message without its markup. */
  text: string;
  /** Everything that can be looked for. */
  words: string;
}

/** The text of a message without its markup. Nothing in it runs or is loaded. */
export function plainText(markup: string): string {
  const spaced = markup.replace(/<(br|\/p|\/div|\/li|\/ul)\b[^>]*>/gi, ' $&');
  const text = String(new DOMParser().parseFromString(spaced, 'text/html').body.textContent);
  return text.replace(/\s+/g, ' ').trim();
}

const prepare = (message: Message): Found => {
  const text = plainText(message.body);
  const { subject, sender } = message;
  return { ...message, text, words: `${subject}\n${text}\n${sender.name}\n${sender.displayName}`.toLowerCase() };
};

/**
 * A search in the inbox, beside Roblox's own buttons: by words of the subject
 * or the message, by sender, or only what people wrote. Roblox has none. The
 * messages are read only when somebody looks for something, and are forgotten
 * when the search is cleared.
 */
export const messageSearch: Run<'messageSearch'> = async ({ api, signal, first }) => {
  const main = await first('#container-main');
  let read: Found[] = [];
  /** How many pages were read, and how many there are, once that is known. */
  let pages = 0;
  let total: number | null = null;
  let reading: AbortController | null = null;
  /** Why it stopped. After that, only a press reads on. */
  let problem: unknown = null;
  let query = '';
  let people = false;
  let limit = STEP;
  const searching = () => query !== '' || people;

  const status = h('p', { class: 'rn-note', role: 'status' });
  const list = h('ul', { class: 'rn-messages' });
  const rest = h('div');
  const more = button({
    label: t('showMore'),
    onClick: () => {
      const from = limit;
      limit += STEP;
      render();
      list.querySelectorAll<HTMLElement>('a')[from]?.focus();
    },
  });
  more.classList.add('rn-wide');
  const view = h('div', { class: 'rn rn-message-results' }, status, list, rest, more);

  const rows = new Map<number, HTMLElement>();
  const row = (message: Found): HTMLElement => {
    let made = rows.get(message.id);
    if (made) return made;
    const { sender, subject, created } = message;
    made = h(
      'li',
      {},
      h(
        'a',
        {
          class: message.isRead ? 'rn-message' : 'rn-message rn-unread',
          // Roblox opens the message of this number, as it does from its own list, and marks it as read.
          href: `#!/inbox?conversationId=${message.id}`,
          onClick: (event: MouseEvent) => (event.currentTarget as Element).classList.remove('rn-unread'),
        },
        picture(api.thumbnails.get('AvatarHeadShot', sender.id), 'round'),
        h(
          'span',
          { class: 'rn-message-body' },
          h(
            'span',
            { class: 'rn-message-top' },
            h(
              'span',
              { class: 'rn-message-who' },
              h('strong', {}, sender.displayName || sender.name),
              ' ',
              h('small', {}, `@${sender.name}`),
            ),
            h('small', { title: moment(created) }, day(created)),
          ),
          h('span', { class: 'rn-message-text' }, h('span', {}, subject), ` - ${message.text.slice(0, PREVIEW)}`),
        ),
      ),
    );
    rows.set(message.id, made);
    return made;
  };

  const render = () => {
    const shown = read.filter(
      (message) => (!people || !message.isSystemMessage) && query.split(/\s+/).every((word) => message.words.includes(word)),
    );
    const all = total !== null && pages >= total;
    fill(
      status,
      total !== null && h('span', {}, t('foundOf', full(shown.length), `${full(read.length)}${all ? '' : '+'}`)),
      reading && h('span', {}, ' ', t('searching')),
    );
    keepIn(list, shown.slice(0, limit).map(row));
    more.hidden = shown.length <= limit;
    fill(
      rest,
      problem
        ? failure(problem, () => {
            problem = null;
            void readOn();
          })
        : shown.length === 0 && (reading ? total === null && skeleton(4) : empty(t('nothingMatches'))),
    );
  };

  /** Reads one page after the other, from where it was left. */
  const readOn = async () => {
    const mine = new AbortController();
    reading = mine;
    const scope = AbortSignal.any([signal, mine.signal]);
    render();
    try {
      while (pages < PAGES && (total === null || pages < total)) {
        const answer = await api.messages.inbox(pages, scope);
        // One that arrives while this reads moves the others on, to where they are read again.
        const known = new Set(read.map(({ id }) => id));
        read.push(...answer.collection.filter(({ id }) => !known.has(id)).map(prepare));
        total = answer.totalPages;
        pages++;
        render();
      }
    } catch (error) {
      if (scope.aborted) return;
      problem = error;
    }
    reading = null;
    render();
  };

  const only = h(
    'button',
    {
      type: 'button',
      class: 'rn-chip',
      'aria-pressed': 'false',
      onClick: () => {
        people = !people;
        only.setAttribute('aria-pressed', String(people));
        change();
      },
    },
    t('onlyPeople'),
  );
  const box = searchBox(
    t('searchMessages'),
    (value) => {
      query = value.toLowerCase();
      change();
    },
    250,
  );
  const tools = h('div', { class: 'rn rn-message-search' }, box, only);

  /** What of Roblox's is out of sight while the results stand in its place. */
  const hidden = new Set<Element>();
  const hide = (element: Element, mark: string) => {
    element.setAttribute(mark, '');
    hidden.add(element);
  };
  const restore = () => {
    for (const element of hidden) {
      element.removeAttribute('data-rn-out');
      element.removeAttribute('data-rn-unseen');
    }
    hidden.clear();
  };
  const remove = () => {
    restore();
    tools.remove();
    view.remove();
  };

  /** Puts the search next to Roblox's buttons, and the results in the place of its list. */
  const place = () => {
    const actions = main.querySelector('.private-message-action-buttons');
    // Where one message is open there are no such buttons.
    const toolbar = actions?.closest('[role=tabpanel] > *');
    if (!actions || !toolbar || ELSEWHERE.test(location.hash)) {
      remove();
      return;
    }
    if (tools.parentElement !== actions) actions.append(tools);
    if (!searching()) {
      restore();
      view.remove();
      return;
    }
    if (toolbar.nextElementSibling !== view) toolbar.after(view);
    for (let next = view.nextElementSibling; next; next = next.nextElementSibling) hide(next, 'data-rn-out');
    // Roblox's buttons act on what is ticked in its list, which nobody sees now. They keep their room, so nothing jumps.
    for (let element: Element = tools; element !== toolbar; element = element.parentElement as Element)
      for (const other of (element.parentElement as Element).children) if (other !== element) hide(other, 'data-rn-unseen');
  };

  const change = () => {
    limit = STEP;
    if (!searching()) {
      reading?.abort();
      reading = null;
      problem = null;
      read = [];
      rows.clear();
      pages = 0;
      total = null;
    } else if (!reading && !problem) void readOn();
    else render();
    place();
  };

  const watch = new MutationObserver(place);
  watch.observe(main, { childList: true, subtree: true });
  signal.addEventListener('abort', () => {
    watch.disconnect();
    remove();
  });
  onNavigate(place, signal);
  place();
};
