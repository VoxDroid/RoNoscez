import { describe, expect, it, vi } from 'vitest';
import { AWAY } from '../../../../src/core/watch.ts';
import { kindOf } from '../../../../src/features/appearance/notices.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const RECENT = 'notifications /v2/stream-notifications/get-recent';
const pause = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

/** A notification as Roblox answers: the texts are those of the state that it is in. */
const notice = (notificationType: string, title: string | null, label: string | null) => ({
  id: title,
  content: {
    notificationType,
    currentState: 'now',
    states: {
      now: { visualItems: { textBody: [{ title: title && { text: title }, label: label && { text: label } }] } },
      later: { visualItems: { textBody: [{ title: { text: 'Gone' } }] } },
    },
  },
});
const NOTICES = [
  notice('VirtualEventRecommendation', 'Winter party', 'Snow and more'),
  notice('VirtualEvent', 'It starts', 'Race day'),
  notice('GroupShout', 'Builders', 'New shout'),
  notice('FriendRequestAccepted', null, 'Sam accepted your request'),
  notice('GameUpdate', 'Tower', 'A new floor'),
  notice('RobuxTransferReceived', 'Robux', 'You got some'),
];

/** A card as Roblox draws it: a title, which can be missing, and a line. */
const card = (title: string | null, label: string) =>
  `<div class="foundation-web-notification">${title ? `<p><b><span>${title}</span></b></p>` : ''}<p><span>${label}</span></p></div>`;
const ROWS = [
  // Several of a kind on one line.
  `${card('Winter party', 'Snow and more')}${card('It  starts', 'Race day')}`,
  card('Builders', 'New shout'),
  card(null, 'Sam accepted your request'),
  card('Tower', 'A new floor'),
  card('Robux', 'You got some'),
  card('Something', 'else entirely'),
];
const stream = (rows: readonly string[] = ROWS) =>
  `<div role="dialog"><div class="notification-stream-base"><div class="notification-stream-header">Notifications</div>
    <div><div class="notification-stream-scroll"><ul>${rows.map((row) => `<li>${row}</li>`).join('')}</ul></div></div></div></div>`;

const chips = () => $$('.rn-notice-chips .rn-chip').map((chip) => [textOf(chip), chip.getAttribute('aria-pressed')]);
const chip = (name: string) =>
  $$<HTMLButtonElement>('.rn-notice-chips .rn-chip').find((one) => textOf(one).startsWith(name)) as HTMLButtonElement;
const shown = () => $$('.notification-stream-scroll li').map((row) => !row.classList.contains('rn-filtered'));
const PAGES: Record<string, unknown[]> = { '0': NOTICES, '20': [notice('Other', 'x', 'y')] };
const answer = (call: Call) => PAGES[call.url.searchParams.get('startIndex') ?? ''] ?? [];

async function open(routes: Record<string, unknown> = {}, rows?: readonly string[]) {
  const running = await run('noticeFilter', 'https://www.roblox.com/home', { [RECENT]: answer, ...routes });
  page(stream(rows));
  return running;
}
async function opened(routes: Record<string, unknown> = {}, rows?: readonly string[]) {
  const running = await open(routes, rows);
  await vi.waitFor(() => expect($$('.rn-notice-chips')).toHaveLength(1));
  return running;
}

