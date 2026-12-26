import { describe, expect, it, vi } from 'vitest';
import { h } from '../../../src/core/dom.ts';
import {
  closeOnBackdrop,
  copyText,
  type MenuItem,
  openDialog,
  openMenu,
  putNear,
  showModal,
  toast,
} from '../../../src/ui/overlays.ts';
import { $, $$, byName, textOf } from '../../support/feature.ts';

const HOSTILE = '<img src=x onerror=alert(1)>';
const live = () => new AbortController().signal;

const press = (element: EventTarget, key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event;
};

const pointerDown = (element: EventTarget) => element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

describe('openDialog', () => {
  it('opens a modal that is named by its title', () => {
    const show = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const dialog = openDialog(HOSTILE, 'the body', live());
    expect(show).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(true);
    expect(dialog.parentElement).toBe(document.body);
    expect($(`#${dialog.getAttribute('aria-labelledby')}`, dialog).textContent).toBe(HOSTILE);
    expect(textOf($('.rn-dialog-body', dialog))).toBe('the body');
    expect(dialog.querySelector('img')).toBeNull();
  });

  it('is ready to type in when there is something to type in', () => {
    const field = h('input');
    openDialog('Find', h('label', {}, field), live());
    expect(document.activeElement).toBe(field);
  });

  it('has its own title, also on top of another window', () => {
    const [one, two] = [openDialog('One', null, live()), openDialog('Two', null, live())];
    expect(one.getAttribute('aria-labelledby')).not.toBe(two.getAttribute('aria-labelledby'));
  });

  it('closes and leaves the page with its Close button', () => {
    const dialog = openDialog('Passes', null, live(), 'rn-wide-dialog');
    expect(dialog.className).toBe('rn rn-dialog rn-wide-dialog');
    byName('Close', dialog).click();
    expect(dialog.open).toBe(false);
    expect(dialog.isConnected).toBe(false);
  });

  it('does not open for a feature that has already ended', () => {
    const dialog = openDialog('x', null, AbortSignal.abort());
    expect(dialog.open).toBe(false);
    expect(dialog.isConnected).toBe(false);
  });

  it('closes when the feature ends', () => {
    const controller = new AbortController();
    const dialog = openDialog('x', null, controller.signal);
    controller.abort();
    expect(dialog.open).toBe(false);
    expect(dialog.isConnected).toBe(false);
  });

  it('forgets the signal once closed', () => {
    const controller = new AbortController();
    const dialog = openDialog('x', null, controller.signal);
    dialog.close();
    const close = vi.spyOn(dialog, 'close');
    controller.abort();
    expect(close).not.toHaveBeenCalled();
  });

  it('closes on a press on the backdrop, not on one inside', () => {
    const dialog = openDialog('x', h('p', {}, 'text'), live());
    pointerDown($('p', dialog));
    expect(dialog.open).toBe(true);
    pointerDown(dialog);
    expect(dialog.open).toBe(false);
  });

  it('closes with Escape, also when the page takes that key for itself', () => {
    const dialog = openDialog('x', null, live());
    press(dialog, 'a');
    press(dialog, 'Escape');
    // This much is up to the browser.
    expect(dialog.open).toBe(true);
    const taken = (event: Event) => event.preventDefault();
    addEventListener('keydown', taken, { capture: true });
    press(dialog, 'Escape');
    removeEventListener('keydown', taken, { capture: true });
    expect(dialog.open).toBe(false);
  });

  it('works for a dialog made elsewhere', () => {
    const dialog = h('dialog', {}, h('input'));
    closeOnBackdrop(dialog);
    showModal(dialog, live());
    expect(dialog.open).toBe(true);
    pointerDown($('input', dialog));
    expect(dialog.open).toBe(true);
    pointerDown(dialog);
    expect(dialog.isConnected).toBe(false);
  });
});

