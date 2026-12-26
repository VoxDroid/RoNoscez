import { describe, expect, it, vi } from 'vitest';
import { plainText } from '../../../../src/features/profiles/messages.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const INBOX = 'privatemessages /v1/messages';
const WHERE = 'https://www.roblox.com/my/messages';
const pause = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

const message = (id: number, subject: string, body: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  subject,
  body,
  sender: { id: id + 100, name: name.toLowerCase(), displayName: name },
  created: '2026-03-02T12:00:00.000Z',
  isRead: true,
  isSystemMessage: false,
  ...extra,
});
const FIRST = [
  message(1, 'Trade?', '<div><p>Do you still have the <b>red</b> hat</p><p>Sam</p></div>', 'Sam', { isRead: false }),
  message(2, 'Welcome', 'Have fun &amp; build', 'Roblox', { isSystemMessage: true }),
];
const SECOND = [message(3, 'Game night', 'Bring the hat<br>please', 'Robin')];
const paged = (call: Call) => ({ collection: call.url.searchParams.get('pageNumber') === '0' ? FIRST : SECOND, totalPages: 2 });

/** The page as Roblox builds it: tabs, then its buttons next to the pager, then the list. */
const panel = `<div role="tabpanel">
  <div class="toolbar"><div class="left"><div class="all"><button type="button">All</button></div>
    <div class="private-message-action-buttons"><button type="button">Archive</button><button type="button">Mark As Read</button></div></div>
    <div class="pager"><button type="button">1</button></div></div>
  <div class="list"><div class="private-message-row">one of Roblox</div></div></div>`;
const DETAIL = '<div role="tabpanel"><div class="back"><button type="button">Back</button></div><div>A message</div></div>';

const box = () => byName<HTMLInputElement>('Search messages');
function type(text: string) {
  box().value = text;
  box().dispatchEvent(new Event('input'));
}
const people = () => byName('Only from people');
const found = () => $$('.rn-message').map((link) => textOf($('.rn-message-who strong', link)));
const note = () => textOf($('.rn-message-results .rn-note'));
const unseen = () => $$('[data-rn-unseen]').map((element) => element.className);
const theirs = () => $('.list');

async function start(routes: Record<string, unknown> = {}, where = WHERE) {
  page(`<div id="container-main"><div class="private-message-page"><h1>Messages</h1>${panel}</div></div>`);
  const running = await run('messageSearch', where, { [INBOX]: paged, ...routes });
  await pause(5);
  return running;
}
/** Types, waits for the typing to pause, and until everything is read. */
async function search(text: string) {
  type(text);
  await pause(300);
  await vi.waitFor(() => expect($$('.rn-message-results')).toHaveLength(1));
  await vi.waitFor(() => expect(textOf($('.rn-message-results .rn-note'))).toMatch(/^\d+ of \d+$/));
}

