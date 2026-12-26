import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeStorage } from '../../../support/chrome.ts';
import { $, $$, page, run, textOf } from '../../../support/feature.ts';

const PROFILE = 'https://www.roblox.com/users/42/profile';
const HEADER = '<div class="user-profile-header"><h1>Someone</h1></div>';

/** The shadow root is closed for everyone, so the tests have to catch it when it is made. */
let shadow: ShadowRoot;
beforeEach(() => {
  const attach = Element.prototype.attachShadow;
  vi.spyOn(Element.prototype, 'attachShadow').mockImplementation(function (this: Element, init) {
    shadow = attach.call(this, init);
    return shadow;
  });
});

const box = () => $<HTMLTextAreaElement>('textarea', shadow);
const add = () => $<HTMLButtonElement>('button', shadow);
const settle = () => new Promise((resolve) => setTimeout(resolve));

function type(text: string) {
  box().dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
  box().value = text;
  box().dispatchEvent(new Event('input'));
}

async function open(notes: Record<string, string> = {}, where = PROFILE, html = HEADER) {
  await chrome.storage.local.set(Object.fromEntries(Object.entries(notes).map(([about, text]) => [`note:${about}`, text])));
  page(html);
  const running = await run('notes', where);
  await vi.waitFor(() => expect($$('.rn-notes')).toHaveLength(1));
  return running;
}