describe('openMenu', () => {
  function setup(extra: Partial<MenuItem> = {}, inside: HTMLElement = document.body) {
    const anchor = h('button', { type: 'button' }, 'More');
    inside.append(anchor);
    const picked = [vi.fn(), vi.fn(), vi.fn()] as const;
    const items: MenuItem[] = [
      { label: 'One', detail: 'the first', icon: 'signal', onSelect: picked[0] },
      { label: HOSTILE, onSelect: picked[1] },
      { label: 'Three', onSelect: picked[2], ...extra },
    ];
    const controller = new AbortController();
    anchor.focus();
    openMenu(anchor, items, controller.signal);
    const menu = $('[role=menu]');
    const entries = $$<HTMLButtonElement>('[role=menuitem]', menu);
    return { anchor, menu, entries, picked, controller };
  }

  const focused = (entries: HTMLElement[]) => entries.indexOf(document.activeElement as HTMLElement);

  it('lists the items, opens on the first one and says that the anchor is expanded', () => {
    const { anchor, menu, entries } = setup();
    expect(anchor.getAttribute('aria-expanded')).toBe('true');
    expect(menu.parentElement).toBe(document.body);
    expect(entries.map(textOf)).toEqual(['Onethe first', HOSTILE, 'Three']);
    expect(textOf($('small', menu))).toBe('the first');
    expect(entries.map((entry) => entry.getAttribute('tabindex'))).toEqual(['-1', '-1', '-1']);
    expect(menu.querySelector('img')).toBeNull();
    expect($$('svg', menu)).toHaveLength(1);
    expect(focused(entries)).toBe(0);
  });

  it('goes round with the arrow keys and jumps with Home and End', () => {
    const { menu, entries } = setup();
    const steps: [string, number][] = [
      ['ArrowDown', 1],
      ['ArrowDown', 2],
      ['ArrowDown', 0],
      ['ArrowUp', 2],
      ['ArrowUp', 1],
      ['Home', 0],
      ['End', 2],
    ];
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    for (const [key, index] of steps) {
      const event = press(document.activeElement as Element, key);
      expect([key, focused(entries)]).toEqual([key, index]);
      expect(event.defaultPrevented).toBe(true);
    }
    // The page never sees the keys that the menu used.
    expect(outside).not.toHaveBeenCalled();
    expect(menu.isConnected).toBe(true);
    document.removeEventListener('keydown', outside);
  });

  it.each([
    ['ArrowDown', 0],
    ['ArrowUp', 2],
  ])('starts at an end with %s when no item has focus', (key, index) => {
    const { menu, entries } = setup();
    (document.activeElement as HTMLElement).blur();
    press(menu, key);
    expect(focused(entries)).toBe(index);
  });

  it('leaves other keys alone', () => {
    const { menu } = setup();
    const event = press(menu, 'x');
    expect(event.defaultPrevented).toBe(false);
    expect(menu.isConnected).toBe(true);
  });

  it('closes on Escape and gives focus back to the anchor', () => {
    const { anchor, menu } = setup();
    const event = press(document.activeElement as Element, 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(menu.isConnected).toBe(false);
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(anchor);
  });

  it('closes on Tab and lets the browser move on from the button', () => {
    const { anchor, menu } = setup();
    const event = press(document.activeElement as Element, 'Tab');
    expect(event.defaultPrevented).toBe(false);
    expect(menu.isConnected).toBe(false);
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(anchor);
  });

  it('runs the chosen item once, after it has closed and focused the anchor', () => {
    const seen: unknown[] = [];
    const { anchor, menu, entries, picked } = setup({
      onSelect: () => seen.push(document.activeElement, document.querySelector('[role=menu]')),
    });
    entries[2]?.click();
    expect(seen).toEqual([anchor, null]);
    expect(menu.isConnected).toBe(false);
    for (const other of picked) expect(other).not.toHaveBeenCalled();
  });

  it.each([
    ['a press outside', () => pointerDown(document.body)],
    ['scrolling', () => document.body.dispatchEvent(new Event('scroll'))],
    ['resizing', () => window.dispatchEvent(new Event('resize'))],
  ])('closes on %s without taking focus', (_, happen) => {
    const { anchor, menu } = setup();
    happen();
    expect(menu.isConnected).toBe(false);
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).not.toBe(anchor);
  });

  it('stays open while something else on the page scrolls', () => {
    const { menu } = setup();
    const carousel = h('div');
    document.body.append(carousel);
    carousel.dispatchEvent(new Event('scroll'));
    expect(menu.isConnected).toBe(true);
  });

  it('stays open on a press on itself or on its anchor', () => {
    const { anchor, menu, entries } = setup();
    pointerDown(entries[1] as Element);
    pointerDown(anchor);
    expect(menu.isConnected).toBe(true);
  });

  it('closes when the feature ends', () => {
    const { anchor, menu, controller } = setup();
    controller.abort();
    expect(menu.isConnected).toBe(false);
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
  });

  it('stops listening once closed', () => {
    const { anchor } = setup();
    press(document.activeElement as Element, 'Escape');
    anchor.setAttribute('aria-expanded', 'untouched');
    pointerDown(document.body);
    window.dispatchEvent(new Event('resize'));
    document.dispatchEvent(new Event('scroll'));
    expect(anchor.getAttribute('aria-expanded')).toBe('untouched');
  });

  it('goes inside the dialog of its anchor, so that it is not behind the modal', () => {
    const dialog = openDialog('x', null, live());
    const { menu } = setup({}, dialog);
    expect(menu.parentElement).toBe(dialog);
  });

  it('copes with no items', () => {
    const anchor = h('button');
    document.body.append(anchor);
    openMenu(anchor, [], live());
    const menu = $('[role=menu]');
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) press(menu, key);
    press(menu, 'Escape');
    expect(menu.isConnected).toBe(false);
    expect(document.activeElement).toBe(anchor);
  });

  // A second press on the anchor is not a press "outside", and nothing closes the first menu.
  it('never has two menus under one button, also when it is pressed twice', () => {
    const anchor = h('button');
    document.body.append(anchor);
    const signal = live();
    anchor.addEventListener('click', () => openMenu(anchor, [{ label: 'One', onSelect: () => undefined }], signal));
    anchor.click();
    anchor.click();
    expect($$('[role=menu]').length).toBeLessThanOrEqual(1);
  });

  // Quick join reads storage before it opens its menu. A feature that ends in between
  // leaves a menu that no key, press or signal can remove.
  it('does not open for a feature that has already ended', () => {
    const anchor = h('button');
    openMenu(anchor, [{ label: 'One', onSelect: () => undefined }], AbortSignal.abort());
    expect(document.querySelector('[role=menu]')).toBeNull();
  });
});

