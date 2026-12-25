import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h } from '../../../src/core/dom.ts';
import { ASK, linkTo, PAUSE, peek, type Show } from '../../../src/ui/peek.ts';
import { $, $$, page, textOf } from '../../support/feature.ts';
import { hover } from '../features/home/fixtures.ts';

/** How long a window with buttons waits for the pointer. */
const WAY = 220;
let done = new AbortController();

beforeEach(() => {
  vi.useFakeTimers();
  done = new AbortController();
  page(
    '<div id="content"><a id="one" href="/badges/1/One"><b>One</b></a><a id="two" href="/badges/2/Two">Two</a>' +
      '<p id="gap"></p><button id="away">Away</button></div>',
  );
});

afterEach(() => done.abort());

type Draw = (id: number, show: Show) => Promise<unknown>;

const buttons = (...names: string[]) => names.map((name) => h('button', { type: 'button' }, name));
const WITH_BUTTONS: Draw = async (id, show) => show([h('strong', {}, `Window ${id}`), ...buttons('Play', 'Open')]);
const PLAIN: Draw = async (id, show) => show([h('strong', {}, `Window ${id}`)]);

function start(draw: Draw = PLAIN, reach?: boolean) {
  peek(
    {
      find: linkTo(/\/badges\/(\d+)(?:\/|$)/),
      draw: ({ id }, show) => draw(id, show),
      ...(reach === undefined ? {} : { reach }),
    },
    done.signal,
  );
}

const rest = () => vi.advanceTimersByTimeAsync(PAUSE + 10);
const windows = () => $$('.rn-peek');
const titles = () => windows().map((window) => textOf($('strong', window)));
const button = (name: string) => $$('.rn-peek button').find((each) => textOf(each) === name) as HTMLButtonElement;

/** A key, pressed where the focus is. Says whether the browser may still do what it does with it. */
function press(key: string, shiftKey = false): boolean {
  const target = document.activeElement as Element;
  return target.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
}

describe('the link that a window is about', () => {
  const find = linkTo(/\/badges\/(\d+)(?:\/|$)/);

  it('is found from anything inside of it, in the page and in what was added', () => {
    page('<div class="rn"><a id="ours" href="/de/badges/3">x</a></div>');
    expect(find($('b'))).toEqual({ link: $('#one'), id: 1 });
    expect(find($('#ours'))).toEqual({ link: $('#ours'), id: 3 });
  });

  it.each([
    ['no link', '<div id="content"><p class="x"></p></div>'],
    ['a link outside of the page', '<a class="x" href="/badges/3">x</a>'],
    ['a link to something else', '<div id="content"><a class="x" href="/games/3">x</a></div>'],
    ['the number nought', '<div id="content"><a class="x" href="/badges/0">x</a></div>'],
    ['a number that is too long', '<div id="content"><a class="x" href="/badges/99999999999999999999">x</a></div>'],
    ['a link in a window', '<div class="rn rn-peek"><a class="x" href="/badges/3">x</a></div>'],
  ])('is not %s', (_, html) => {
    document.body.innerHTML = html;
    expect(find($('.x'))).toBeNull();
  });

  it('is nothing outside of elements', () => {
    expect(find(document)).toBeNull();
  });
});