describe('notes', () => {
  it('offers to add one, and saves what is typed', async () => {
    const { vault, errors } = await open();
    expect($('.user-profile-header > .rn-shelf > .rn-group > .rn-notes')).toBeDefined();
    expect([add().hidden, box().hidden]).toEqual([false, true]);
    expect(box().getAttribute('aria-label')).toBe('Private note');
    expect(box().placeholder).toBe('Stays in this browser. RoNoscez never sends it anywhere.');
    expect(box().getAttribute('maxlength')).toBe('2000');

    add().click();
    expect([add().hidden, box().hidden]).toEqual([true, false]);
    expect(shadow.activeElement).toBe(box());
    expect(textOf(add())).toBe('Add a note');

    type('  trades fairly  ');
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:42': 'trades fairly' }));
    // The text is left as typed, spaces and all, while someone is writing.
    expect(box().value).toBe('  trades fairly  ');
    box().blur();
    expect([add().hidden, box().hidden]).toEqual([true, false]);
    expect(errors).toEqual([]);
  });

  it('writes what is typed the way of its own language, whichever way the page goes', async () => {
    await open();
    add().click();
    expect(getComputedStyle(box()).unicodeBidi).toBe('plaintext');
  });

  it('is not part of what the page sees of itself', async () => {
    await open({ 'profile:42': 'secret' });
    expect($('.rn-notes').shadowRoot).toBeNull();
    expect(document.documentElement.outerHTML).not.toContain('secret');
    expect(document.documentElement.textContent).not.toContain('secret');
  });

  it.each(['keydown', 'keyup', 'pointerdown', 'drop'])('takes no words that nobody wrote, until there is a %s', async (sign) => {
    const { vault } = await open({ 'profile:42': 'mine' });
    // What a script of the page can do: have the browser write into the box.
    const written = (text: string) => {
      box().value = text;
      box().dispatchEvent(new Event('input'));
    };
    written('by the page');
    expect(box().value).toBe('mine');
    box().focus();
    box().dispatchEvent(new Event(sign));
    written('by me');
    box().blur();
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:42': 'by me' }));
    written('by the page again');
    expect(box().value).toBe('by me');
    window.dispatchEvent(new Event('pagehide'));
    await settle();
    expect(await vault.notes()).toEqual({ 'profile:42': 'by me' });
  });

  it('takes dictated words after a look at another window', async () => {
    const { vault } = await open({ 'profile:42': 'old' });
    box().focus();
    box().dispatchEvent(new Event('pointerdown'));
    // The window loses the focus, but the box stays the one that would have it.
    box().dispatchEvent(new FocusEvent('blur'));
    box().value = 'old, and dictated words';
    box().dispatchEvent(new Event('input'));
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:42': 'old, and dictated words' }));
  });

  it('shows while there are words that are not saved', async () => {
    const { vault } = await open();
    const unsaved = () => $('.rn-notes').classList.contains('rn-unsaved');
    const write = vi.spyOn(chrome.storage.local, 'set').mockRejectedValueOnce(new Error('gone'));
    add().click();
    type('words');
    expect(unsaved()).toBe(true);
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
    await settle();
    expect(unsaved()).toBe(true);
    type('words and more');
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:42': 'words and more' }));
    expect(unsaved()).toBe(false);
    // Back to what is saved, so nothing is missing.
    type('words and more!');
    type('words and more');
    expect(unsaved()).toBe(true);
    window.dispatchEvent(new Event('pagehide'));
    expect(unsaved()).toBe(false);
    // Somebody writes on while it is being saved.
    type('one');
    window.dispatchEvent(new Event('pagehide'));
    type('two');
    await settle();
    expect(unsaved()).toBe(true);
  });

  it('saves once after a pause in typing, not for every key', async () => {
    const { vault } = await open();
    const writes = vi.spyOn(chrome.storage.local, 'set');
    add().click();
    for (const text of ['H', 'He', 'Hey']) type(text);
    await settle();
    expect(writes).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(writes).toHaveBeenCalledOnce());
    box().blur();
    await settle();
    expect(writes).toHaveBeenCalledOnce();
    expect(await vault.notes()).toEqual({ 'profile:42': 'Hey' });
  });

  it.each([
    ['the page is closed', () => window.dispatchEvent(new Event('pagehide'))],
    ['Roblox moves on to another page', (stop: () => void) => stop()],
  ])('saves the last words when %s', async (_, leave) => {
    const { vault, stop } = await open();
    add().click();
    type('last words');
    leave(stop);
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:42': 'last words' }));
  });

  it('writes at once when the page closes, without reading first and without touching other notes', async () => {
    await open({ 'profile:1': 'first' });
    add().click();
    type('third');
    const read = vi.spyOn(chrome.storage.local, 'get');
    const write = vi.spyOn(chrome.storage.local, 'set');
    window.dispatchEvent(new Event('pagehide'));
    // Not a moment later: by then the page is gone.
    expect(write).toHaveBeenCalledExactlyOnceWith({ 'note:profile:42': 'third' });
    expect(read).not.toHaveBeenCalled();
  });

  it('tries again when a note could not be saved', async () => {
    const { vault } = await open({ 'profile:42': 'old' });
    vi.spyOn(chrome.storage.local, 'set').mockImplementationOnce(() => Promise.reject(new Error('full')));
    box().focus();
    type('new');
    box().blur();
    await settle();
    expect(await vault.notes()).toEqual({ 'profile:42': 'old' });
    // What another tab saves must not take away the words that exist only here.
    await vault.note('profile:42').set('theirs');
    expect(box().value).toBe('new');
    window.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:42': 'new' }));
  });

  it('closes an empty box again', async () => {
    const { vault } = await open();
    add().click();
    type('   ');
    box().blur();
    expect([add().hidden, box().hidden]).toEqual([false, true]);
    await settle();
    expect(await vault.notes()).toEqual({});
  });

  it('shows a saved note, and deletes it when the text is cleared', async () => {
    const { vault } = await open({ 'profile:42': 'old', 'profile:43': 'other' });
    expect(box().value).toBe('old');
    expect([add().hidden, box().hidden]).toEqual([true, false]);
    box().focus();
    type('');
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:43': 'other' }));
    box().blur();
    expect([add().hidden, box().hidden]).toEqual([false, true]);
  });

  it('follows changes made in another tab', async () => {
    const { vault } = await open();
    await vault.note('profile:42').set('from elsewhere');
    expect(box().value).toBe('from elsewhere');
    expect(box().hidden).toBe(false);
    await vault.note('profile:42').set('');
    expect(box().value).toBe('');
    expect([add().hidden, box().hidden]).toEqual([false, true]);
  });

  it('takes over a change from another tab while the box is only in use, not changed', async () => {
    const { vault } = await open({ 'profile:42': 'mine' });
    box().focus();
    await vault.note('profile:42').set('theirs');
    expect(box().value).toBe('theirs');
    // Deleted elsewhere: the next key must not bring the old text back.
    await chrome.storage.local.clear();
    expect(box().value).toBe('');
    expect(box().hidden).toBe(false);
    type('!');
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:42': '!' }));
  });

  it('never changes the text under someone who is typing', async () => {
    const { vault } = await open({ 'profile:42': 'mine' });
    box().focus();
    type('mine and more');
    await vault.note('profile:42').set('theirs');
    expect(box().value).toBe('mine and more');
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ 'profile:42': 'mine and more' }));
  });

  it('looks again when the browser wakes up a sleeping tab', async () => {
    await open({ 'profile:42': 'old' });
    // A sleeping tab hears nothing.
    (chrome.storage.local as unknown as FakeStorage).values = { 'note:profile:42': 'new' };
    window.dispatchEvent(new Event('pageshow'));
    await vi.waitFor(() => expect(box().value).toBe('new'));
  });

  // Storage takes a moment to write. Leaving the box right after a key must not lose that key.
  it('keeps the last words when the box is left while an earlier save is on its way', async () => {
    const { vault } = await open();
    const storage = chrome.storage.local as unknown as FakeStorage;
    const set = storage.set.bind(storage);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writes = vi.spyOn(storage, 'set').mockImplementation((entries) => gate.then(() => set(entries)));

    add().click();
    type('Hello');
    await vi.waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(writes).toHaveBeenCalledTimes(1);
    type('Hello world');
    box().blur();
    release();
    await settle();
    expect(box().value).toBe('Hello world');
    expect(writes).toHaveBeenCalledTimes(2);
    expect(await vault.notes()).toEqual({ 'profile:42': 'Hello world' });
  });

  it('keeps a hostile note as text', async () => {
    const note = '</textarea><img src=x onerror=alert(1)>';
    await open({ 'profile:42': note });
    expect(box().value).toBe(note);
    expect($$('img')).toHaveLength(0);
  });

  it.each([
    [
      'an experience, under its buttons',
      'https://www.roblox.com/games/20/Game',
      '<div class="game-calls-to-action"></div>',
      'experience:20',
      '.game-calls-to-action .rn-notes',
    ],
    [
      'a community, in its header',
      'https://www.roblox.com/communities/33/Name',
      '<div class="group-profile-header"></div>',
      'community:33',
      '.group-profile-header .rn-notes',
    ],
  ])('works on %s', async (_, where, html, key, placed) => {
    const { vault } = await open({}, where, html);
    expect($(placed)).toBe($('.rn-notes'));
    add().click();
    type('note');
    await vi.waitFor(async () => expect(await vault.notes()).toEqual({ [key]: 'note' }));
  });

  it('waits for the header', async () => {
    await run('notes', PROFILE);
    await settle();
    expect($$('.rn')).toHaveLength(0);
    page(HEADER);
    await vi.waitFor(() => expect($$('.rn-notes')).toHaveLength(1));
  });

  it('takes the note away when turned off and stops following storage', async () => {
    const { vault } = await open({ 'profile:42': 'kept' });
    const events = chrome.storage.local.onChanged as unknown as { size: number };
    expect(events.size).toBe(2);
    await vault.settings.update((saved) => ({ ...saved, notes: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    expect(events.size).toBe(1);
    expect(await vault.notes()).toEqual({ 'profile:42': 'kept' });
    expect(textOf($('.user-profile-header'))).toBe('Someone');
  });
});