describe('putNear', () => {
  // happy-dom lays nothing out: the sizes are given. The window is 1024 x 768.
  function place(anchor: DOMRect, size: { width: number; height: number }, gap?: number, above?: boolean) {
    const floating = h('div');
    const button = h('button');
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(anchor);
    vi.spyOn(floating, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, size.width, size.height));
    if (gap === undefined) putNear(floating, button);
    else putNear(floating, button, gap, above);
    return [floating.style.top, floating.style.left];
  }
  const size = { width: 200, height: 100 };

  it('goes under the anchor', () => {
    expect(place(new DOMRect(50.4, 100.4, 80, 30), size)).toEqual(['134px', '50px']);
    expect(place(new DOMRect(50, 100, 80, 30), size, 12)).toEqual(['142px', '50px']);
  });

  it('goes above when there is no room under it', () => {
    expect(place(new DOMRect(50, 700, 80, 30), size)).toEqual(['596px', '50px']);
  });

  it('goes above when that is asked for and there is room', () => {
    expect(place(new DOMRect(50, 300, 80, 30), size, 8, true)).toEqual(['192px', '50px']);
    expect(place(new DOMRect(50, 100, 80, 30), size, 8, true)).toEqual(['138px', '50px']);
  });

  it('is still in the window as a whole when there is room on neither side', () => {
    expect(place(new DOMRect(50, 60, 80, 30), { width: 200, height: 700 })).toEqual(['60px', '50px']);
    expect(place(new DOMRect(50, 60, 80, 30), { width: 200, height: 9000 })).toEqual(['8px', '50px']);
  });

  it('ends where the anchor ends when people read from the right', () => {
    const style = vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue({ direction: 'rtl' } as CSSStyleDeclaration);
    expect(place(new DOMRect(500, 100, 80, 30), size)).toEqual(['134px', '380px']);
    expect(place(new DOMRect(50, 100, 80, 30), size)).toEqual(['134px', '8px']);
    style.mockRestore();
  });

  describe('keeping off what is under the anchor', () => {
    const near = (anchor: DOMRect, height: number, rtl = false) => {
      const style = vi
        .spyOn(globalThis, 'getComputedStyle')
        .mockReturnValue({ direction: rtl ? 'rtl' : 'ltr' } as CSSStyleDeclaration);
      const floating = h('div');
      const link = h('a');
      vi.spyOn(link, 'getBoundingClientRect').mockReturnValue(anchor);
      vi.spyOn(floating, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, height));
      putNear(floating, link, 8, false, true);
      style.mockRestore();
      return [floating.style.top, floating.style.left];
    };

    it('goes above when there is room for all that may still come', () => {
      expect(near(new DOMRect(500, 400, 80, 20), 100)).toEqual(['292px', '500px']);
    });

    it('goes beside it where lines begin, at once, when there is not', () => {
      expect(near(new DOMRect(500, 200, 80, 20), 100)).toEqual(['200px', '292px']);
      expect(near(new DOMRect(500, 200, 80, 20), 300)).toEqual(['200px', '292px']);
      expect(near(new DOMRect(500, 200, 80, 20), 100, true)).toEqual(['200px', '588px']);
    });

    it('goes by the direction of the page, not of the window, which can run the other way', () => {
      const floating = h('div');
      const link = h('a');
      vi.spyOn(globalThis, 'getComputedStyle').mockImplementation(
        (element) => ({ direction: element === floating ? 'rtl' : 'ltr' }) as CSSStyleDeclaration,
      );
      vi.spyOn(link, 'getBoundingClientRect').mockReturnValue(new DOMRect(900, 200, 80, 20));
      vi.spyOn(floating, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 300));
      putNear(floating, link, 8, false, true);
      // Beside the link on the free side of the page, not under it on what comes next.
      expect([floating.style.top, floating.style.left]).toEqual(['200px', '692px']);
      vi.restoreAllMocks();
    });

    it('goes above as far as it fits where there is no room beside it, and under it only as the last choice', () => {
      expect(near(new DOMRect(100, 200, 80, 20), 100)).toEqual(['92px', '100px']);
    });

    it('starts at the edge where lines begin when it goes under, so that what is below the link stays free', () => {
      expect(near(new DOMRect(100, 200, 80, 20), 300)).toEqual(['228px', '8px']);
      expect(near(new DOMRect(900, 200, 80, 20), 300, true)).toEqual(['228px', '816px']);
    });
  });

  it('never leaves the window at the sides', () => {
    expect(place(new DOMRect(1000, 100, 20, 30), size)).toEqual(['134px', '816px']);
    expect(place(new DOMRect(-50, 100, 20, 30), size)).toEqual(['134px', '8px']);
    expect(place(new DOMRect(500, 100, 20, 30), { width: 2000, height: 10 })).toEqual(['134px', '8px']);
  });
});