describe('one window, from card to card', () => {
  it('rises the first time, and after that simply is at the next card', async () => {
    start();
    hover($('#one'));
    await rest();
    expect(windows()[0]?.classList.contains('rn-still')).toBe(false);
    hover($('#two'));
    await vi.advanceTimersByTimeAsync(ASK + 5);
    expect(titles()).toEqual(['Window 2']);
    expect(windows()[0]?.classList.contains('rn-still')).toBe(true);
  });

  it('takes away the one that is still on its way out', async () => {
    const moving = vi.spyOn(Element.prototype, 'getAnimations');
    moving.mockReturnValue([{ finished: new Promise(() => undefined) } as unknown as Animation]);
    start();
    hover($('#one'));
    await rest();
    hover($('#two'));
    expect(windows()[0]?.classList.contains('rn-leaving')).toBe(true);
    await vi.advanceTimersByTimeAsync(ASK + 5);
    expect(titles()).toEqual(['Window 2']);
  });

  it('gets what is shown later, when it is open already', async () => {
    let show: Show = () => undefined;
    start(async (_, given) => {
      show = given;
      show([h('strong', {}, 'At first')]);
    });
    hover($('#one'));
    await rest();
    show([h('strong', {}, 'Later')]);
    expect(titles()).toEqual(['Later']);
    // Saying that something changed leaves what is there.
    const kept = $('.rn-peek strong');
    show();
    expect($('.rn-peek strong')).toBe(kept);
  });

  it('does not get what is shown late for the card before', async () => {
    const shows: Show[] = [];
    start(async (id, show) => {
      shows.push(show);
      show([h('strong', {}, `Window ${id}`)]);
    });
    hover($('#one'));
    await rest();
    hover($('#two'));
    await rest();
    shows[0]?.([h('strong', {}, 'Too late')]);
    expect(titles()).toEqual(['Window 2']);
  });

  it('shows nothing when there is nothing to show', async () => {
    start(async (_, show) => show());
    hover($('#one'));
    await rest();
    expect(windows()).toHaveLength(0);
  });

  it('goes when drawing fails, also after it showed', async () => {
    let fail: (reason: Error) => void = () => undefined;
    start((_, show) => {
      show([h('strong', {}, 'One')]);
      return new Promise((_resolve, reject) => (fail = reject));
    });
    hover($('#one'));
    await rest();
    fail(new Error('No answer'));
    await vi.advanceTimersByTimeAsync(5);
    expect(windows()).toHaveLength(0);
    expect($('#one').hasAttribute('aria-describedby')).toBe(false);
  });

  it('never comes when it all ends before', async () => {
    const draw = vi.fn(PLAIN);
    start(draw);
    hover($('#one'));
    done.abort();
    await rest();
    expect(draw).not.toHaveBeenCalled();
    expect(windows()).toHaveLength(0);
  });
});

describe('a window without buttons', () => {
  it('is a tip that the pointer goes past, and Tab goes on in the page', async () => {
    start(WITH_BUTTONS);
    $('#one').focus();
    await rest();
    expect(windows()[0]?.getAttribute('role')).toBe('tooltip');
    expect(press('Tab')).toBe(true);
    expect(document.activeElement).toBe($('#one'));
    hover($('.rn-peek strong'));
    $('#away').focus();
    expect(windows()).toHaveLength(0);
  });

  it('leaves as soon as the pointer does', async () => {
    start();
    hover($('#one'));
    await rest();
    hover($('#gap'));
    expect(windows()).toHaveLength(0);
  });
});