describe('the chips in the list of notifications', () => {
  it('ask for nothing before the bell is opened', async () => {
    const { roblox } = await run('noticeFilter', 'https://www.roblox.com/home', { [RECENT]: answer });
    await pause();
    expect(roblox.calls).toEqual([]);
  });

  it('stand above the list with the kinds that are in it, and how many lines each has', async () => {
    const { roblox, errors } = await opened();
    await pause();
    expect(chips()).toEqual([
      ['All', 'true'],
      ['Friends1', 'false'],
      ['Communities1', 'false'],
      ['Events1', 'false'],
      ['Experiences1', 'false'],
    ]);
    expect($('.rn-notice-chips').nextElementSibling).toBe($('.notification-stream-scroll > ul'));
    expect(shown()).toEqual([true, true, true, true, true, true]);
    expect(roblox.to(RECENT).map((call) => [call.method, call.url.search])).toEqual([
      ['GET', '?maxRows=20&startIndex=0'],
      ['GET', '?maxRows=20&startIndex=20'],
      // The last line is not among them.
      ['GET', '?maxRows=20&startIndex=40'],
    ]);
    expect(errors).toEqual([]);
  });

  it('leave one kind, and whatever cannot be told apart', async () => {
    await opened();
    const events = chip('Events');
    events.focus();
    events.click();
    expect(shown()).toEqual([true, false, false, false, true, true]);
    expect(chip('Events')).toBe(events);
    expect(document.activeElement).toBe(events);
    expect(events.getAttribute('aria-pressed')).toBe('true');
    chip('Communities').click();
    expect(shown()).toEqual([false, true, false, false, true, true]);
    chip('All').click();
    expect(shown()).toEqual([true, true, true, true, true, true]);
  });

  it('are pressed All again every time the list opens', async () => {
    await opened();
    chip('Friends').click();
    $('[role=dialog]').remove();
    page(stream());
    await vi.waitFor(() => expect(chips()).toHaveLength(5));
    expect(chips()[0]).toEqual(['All', 'true']);
    expect(shown()).toEqual([true, true, true, true, true, true]);
  });

  it('keep up with what Roblox adds, and ask for more when it shows more than was read', async () => {
    const more = [notice('GroupShout', 'Sailors', 'Ahoy')];
    const answers: Record<string, unknown[]> = { ...PAGES, '40': more };
    const { roblox } = await opened(
      { [RECENT]: (call: Call) => answers[call.url.searchParams.get('startIndex') ?? ''] ?? [] },
      ROWS.slice(0, 5),
    );
    chip('Communities').click();
    expect(roblox.to(RECENT)).toHaveLength(2);
    // Roblox reads on as somebody scrolls down.
    const list = $('.notification-stream-scroll > ul');
    list.insertAdjacentHTML('beforeend', `<li>${card('Sailors', 'Ahoy')}</li>`);
    await vi.waitFor(() => expect(chips()[2]).toEqual(['Communities2', 'true']));
    expect(roblox.to(RECENT).at(-1)?.url.searchParams.get('startIndex')).toBe('40');
    list.insertAdjacentHTML('beforeend', `<li>${card('Nobody', 'knows')}</li>`);
    await vi.waitFor(() => expect(roblox.to(RECENT)).toHaveLength(4));
    // The empty answer was the end.
    list.insertAdjacentHTML('beforeend', `<li>${card('Nobody', 'else')}</li>`);
    await pause();
    expect(roblox.to(RECENT)).toHaveLength(4);
  });

  it('stop asking after ten times', async () => {
    let turn = 0;
    const { roblox } = await opened({
      [RECENT]: () => [notice('GroupShout', 'Builders', 'New shout'), notice('x', `${turn++}`, 'x')],
    });
    const list = $('.notification-stream-scroll > ul');
    for (let row = 0; row < 12; row++) {
      list.insertAdjacentHTML('beforeend', `<li>${card('New', `line ${row}`)}</li>`);
      await pause();
    }
    expect(roblox.to(RECENT)).toHaveLength(10);
  });

  describe('for a kind that has too few lines to scroll', () => {
    /** One line about an event among lines about other things. */
    const LINES = [0, 1, 2, 1, 2, 1].map((at) => ROWS[at] as string);
    const race = card('It starts', 'Race day');
    const other = card('Builders', 'New shout');
    /**
     * The list as Roblox has it, with lines of 200 each. It loads one more line when a scroll finds somebody near its
     * end who was not there the time before, as long as it has older ones.
     */
    async function list(older: string[], height = 700) {
      await opened({ [RECENT]: (call: Call) => (call.url.searchParams.get('startIndex') === '0' ? NOTICES : []) }, LINES);
      const scroller = $('.notification-stream-scroll');
      const size = () => Math.max(height, $$('li:not(.rn-filtered)', scroller).length * 200);
      Object.defineProperty(scroller, 'clientHeight', { get: () => height });
      Object.defineProperty(scroller, 'scrollHeight', { get: size });
      let near = false;
      const asked = vi.fn();
      scroller.addEventListener('scroll', () => {
        const now = size() - height < 100;
        if (now && !near) {
          asked();
          const next = older.shift();
          if (next) setTimeout(() => $('ul', scroller).insertAdjacentHTML('beforeend', `<li>${next}</li>`), 2);
        }
        near = now;
      });
      return { asked };
    }
    const events = () => chips().find(([name]) => name?.startsWith('Events'))?.[0];

    it('has Roblox load older ones, until there are no more', async () => {
      const { asked } = await list([race, race]);
      chip('Events').click();
      // Nothing that was left out shows while it asks.
      expect(shown()).toEqual([true, false, false, false, false, false]);
      await vi.waitFor(() => expect(events()).toBe('Events3'));
      await pause();
      // Once more, and then no line came.
      expect(asked).toHaveBeenCalledTimes(3);
      chip('All').click();
      await pause();
      expect(asked).toHaveBeenCalledTimes(3);
      chip('Events').click();
      expect(asked).toHaveBeenCalledTimes(4);
    });

    it('asks no more once the list can be scrolled', async () => {
      const { asked } = await list(Array(20).fill(race) as string[], 650);
      chip('Events').click();
      await vi.waitFor(() => expect(events()).toBe('Events4'));
      await pause();
      expect(asked).toHaveBeenCalledTimes(3);
    });

    it('asks on while the list can be scrolled by so little that Roblox would not hear of it', async () => {
      // Four events are 800 high, which is 50 more than the list: every scroll in it is near its end.
      const { asked } = await list(Array(20).fill(race) as string[], 750);
      chip('Events').click();
      await vi.waitFor(() => expect(events()).toBe('Events5'));
      await pause();
      expect(asked).toHaveBeenCalledTimes(4);
    });

    it('asks ten times at most', async () => {
      const { asked } = await list(Array(20).fill(other) as string[]);
      chip('Events').click();
      await vi.waitFor(() => expect(asked).toHaveBeenCalledTimes(10));
      await pause(60);
      expect(asked).toHaveBeenCalledTimes(10);
    });

    it('leaves a list alone that is not shown', async () => {
      const { asked } = await list([race], 0);
      chip('Events').click();
      await pause();
      expect(asked).not.toHaveBeenCalled();
    });
  });

  it('go when the kind that was chosen goes, and with it the choice', async () => {
    await opened();
    chip('Communities').click();
    $$('.notification-stream-scroll li')[1]?.remove();
    await vi.waitFor(() => expect(chips()[0]).toEqual(['All', 'true']));
    expect(chips().map(([name]) => name)).toEqual(['All', 'Friends1', 'Events1', 'Experiences1']);
    expect(shown()).toEqual([true, true, true, true, true]);
    $('.notification-stream-scroll > ul').innerHTML = `<li>${card('Robux', 'You got some')}</li>`;
    await vi.waitFor(() => expect($$('.rn-notice-chips')).toHaveLength(0));
  });

  it('wait for the list, and come back when Roblox draws it anew', async () => {
    const { roblox } = await run('noticeFilter', 'https://www.roblox.com/home', { [RECENT]: answer });
    page('<div class="notification-stream-base"><div class="notification-stream-scroll"></div></div>');
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(2));
    await pause();
    expect($$('.rn-notice-chips')).toHaveLength(0);
    $('.notification-stream-scroll').innerHTML = `<ul><li>${ROWS[1]}</li></ul>`;
    await vi.waitFor(() => expect(chips().map(([name]) => name)).toEqual(['All', 'Communities1']));
    $('.notification-stream-scroll > ul').replaceWith($('.notification-stream-scroll > ul').cloneNode(true));
    await vi.waitFor(() => expect($('.rn-notice-chips').nextElementSibling).toBe($('.notification-stream-scroll > ul')));
    expect($$('.rn-notice-chips')).toHaveLength(1);
  });

  it('are not there when Roblox does not answer', async () => {
    const { errors, roblox } = await open({ [RECENT]: status(429) });
    await vi.waitFor(() => expect(roblox.calls.length).toBeGreaterThan(0));
    await pause();
    expect($$('.rn-notice-chips, .rn-filtered')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('read once more when a line is left that is not known', async () => {
    const { roblox } = await opened();
    await vi.waitFor(() => expect(roblox.to(RECENT)).toHaveLength(3));
    await pause();
    expect(roblox.to(RECENT)).toHaveLength(3);
  });

  it('report what is not the fault of Roblox', async () => {
    const { api, errors } = await run('noticeFilter', 'https://www.roblox.com/home');
    vi.spyOn(api.notifications, 'recent').mockRejectedValue(new Error('ours'));
    page(stream());
    await vi.waitFor(() => expect(errors).toMatchObject([{ message: 'ours' }]));
  });

  it('go when turned off, and everything is there again', async () => {
    const { stop } = await opened();
    chip('Events').click();
    stop();
    expect($$('.rn-notice-chips, .rn-filtered')).toHaveLength(0);
  });

  it('are quiet when turned off while Roblox is answering', async () => {
    let give: (value: unknown) => void = () => undefined;
    const { stop, errors } = await open({ [RECENT]: () => new Promise((resolve) => (give = resolve)) });
    await pause();
    stop();
    give(NOTICES);
    await pause();
    expect($$('.rn-notice-chips')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('let go of a list that has been closed for a while', async () => {
    const { roblox } = await opened({}, ROWS.slice(0, 5));
    const dialog = $('[role=dialog]');
    dialog.remove();
    await pause();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + AWAY);
    page('<p>later</p>');
    await pause();
    // It is no longer watched: a change to it does nothing.
    $('.rn-notice-chips', dialog).remove();
    $('ul', dialog).append(document.createElement('li'));
    await pause();
    expect(dialog.querySelectorAll('.rn-notice-chips')).toHaveLength(0);
    expect(roblox.calls).toHaveLength(2);
  });
});

describe('kindOf', () => {
  const row = (html: string) => {
    const item = document.createElement('li');
    item.innerHTML = html;
    return item;
  };
  const found = (type: string, texts: string[]) => ({ type, texts });

  it('needs every text of a notification', () => {
    const notices = [found('GroupShout', ['Builders', 'New shout'])];
    expect(kindOf(row(card('Builders', 'New shout')), notices)).toEqual({ known: true, kind: 'communities' });
    expect(kindOf(row(card('Builders', 'Another')), notices)).toEqual({ known: false, kind: null });
  });

  it('says nothing where two kinds fit, or one that there is no chip for', () => {
    const line = row(card('Builders', 'New shout'));
    const shout = found('GroupShout', ['Builders']);
    expect(kindOf(line, [shout, found('GameUpdate', ['New shout'])])).toEqual({ known: true, kind: null });
    expect(kindOf(line, [shout, found('Unheard', ['New shout'])])).toEqual({ known: true, kind: null });
    expect(kindOf(line, [found('constructor', ['Builders'])])).toEqual({ known: true, kind: null });
  });

  it('knows nothing by a notification without any text', () => {
    expect(kindOf(row(card(null, 'x')), [found('GroupShout', [])])).toEqual({ known: false, kind: null });
  });
});
