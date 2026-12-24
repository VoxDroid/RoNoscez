import { describe, expect, it, vi } from 'vitest';
import { followPerson } from '../../../src/core/person.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

function card(html: string): Element {
  document.body.innerHTML = html;
  return document.body.firstElementChild as Element;
}

describe('followPerson', () => {
  it('tells whom a card is about, by its link or its id', () => {
    const show = vi.fn();
    const { signal } = new AbortController();
    followPerson(card('<li id="5"><a href="https://www.roblox.com/users/6/profile">x</a></li>'), signal, show);
    followPerson(card('<li id="5"></li>'), signal, show);
    followPerson(card('<li id="abc"><a href="/users/friends">x</a></li>'), signal, show);
    followPerson(card('<li></li>'), signal, show);
    expect(show.mock.calls.map(([id]) => id)).toEqual([6, 5]);
  });

  it('ends one person and starts the next when Roblox uses the card again', async () => {
    const seen: [number, AbortSignal][] = [];
    const all = new AbortController();
    const element = card('<li id="1"><a href="/users/1/profile">x</a></li>');
    followPerson(element, all.signal, (id, signal) => seen.push([id, signal]));
    element.append('something else');
    await settle();
    expect(seen).toHaveLength(1);
    element.id = '2';
    element.firstElementChild?.setAttribute('href', '/users/2/profile');
    await vi.waitFor(() =>
      expect(seen.map(([id, signal]) => [id, signal.aborted])).toEqual([
        [1, true],
        [2, false],
      ]),
    );
    element.id = '';
    element.firstElementChild?.remove();
    await vi.waitFor(() => expect(seen.map(([, signal]) => signal.aborted)).toEqual([true, true]));
    element.id = '3';
    await vi.waitFor(() => expect(seen).toHaveLength(3));
    all.abort();
    expect(seen[2]?.[1].aborted).toBe(true);
    element.id = '4';
    await settle();
    expect(seen).toHaveLength(3);
  });
});