describe('a window with buttons', () => {
  async function open(draw: Draw = WITH_BUTTONS) {
    start(draw, true);
    $('#one').focus();
    await rest();
  }

  it('is a group that the pointer can get to', async () => {
    start(WITH_BUTTONS, true);
    hover($('#one'));
    await rest();
    expect(windows()[0]?.getAttribute('role')).toBe('group');
    expect(windows()[0]?.classList.contains('rn-reach')).toBe(true);
    hover($('#gap'));
    await vi.advanceTimersByTimeAsync(WAY - 1);
    hover(button('Play'));
    await vi.advanceTimersByTimeAsync(WAY * 3);
    expect(windows()).toHaveLength(1);
    hover($('#gap'));
    await vi.advanceTimersByTimeAsync(WAY);
    expect(windows()).toHaveLength(0);
  });

  it('is reached with Tab from its card, and left with Tab after the last button', async () => {
    await open();
    expect(press('Tab')).toBe(false);
    expect(document.activeElement).toBe(button('Play'));
    expect(press('Tab')).toBe(false);
    expect(document.activeElement).toBe(button('Open'));
    // The browser goes on from the card, to what comes after it in the page.
    expect(press('Tab')).toBe(true);
    expect(document.activeElement).toBe($('#one'));
    expect(windows()).toHaveLength(1);
  });

  it('is left backwards to its card', async () => {
    await open();
    press('Tab');
    press('Tab');
    expect(press('Tab', true)).toBe(false);
    expect(document.activeElement).toBe(button('Play'));
    expect(press('Tab', true)).toBe(false);
    expect(document.activeElement).toBe($('#one'));
    expect(windows()).toHaveLength(1);
  });

  it('leaves Shift and Tab on the card alone, and Tab somewhere else', async () => {
    await open();
    expect(press('Tab', true)).toBe(true);
    expect(document.activeElement).toBe($('#one'));
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    expect($('#gap').dispatchEvent(event)).toBe(true);
    expect(document.activeElement).toBe($('#one'));
  });

  it('leaves Tab alone when it has nothing to press', async () => {
    await open(PLAIN);
    expect(press('Tab')).toBe(true);
    expect(document.activeElement).toBe($('#one'));
  });

  it('skips buttons that cannot be pressed', async () => {
    await open(async (_, show) => show([h('button', { type: 'button', disabled: true }, 'No'), ...buttons('Yes')]));
    press('Tab');
    expect(document.activeElement).toBe(button('Yes'));
  });

  it.each([
    ['inside of it', true],
    ['on its card', false],
  ])('closes on Escape, with the focus %s, and leaves the focus on the card', async (_, inside) => {
    await open();
    if (inside) press('Tab');
    press('Escape');
    expect(windows()).toHaveLength(0);
    expect(document.activeElement).toBe($('#one'));
    // Nothing is left that would take keys of the page.
    expect(press('Tab')).toBe(true);
  });

  it('does not come at all when Escape is pressed before it is there', async () => {
    start(WITH_BUTTONS, true);
    hover($('#one'));
    await vi.advanceTimersByTimeAsync(20);
    press('Escape');
    await rest();
    expect(windows()).toHaveLength(0);
  });

  it('does not take the focus from somewhere else on Escape', async () => {
    start(WITH_BUTTONS, true);
    hover($('#one'));
    await rest();
    $('#gap').tabIndex = 0;
    press('Escape');
    expect(windows()).toHaveLength(0);
    expect(document.activeElement).toBe(document.body);
  });

  it('stays while the keyboard is in it, also when the page moves under the mouse', async () => {
    await open();
    press('Tab');
    hover($('#two'));
    expect(titles()).toEqual(['Window 1']);
  });

  describe('when more comes while the keyboard is in it', () => {
    let show: Show = () => undefined;
    const link = (name: string, href: string) => h('a', { href }, name);
    async function at(name: string) {
      await open(async (_, given) => {
        show = given;
        show([...buttons('Join'), link('Open', '/communities/7')]);
      });
      press('Tab');
      if (name === 'Open') press('Tab');
    }

    it.each([
      ['button', 'Join'],
      ['link', 'Open'],
    ])('keeps the focus on the same %s, though another one came before it', async (_, name) => {
      await at(name);
      const renamed = link(name === 'Open' ? 'Ask to join' : 'Open', '/communities/7');
      show([...buttons('Play', 'Join'), renamed]);
      expect(textOf(document.activeElement)).toBe(name === 'Open' ? 'Ask to join' : name);
      expect(windows()).toHaveLength(1);
    });

    it('gives the focus back to the card when that button is gone', async () => {
      await at('Join');
      show([link('Open', '/communities/7')]);
      expect(document.activeElement).toBe($('#one'));
      expect(windows()).toHaveLength(1);
    });

    it('leaves the focus on the card where it is', async () => {
      await at('Join');
      $('#one').focus();
      show([...buttons('Play')]);
      expect(document.activeElement).toBe($('#one'));
    });
  });
});
