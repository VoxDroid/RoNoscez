import { describe, expect, it, vi } from 'vitest';
import { pickFriend } from '../../../src/ui/pick.ts';
import { $, $$, byName, textOf } from '../../support/feature.ts';
import { type Call, FakeRoblox, fakeApi, status } from '../../support/roblox.ts';

const FRIENDS = 'friends /v1/users/7/friends/find';
const PEOPLE = 'users /v1/users';

const list = (...ids: number[]) => ({ PageItems: ids.map((id) => ({ id })), NextCursor: null });
const NAMES: Record<number, [string, string]> = { 1: ['zed_01', 'Ada'], 2: ['amy', 'Zoe'], 3: ['bob', 'Mia'] };
const people = ({ body }: Call) => ({
  data: (body as { userIds: number[] }).userIds.map((id) => {
    const [name, displayName] = NAMES[id] ?? [`u${id}`, `User ${String(id).padStart(2, '0')}`];
    return { id, name, displayName };
  }),
});

function open(routes: Record<string, unknown> = {}) {
  const roblox = new FakeRoblox({ [FRIENDS]: list(1, 2, 3, -1), [PEOPLE]: people, ...routes });
  const controller = new AbortController();
  const chosen = vi.fn();
  pickFriend(fakeApi(roblox), 7, 'Compare with a friend', controller.signal, chosen);
  return { roblox, chosen, stop: () => controller.abort() };
}

const rows = () => $$('dialog .rn-person').map((row) => [textOf($('strong', row)), textOf($('small', row))]);
const shown = () => vi.waitFor(() => expect($$('dialog .rn-person')).not.toHaveLength(0));
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

function type(text: string): void {
  const box = byName<HTMLInputElement>('Search friends');
  box.value = text;
  box.dispatchEvent(new Event('input'));
}

describe('choosing a friend', () => {
  it('lists friends by the name that they show, with the one after the @', async () => {
    const { roblox } = open();
    expect(textOf($('dialog h2'))).toBe('Compare with a friend');
    expect($$('dialog .rn-skeleton')).toHaveLength(1);
    await shown();
    expect(rows()).toEqual([
      ['Ada', '@zed_01'],
      ['Mia', '@bob'],
      ['Zoe', '@amy'],
    ]);
    expect($$<HTMLButtonElement>('dialog .rn-person').map((row) => row.type)).toEqual(['button', 'button', 'button']);
    await vi.waitFor(() => expect(roblox.to('thumbnails /v1/batch')).toHaveLength(1));
    expect(roblox.to('thumbnails /v1/batch')[0]?.body).toMatchObject([
      { type: 'AvatarHeadShot', targetId: 1 },
      { type: 'AvatarHeadShot', targetId: 3 },
      { type: 'AvatarHeadShot', targetId: 2 },
    ]);
  });

  it('says how many friends fit what is searched for', async () => {
    open();
    await shown();
    const count = () => textOf($('dialog [role=status].rn-note'));
    expect(count()).toBe('3 of 3');
    type('mi');
    await vi.waitFor(() => expect(count()).toBe('1 of 3'));
    type('nobody at all');
    await vi.waitFor(() => expect(count()).toBe('0 of 3'));
  });

  it('gives back the friend that was pressed, and closes', async () => {
    const { chosen } = open();
    await shown();
    $$<HTMLButtonElement>('dialog .rn-person')[1]?.click();
    expect(chosen).toHaveBeenCalledExactlyOnceWith({ id: 3, name: 'bob', displayName: 'Mia' });
    await vi.waitFor(() => expect($$('dialog')).toHaveLength(0));
  });

  it.each([
    ['ZED', ['Ada']],
    ['@bo', ['Mia']],
    ['mi', ['Mia']],
    ['o', ['Mia', 'Zoe']],
  ])('finds "%s" in either name', async (text, expected) => {
    open();
    await shown();
    type(text);
    await vi.waitFor(() => expect(rows().map(([name]) => name)).toEqual(expected));
  });

  it('says so when nobody fits, and keeps the search box', async () => {
    open();
    await shown();
    const box = byName<HTMLInputElement>('Search friends');
    box.focus();
    type('nobody at all');
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nothing matches your search.'));
    expect(document.activeElement).toBe(box);
    type('');
    await vi.waitFor(() => expect(rows()).toHaveLength(3));
  });

  it('shows thirty at first, and goes on where the keyboard was', async () => {
    const ids = Array.from({ length: 35 }, (_, index) => index + 10);
    open({ [FRIENDS]: list(...ids) });
    await shown();
    expect(rows()).toHaveLength(30);
    byName('Show more', $('dialog')).click();
    expect(rows()).toHaveLength(35);
    expect(document.activeElement).toBe($$('dialog .rn-person')[30]);
  });

  it('puts the keyboard in the search box once the list is there', async () => {
    open();
    await shown();
    await vi.waitFor(() => expect(document.activeElement).toBe(byName('Search friends')));
  });

  it('says that the list is empty, with nothing to search', async () => {
    const { chosen } = open({ [FRIENDS]: list() });
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nobody is in your friends list.'));
    expect($$('dialog input, dialog .rn-person')).toHaveLength(0);
    expect(chosen).not.toHaveBeenCalled();
  });

  it('does without friends that Roblox gives no names for', async () => {
    open({ [PEOPLE]: { data: [] } });
    await vi.waitFor(() => expect(textOf($('dialog .rn-empty'))).toBe('Nobody is in your friends list.'));
  });

  it.each([
    ['the list', FRIENDS],
    ['the names', PEOPLE],
  ])('offers another try when %s cannot be read', async (_, route) => {
    let down = true;
    const good = route === FRIENDS ? () => list(1) : people;
    open({ [route]: (call: Call) => (down ? status(500) : good(call)) });
    await vi.waitFor(() => expect($$('dialog [role=alert]')).toHaveLength(1));
    down = false;
    byName('Try again', $('dialog')).click();
    await shown();
    expect($$('dialog [role=alert]')).toHaveLength(0);
  });

  it('says so when the list is private', async () => {
    open({ [FRIENDS]: status(403) });
    await vi.waitFor(() => expect($$('dialog [role=alert]')).toHaveLength(1));
    expect($$('dialog [role=alert] button')).toHaveLength(0);
  });

  it('asks nothing more once it is closed', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { roblox, chosen } = open({ [FRIENDS]: () => new Promise((resolve) => (answer = resolve)) });
    await vi.waitFor(() => expect(roblox.to(FRIENDS)).toHaveLength(1));
    byName('Close', $('dialog')).click();
    await vi.waitFor(() => expect($$('dialog')).toHaveLength(0));
    answer(list(1, 2));
    await pause();
    expect(roblox.to(PEOPLE)).toHaveLength(0);
    expect(chosen).not.toHaveBeenCalled();
  });

  it('closes when the feature ends, also while Roblox is answering', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { roblox, stop } = open({ [FRIENDS]: () => new Promise((resolve) => (answer = resolve)) });
    await vi.waitFor(() => expect(roblox.to(FRIENDS)).toHaveLength(1));
    stop();
    await vi.waitFor(() => expect($$('dialog')).toHaveLength(0));
    answer(list(1));
    await pause();
    expect(roblox.to(PEOPLE)).toHaveLength(0);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    open({ [FRIENDS]: list(4), [PEOPLE]: { data: [{ id: 4, name, displayName: name }] } });
    await shown();
    expect(rows()).toEqual([[name, `@${name}`]]);
    expect($$('dialog .rn-row-text img')).toHaveLength(0);
  });
});