describe('the search in messages', () => {
  it('stands beside the buttons of Roblox, and reads nothing before somebody looks for something', async () => {
    const { roblox, errors } = await start();
    expect($('.private-message-action-buttons').lastElementChild).toBe($('.rn-message-search'));
    expect($$('.rn-message-results')).toHaveLength(0);
    box().focus();
    await pause();
    expect(roblox.to(INBOX)).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('reads the pages one after the other, and shows what has the words in place of the list', async () => {
    const { roblox } = await start();
    await search('HAT');
    expect(found()).toEqual(['Sam', 'Robin']);
    expect(note()).toBe('2 of 3');
    expect(roblox.to(INBOX).map((call) => [call.method, call.url.search])).toEqual([
      ['GET', '?messageTab=inbox&pageSize=20&pageNumber=0'],
      ['GET', '?messageTab=inbox&pageSize=20&pageNumber=1'],
    ]);
    expect(theirs().hasAttribute('data-rn-out')).toBe(true);
    // Roblox's buttons keep their room, so that the box does not move under the pointer.
    expect(unseen()).toEqual(['all', '', '', 'pager']);
    expect($('.toolbar').nextElementSibling).toBe($('.rn-message-results'));
  });

  it('looks in the subject, the message without its markup, and the sender', async () => {
    await start();
    await search('red hat');
    expect(found()).toEqual(['Sam']);
    await search('night');
    expect(found()).toEqual(['Robin']);
    await search('robin bring');
    expect(found()).toEqual(['Robin']);
    await search('& build');
    expect(found()).toEqual(['Roblox']);
    await search('<b>');
    expect(found()).toEqual([]);
    expect(textOf($('.rn-message-results .rn-empty'))).toBe('Nothing matches your search.');
  });

  it('leads to the message of Roblox, and says which are not read', async () => {
    await start();
    await search('hat');
    const [first, second] = $$('.rn-message');
    expect(first?.getAttribute('href')).toBe('#!/inbox?conversationId=1');
    expect(first?.classList.contains('rn-unread')).toBe(true);
    expect(second?.classList.contains('rn-unread')).toBe(false);
    expect(textOf($('.rn-message-top', first))).toBe('Sam @samMar 2, 2026');
    expect(textOf($('.rn-message-text', first))).toBe('Trade? - Do you still have the red hat Sam');
    first?.click();
    expect(first?.classList.contains('rn-unread')).toBe(false);
  });

  it('can leave only what people wrote, also without a word', async () => {
    const { roblox } = await start();
    people().click();
    await vi.waitFor(() => expect(found()).toEqual(['Sam', 'Robin']));
    expect(people().getAttribute('aria-pressed')).toBe('true');
    expect(roblox.to(INBOX)).toHaveLength(2);
    await search('welcome');
    expect(found()).toEqual([]);
    people().click();
    expect(people().getAttribute('aria-pressed')).toBe('false');
    expect(found()).toEqual(['Roblox']);
  });

  it('gives the list back when the search is cleared, and forgets what it read', async () => {
    const { roblox } = await start();
    await search('hat');
    type('');
    await vi.waitFor(() => expect($$('.rn-message-results')).toHaveLength(0));
    expect($$('[data-rn-out], [data-rn-unseen]')).toHaveLength(0);
    await search('hat');
    expect(found()).toHaveLength(2);
    // Within half a minute the answer of before may be used.
    expect(roblox.to(INBOX)).toHaveLength(2);
  });

  it('shows shapes while the first page is on its way, and stops reading when the box is emptied', async () => {
    let give: (value: unknown) => void = () => undefined;
    const { roblox, errors } = await start({ [INBOX]: () => new Promise((resolve) => (give = resolve)) });
    type('hat');
    await vi.waitFor(() => expect($$('.rn-message-results .rn-skeleton')).toHaveLength(1));
    expect(note()).toBe('Searching…');
    // Typing on does not start over.
    type('hats');
    await pause(300);
    expect(roblox.to(INBOX)).toHaveLength(1);
    type('');
    await vi.waitFor(() => expect($$('.rn-message-results')).toHaveLength(0));
    give({ collection: FIRST, totalPages: 2 });
    await pause();
    expect(roblox.to(INBOX)).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('shows what is there while the next page is on its way, and keeps the focus', async () => {
    let give: (value: unknown) => void = () => undefined;
    await start({
      [INBOX]: (call: Call) =>
        call.url.searchParams.get('pageNumber') === '0' ? paged(call) : new Promise((resolve) => (give = resolve)),
    });
    type('hat');
    await vi.waitFor(() => expect(found()).toEqual(['Sam']));
    expect(note()).toBe('1 of 2+ Searching…');
    const first = $<HTMLAnchorElement>('.rn-message');
    first.focus();
    give({ collection: SECOND, totalPages: 2 });
    await vi.waitFor(() => expect(found()).toEqual(['Sam', 'Robin']));
    expect($('.rn-message')).toBe(first);
    expect(document.activeElement).toBe(first);
    expect(note()).toBe('2 of 3');
  });

  it('shows a message once when a new one moved it on while this was reading', async () => {
    const last = FIRST[1];
    await start({
      [INBOX]: (call: Call) => ({
        ...paged(call),
        ...(call.url.searchParams.get('pageNumber') === '1' && { collection: [last, ...SECOND] }),
      }),
    });
    type('a');
    await vi.waitFor(() => expect(found()).toEqual(['Sam', 'Roblox', 'Robin']));
    expect(note()).toBe('3 of 3');
  });

  it('reads at most fifty pages', async () => {
    const { roblox } = await start({
      [INBOX]: (call: Call) => ({
        collection: [message(Number(call.url.searchParams.get('pageNumber')) + 1, 'a', 'b', 'C')],
        totalPages: 80,
      }),
    });
    type('a');
    await vi.waitFor(() => expect(note()).toBe('50 of 50+'));
    expect(roblox.to(INBOX)).toHaveLength(50);
  });

  it('shows a long list in steps', async () => {
    const many = Array.from({ length: 70 }, (_, index) => message(index + 1, 'hat', 'x', 'Sam'));
    await start({ [INBOX]: { collection: many, totalPages: 1 } });
    await search('hat');
    expect(found()).toHaveLength(50);
    expect(byName('Show more').hidden).toBe(false);
    byName('Show more').click();
    expect(found()).toHaveLength(70);
    expect(byName('Show more').hidden).toBe(true);
    expect(document.activeElement).toBe($$('.rn-message')[50]);
  });

  it('names a sender without a display name by the name', async () => {
    const plain = message(1, 'hi', 'x', 'Sam', { sender: { id: 5, name: 'sam5', displayName: null } });
    await start({ [INBOX]: { collection: [plain], totalPages: 1 } });
    await search('sam5');
    expect(found()).toEqual(['sam5']);
  });

  it('keeps names and subjects that look like markup as text', async () => {
    const odd = message(1, '<img src=x>', 'x', '<b>Sam</b>');
    await start({ [INBOX]: { collection: [odd], totalPages: 1 }, 'thumbnails /v1/batch': { data: [] } });
    await search('img');
    expect(found()).toEqual(['<b>Sam</b>']);
    expect($$('.rn-message img, .rn-message b')).toHaveLength(0);
  });

  it('says when Roblox does not answer, and reads on from there after a press', async () => {
    let broken = true;
    const { roblox, errors } = await start({
      [INBOX]: (call: Call) => (broken && call.url.searchParams.get('pageNumber') === '1' ? status(500) : paged(call)),
    });
    type('hat');
    await vi.waitFor(() => expect($$('.rn-message-results [role=alert]')).toHaveLength(1));
    expect(found()).toEqual(['Sam']);
    const asked = roblox.to(INBOX).length;
    type('hats');
    await pause(300);
    expect(roblox.to(INBOX)).toHaveLength(asked);
    broken = false;
    type('hat');
    await pause(300);
    byName('Try again').click();
    await vi.waitFor(() => expect(found()).toEqual(['Sam', 'Robin']));
    expect($$('.rn-message-results [role=alert]')).toHaveLength(0);
    expect(roblox.to(INBOX).at(-1)?.url.searchParams.get('pageNumber')).toBe('1');
    expect(errors).toEqual([]);
  });
});

describe('the search and Roblox’s page', () => {
  it('goes while a message is open, and comes back with what was found', async () => {
    const { roblox } = await start();
    await search('hat');
    history.pushState(null, '', '#!/inbox?conversationId=1');
    $('[role=tabpanel]').outerHTML = DETAIL;
    await vi.waitFor(() =>
      expect($$('.rn-message-search, .rn-message-results, [data-rn-unseen], [data-rn-out]')).toHaveLength(0),
    );
    history.pushState(null, '', '#!/inbox');
    $('[role=tabpanel]').outerHTML = panel;
    await vi.waitFor(() => expect(found()).toEqual(['Sam', 'Robin']));
    expect(box().value).toBe('hat');
    expect(theirs().hasAttribute('data-rn-out')).toBe(true);
    expect(roblox.to(INBOX)).toHaveLength(2);
  });

  it('keeps out of sight what Roblox draws anew under the results', async () => {
    await start();
    await search('hat');
    $('[role=tabpanel]').insertAdjacentHTML('beforeend', '<div class="late">late</div>');
    await vi.waitFor(() => expect($('.late').hasAttribute('data-rn-out')).toBe(true));
  });

  it.each(['#!/sent', '#!/notifications', '#!/archive?page=2'])('is not on %s', async (hash) => {
    await start({}, `${WHERE}${hash}`);
    expect($$('.rn-message-search')).toHaveLength(0);
  });

  it('follows the tabs', async () => {
    await start();
    history.pushState(null, '', '#!/sent');
    dispatchEvent(new HashChangeEvent('hashchange'));
    dispatchEvent(new PopStateEvent('popstate'));
    $('.toolbar').append('x');
    await vi.waitFor(() => expect($$('.rn-message-search')).toHaveLength(0));
  });

  it('waits for the buttons', async () => {
    page('<div id="container-main"></div>');
    await run('messageSearch', WHERE);
    await pause();
    $('#container-main').innerHTML = `<div class="private-message-page">${panel}</div>`;
    await vi.waitFor(() => expect($$('.rn-message-search')).toHaveLength(1));
  });

  it('takes everything along when turned off, also while reading', async () => {
    let give: (value: unknown) => void = () => undefined;
    const { stop, errors } = await start({ [INBOX]: () => new Promise((resolve) => (give = resolve)) });
    type('hat');
    await vi.waitFor(() => expect($$('.rn-message-results')).toHaveLength(1));
    stop();
    give({ collection: FIRST, totalPages: 2 });
    await pause();
    expect($$('.rn-message-search, .rn-message-results, [data-rn-unseen], [data-rn-out]')).toHaveLength(0);
    expect(errors).toEqual([]);
  });
});

describe('plainText', () => {
  it('keeps the words and drops the markup, without running or loading anything', () => {
    expect(
      plainText('<div>One<br/>Two</div><ul><li>Three</li><li><a href="#">Four</a></li></ul><img src=x onerror="bad()">'),
    ).toBe('One Two Three Four');
    expect(plainText('')).toBe('');
  });
});
