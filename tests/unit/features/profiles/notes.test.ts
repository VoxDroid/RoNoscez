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
  box().value = text;
  box().dispatchEvent(new Event('input'));
}

async function open(notes: Record<string, string> = {}, where = PROFILE, html = HEADER) {
  await chrome.storage.local.set({ notes });
  page(html);
  const running = await run('notes', where);
  await vi.waitFor(() => expect($$('.rn-notes')).toHaveLength(1));
  return running;
}

describe('notes', () => {
  it('offers to add one, and saves what is typed', async () => {
    const { vault, errors } = await open();
    expect($('.user-profile-header').lastElementChild?.classList.contains('rn-notes')).toBe(true);
    expect([add().hidden, box().hidden]).toEqual([false, true]);
    expect(box().getAttribute('aria-label')).toBe('Private note');
    expect(box().placeholder).toBe('Only you can see this. It stays in this browser.');
    expect(box().getAttribute('maxlength')).toBe('2000');

    add().click();
    expect([add().hidden, box().hidden]).toEqual([true, false]);
    expect(shadow.activeElement).toBe(box());
    expect(textOf(add())).toBe('Add a note');

    type('  trades fairly  ');
    await vi.waitFor(async () => expect(await vault.notes.get()).toEqual({ 'profile:42': 'trades fairly' }));
    // The text is left as typed, spaces and all, while someone is writing.
    expect(box().value).toBe('  trades fairly  ');
    box().blur();
    expect([add().hidden, box().hidden]).toEqual([true, false]);
    expect(errors).toEqual([]);
  });

  it('is out of reach for the scripts of the page', async () => {
    await open({ 'profile:42': 'secret' });
    expect($('.rn-notes').shadowRoot).toBeNull();
    expect(document.documentElement.outerHTML).not.toContain('secret');
    expect(document.documentElement.textContent).not.toContain('secret');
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
    expect(await vault.notes.get()).toEqual({ 'profile:42': 'Hey' });
  });

  it.each([
    ['the page is closed', () => window.dispatchEvent(new Event('pagehide'))],
    ['Roblox moves on to another page', (stop: () => void) => stop()],
  ])('saves the last words when %s', async (_, leave) => {
    const { vault, stop } = await open();
    add().click();
    type('last words');
    leave(stop);
    await vi.waitFor(async () => expect(await vault.notes.get()).toEqual({ 'profile:42': 'last words' }));
  });

  it('writes at once when the page closes, without losing the notes of other tabs', async () => {
    const { vault } = await open({ 'profile:1': 'first' });
    await vault.notes.set({ 'profile:1': 'first', 'profile:2': 'second' });
    add().click();
    type('third');
    const read = vi.spyOn(chrome.storage.local, 'get');
    const write = vi.spyOn(chrome.storage.local, 'set');
    window.dispatchEvent(new Event('pagehide'));
    // Not a moment later: by then the page is gone.
    expect(write).toHaveBeenCalledExactlyOnceWith({
      notes: { 'profile:1': 'first', 'profile:2': 'second', 'profile:42': 'third' },
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('tries again when a note could not be saved', async () => {
    const { vault } = await open({ 'profile:42': 'old' });
    vi.spyOn(chrome.storage.local, 'set').mockImplementationOnce(() => Promise.reject(new Error('full')));
    box().focus();
    type('');
    box().blur();
    await settle();
    expect(await vault.notes.get()).toEqual({ 'profile:42': 'old' });
    window.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(async () => expect(await vault.notes.get()).toEqual({}));
  });

  it('closes an empty box again', async () => {
    const { vault } = await open();
    add().click();
    type('   ');
    box().blur();
    expect([add().hidden, box().hidden]).toEqual([false, true]);
    await settle();
    expect(await vault.notes.get()).toEqual({});
  });

  it('shows a saved note, and deletes it when the text is cleared', async () => {
    const { vault } = await open({ 'profile:42': 'old', 'profile:43': 'other' });
    expect(box().value).toBe('old');
    expect([add().hidden, box().hidden]).toEqual([true, false]);
    box().focus();
    type('');
    await vi.waitFor(async () => expect(await vault.notes.get()).toEqual({ 'profile:43': 'other' }));
    box().blur();
    expect([add().hidden, box().hidden]).toEqual([false, true]);
  });

  it('follows changes made in another tab', async () => {
    const { vault } = await open();
    await vault.notes.set({ 'profile:42': 'from elsewhere' });
    expect(box().value).toBe('from elsewhere');
    expect(box().hidden).toBe(false);
    await vault.notes.set({});
    expect(box().value).toBe('');
    expect([add().hidden, box().hidden]).toEqual([false, true]);
  });

  it('never changes the text under someone who is typing', async () => {
    const { vault } = await open({ 'profile:42': 'mine' });
    box().focus();
    await vault.notes.set({ 'profile:42': 'theirs' });
    expect(box().value).toBe('mine');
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
    expect(writes).toHaveBeenCalledTimes(2);
    expect(await vault.notes.get()).toEqual({ 'profile:42': 'Hello world' });
  });

  it('keeps a hostile note as text', async () => {
    const note = '</textarea><img src=x onerror=alert(1)>';
    await open({ 'profile:42': note });
    expect(box().value).toBe(note);
    expect($$('img')).toHaveLength(0);
  });

  it.each([
    [
      'an experience, above the description',
      'https://www.roblox.com/games/20/Game',
      '<div class="game-description-container"></div>',
      'experience:20',
      (notes: Element) => notes.nextElementSibling?.className === 'game-description-container',
    ],
    [
      'a community, in its header',
      'https://www.roblox.com/communities/33/Name',
      '<div class="group-profile-header"></div>',
      'community:33',
      (notes: Element) => notes.parentElement?.className === 'group-profile-header',
    ],
  ])('works on %s', async (_, where, html, key, placed) => {
    const { vault } = await open({}, where, html);
    expect(placed($('.rn-notes'))).toBe(true);
    add().click();
    type('note');
    await vi.waitFor(async () => expect(await vault.notes.get()).toEqual({ [key]: 'note' }));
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
    expect(await vault.notes.get()).toEqual({ 'profile:42': 'kept' });
    expect(textOf($('.user-profile-header'))).toBe('Someone');
  });
});
