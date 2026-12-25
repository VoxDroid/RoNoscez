import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onCard } from '../../../src/ui/hover.ts';
import { $, page } from '../../support/feature.ts';
import { hover } from '../features/home/fixtures.ts';

const WAY = 200;
let done = new AbortController();

beforeEach(() => {
  vi.useFakeTimers();
  done = new AbortController();
  page(
    '<div id="row"><a id="one" href="#1"><b>One</b></a><a id="two" href="#2">Two</a></div>' +
      '<button id="added">Play</button><button id="away">Away</button><div id="other"></div>',
  );
});

afterEach(() => done.abort());

/** Follows the two links of the page, with one button that was added for them. */
function follow(linger?: number) {
  const log: string[] = [];
  onCard(
    {
      find: (target) => {
        const link = target instanceof Element ? target.closest<HTMLAnchorElement>('a') : null;
        return link && { link };
      },
      enter: ({ link }) => log.push(`enter ${link.id}`),
      leave: () => log.push('leave'),
      moved: () => log.push('moved'),
      inside: (node) => node === $('#added'),
      ...(linger === undefined ? {} : { linger }),
    },
    done.signal,
  );
  return log;
}

const scroll = (target: EventTarget) => target.dispatchEvent(new Event('scroll'));

describe('following the pointer from card to card', () => {
  it('enters a card once, and leaves it for another one or for nothing', () => {
    const log = follow();
    hover($('b'));
    hover($('#one'));
    hover($('#two'));
    hover($('#away'));
    hover($('#away'));
    expect(log).toEqual(['enter one', 'leave', 'enter two', 'leave']);
  });

  it('takes no notice of events that a page made', () => {
    const log = follow();
    Object.defineProperty(Event.prototype, 'isTrusted', { value: false, configurable: true, writable: true });
    hover($('#one'));
    expect(log).toEqual([]);
  });

  it('stays while the pointer is on what was added', () => {
    const log = follow();
    hover($('#one'));
    hover($('#added'));
    expect(log).toEqual(['enter one']);
  });
});

describe('a way from the card to what was added', () => {
  it('waits that long before it leaves, however far the pointer goes on', async () => {
    const log = follow(WAY);
    hover($('#one'));
    hover($('#away'));
    await vi.advanceTimersByTimeAsync(WAY - 50);
    hover($('#other'));
    await vi.advanceTimersByTimeAsync(49);
    expect(log).toEqual(['enter one']);
    await vi.advanceTimersByTimeAsync(1);
    expect(log).toEqual(['enter one', 'leave']);
    // And it can be entered again.
    hover($('#one'));
    hover($('#away'));
    await vi.advanceTimersByTimeAsync(WAY);
    expect(log).toEqual(['enter one', 'leave', 'enter one', 'leave']);
  });

  it.each([
    ['what was added', '#added'],
    ['the card', '#one'],
  ])('is over when the pointer gets to %s', async (_, where) => {
    const log = follow(WAY);
    hover($('#one'));
    hover($('#away'));
    await vi.advanceTimersByTimeAsync(WAY - 1);
    hover($(where));
    await vi.advanceTimersByTimeAsync(WAY * 2);
    expect(log).toEqual(['enter one']);
  });

  it('ends at once when the pointer gets to another card', async () => {
    const log = follow(WAY);
    hover($('#one'));
    hover($('#away'));
    hover($('#two'));
    await vi.advanceTimersByTimeAsync(WAY * 2);
    expect(log).toEqual(['enter one', 'leave', 'enter two']);
  });

  it('is not for the keyboard, which is somewhere else at once', () => {
    const log = follow(WAY);
    $('#one').focus();
    $('#away').focus();
    expect(log).toEqual(['enter one', 'leave']);
  });

  it('leaves once when it all ends on the way, and nothing comes later', async () => {
    const log = follow(WAY);
    hover($('#one'));
    hover($('#away'));
    done.abort();
    await vi.advanceTimersByTimeAsync(WAY * 2);
    expect(log).toEqual(['enter one', 'leave']);
  });
});

describe('a card that somebody is at with the keyboard', () => {
  const move = (element: Element) => element.dispatchEvent(new Event('pointermove', { bubbles: true }));

  it.each(['#one', '#added'])('keeps it until the mouse really moves, with the focus on %s', (focused) => {
    const log = follow(WAY);
    $('#one').focus();
    $(focused).focus();
    hover($('#two'));
    expect(log).toEqual(['enter one']);
    move($('#two'));
    expect(log).toEqual(['enter one', 'leave', 'enter two']);
  });

  it('goes along when the page scrolls to it', () => {
    const log = follow();
    $('#one').focus();
    scroll($('#row'));
    expect(log).toEqual(['enter one', 'moved']);
  });
});

describe('scrolling', () => {
  it('ends what belongs to a card that moves away, and nothing else', () => {
    const log = follow();
    scroll(document);
    hover($('#one'));
    scroll($('#other'));
    expect(log).toEqual(['enter one']);
    scroll($('#row'));
    expect(log).toEqual(['enter one', 'leave']);
  });
});