describe('toast with a way back', () => {
  it('stays longer, and goes when it was used', () => {
    vi.useFakeTimers();
    const undo = vi.fn();
    toast('hidden', 'check', undo);
    vi.advanceTimersByTime(7000);
    expect($$('.rn-toast')).toHaveLength(1);
    $('.rn-toast button').click();
    expect(undo).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    expect($$('.rn-toast')).toHaveLength(0);
  });
});

describe('toast', () => {
  it('can offer something else to do, which takes the message away', () => {
    const more = vi.fn();
    toast('hidden', 'check', undefined, undefined, { label: 'More', onClick: more });
    byName('More').click();
    expect(more).toHaveBeenCalledOnce();
    expect($$('.rn-toast')).toEqual([]);
  });

  it('stays as long with something else to do as with a way back', () => {
    vi.useFakeTimers();
    toast('hidden', 'check', undefined, undefined, { label: 'More', onClick: () => undefined });
    vi.advanceTimersByTime(7999);
    expect($$('.rn-toast')).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect($$('.rn-toast')).toHaveLength(0);
  });

  it('can be taken away before its time, and takes no other one with it', () => {
    const first = toast('first');
    const second = toast('second');
    first();
    expect($$('.rn-toast').map(textOf)).toEqual(['second']);
    second();
    expect($$('.rn-toast')).toEqual([]);
  });

  it('says one thing at a time and leaves after 3.2 seconds', () => {
    vi.useFakeTimers();
    toast('first');
    vi.advanceTimersByTime(2000);
    toast(HOSTILE, 'warning');
    expect($$('.rn-toast').map(textOf)).toEqual([HOSTILE]);
    const note = $('.rn-toast');
    expect(note.querySelector('img')).toBeNull();
    // The timer of the first message must not take the second one away early.
    vi.advanceTimersByTime(3199);
    expect(note.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(note.isConnected).toBe(false);
  });

  it('is marked when it names a person, so that streamer mode covers the name', () => {
    toast('Ann has none', 'badge', undefined, 'person');
    expect($('.rn-toast').className).toBe('rn rn-toast rn-about-person');
    toast('saved');
    expect($('.rn-toast').className).toBe('rn rn-toast');
  });

  it('is read out by one region that was there before the text', () => {
    vi.useFakeTimers();
    toast('first');
    const region = $('[role=status]');
    expect(region.parentElement).toBe(document.body);
    expect(region.textContent).toBe('');
    vi.advanceTimersByTime(100);
    expect(region.textContent).toBe('first');
    // The same words twice have to be read twice.
    toast('first');
    expect(region.textContent).toBe('');
    vi.advanceTimersByTime(100);
    expect(region.textContent).toBe('first');
    expect($$('[role=status]')).toEqual([region]);
  });

  it('shows in the window on top when there are two', () => {
    const below = openDialog('one', null, live());
    const above = openDialog('two', null, live());
    toast('hello');
    expect($('.rn-toast').parentElement).toBe(above);
    above.close();
    toast('again');
    expect($('.rn-toast').parentElement).toBe(below);
  });

  it('stays with its way back when its window is closed, and goes on to the window below', () => {
    const below = openDialog('one', null, live());
    const above = openDialog('two', null, live());
    const undo = vi.fn();
    toast('removed', 'check', undo);
    above.close();
    expect($('.rn-toast').parentElement).toBe(below);
    below.close();
    expect($('.rn-toast').parentElement).toBe(document.body);
    byName('Undo').click();
    expect(undo).toHaveBeenCalledOnce();
  });

  it('does not come back with a window once it is gone', () => {
    const dialog = openDialog('x', null, live());
    toast('hello')();
    dialog.close();
    expect($$('.rn-toast')).toEqual([]);
  });

  it('shows inside an open dialog, above the backdrop', () => {
    const dialog = openDialog('x', null, live());
    toast('hello');
    expect($('.rn-toast').parentElement).toBe(dialog);
    dialog.close();
    toast('again');
    expect($('.rn-toast').parentElement).toBe(document.body);
  });
});

describe('copyText', () => {
  it('copies and says so', async () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await copyText(HOSTILE);
    expect(write).toHaveBeenCalledExactlyOnceWith(HOSTILE);
    expect(textOf($('.rn-toast'))).toBe('Copied');
  });

  it('says when the browser refuses', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await copyText('x');
    expect(textOf($('.rn-toast'))).toBe('Your browser did not allow copying');
  });
});
