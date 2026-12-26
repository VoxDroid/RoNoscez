import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h } from '../../../src/core/dom.ts';
import { AWAY, Watcher } from '../../../src/core/watch.ts';

let watcher: Watcher;
let controller: AbortController;
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

beforeEach(() => {
  watcher = new Watcher();
  controller = new AbortController();
});
afterEach(() => controller.abort());

describe('each', () => {
  it('finds what is there, what comes later and what comes deep inside something else', async () => {
    const found: string[] = [];
    document.body.append(h('i', { class: 'x', id: 'a' }));
    watcher.each('.x', (element) => found.push(element.id), controller.signal);
    expect(found).toEqual(['a']);
    document.body.append(h('i', { class: 'x', id: 'b' }), h('div', {}, h('p', {}, h('i', { class: 'x', id: 'c' }))), 'text');
    await settle();
    expect(found).toEqual(['a', 'b', 'c']);
  });

  it('reports an element once, even when it is moved', async () => {
    const found = vi.fn();
    const element = h('i', { class: 'x' });
    watcher.each('.x', found, controller.signal);
    document.body.append(element);
    await settle();
    document.body.prepend(element);
    await settle();
    expect(found).toHaveBeenCalledOnce();
  });

  it('ignores what was taken out again at once', async () => {
    const found = vi.fn();
    watcher.each('.x', found, controller.signal);
    const element = h('i', { class: 'x' });
    document.body.append(element);
    element.remove();
    await settle();
    expect(found).not.toHaveBeenCalled();
  });

  it('serves several watches, each with its own matches', async () => {
    const one = vi.fn();
    const two = vi.fn();
    watcher.each('.x', one, controller.signal);
    watcher.each('b', two, controller.signal);
    const x = h('i', { class: 'x' });
    const b = h('b', { class: 'x' });
    document.body.append(x, b);
    await settle();
    expect(one.mock.calls).toEqual([[x], [b]]);
    expect(two.mock.calls).toEqual([[b]]);
  });

  it('stops with its signal and rests when nobody is watching', async () => {
    const found = vi.fn();
    watcher.each('.x', found, controller.signal);
    expect(watcher.active).toBe(true);
    controller.abort();
    expect(watcher.active).toBe(false);
    document.body.append(h('i', { class: 'x' }));
    await settle();
    expect(found).not.toHaveBeenCalled();
    watcher.each('.x', found, controller.signal);
    expect(found).not.toHaveBeenCalled();
  });

  it('a watch that ends inside another one is not called any more', async () => {
    const second = new AbortController();
    const late = vi.fn();
    watcher.each('.x', () => second.abort(), controller.signal);
    watcher.each('.x', late, second.signal);
    document.body.append(h('i', { class: 'x' }));
    await settle();
    expect(late).not.toHaveBeenCalled();
  });
});

describe('the observer', () => {
  it('watches the page once while something needs it, and rests as soon as nothing does', () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const second = new AbortController();
    watcher.each('.x', () => undefined, controller.signal);
    const takeOut = watcher.keep(h('p'), 'append', document.body, second.signal);
    watcher.each('.y', () => undefined, second.signal);
    expect(observe).toHaveBeenCalledOnce();
    second.abort();
    expect(watcher.active).toBe(true);
    expect(disconnect).not.toHaveBeenCalled();
    controller.abort();
    expect(watcher.active).toBe(false);
    expect(disconnect).toHaveBeenCalledOnce();
    takeOut();
  });
});

describe('first', () => {
  it('waits for the first match and then stops looking', async () => {
    const waiting = watcher.first('.x', controller.signal);
    const element = h('i', { class: 'x' });
    document.body.append(element, h('i', { class: 'x' }));
    expect(await waiting).toBe(element);
    expect(watcher.active).toBe(false);
  });

  it('takes what is already there, even when there are more', async () => {
    document.body.append(h('i', { class: 'x', id: 'a' }), h('i', { class: 'x', id: 'b' }));
    expect((await watcher.first('.x', controller.signal))?.id).toBe('a');
  });

  it('gives null when it ends first', async () => {
    const waiting = watcher.first('.x', controller.signal);
    controller.abort();
    expect(await waiting).toBeNull();
    expect(await watcher.first('.x', controller.signal)).toBeNull();
  });
});

describe('keep', () => {
  it('puts a node back when the page drops it', async () => {
    const anchor = h('div');
    const node = h('p');
    document.body.append(anchor);
    watcher.keep(node, 'after', anchor, controller.signal);
    expect(anchor.nextSibling).toBe(node);
    node.remove();
    await settle();
    expect(anchor.nextSibling).toBe(node);
    controller.abort();
    expect(node.isConnected).toBe(false);
    expect(watcher.active).toBe(false);
  });

  it('moves to the new anchor when the page replaced the old one', async () => {
    const node = h('p');
    const anchor = h('div', { class: 'home' });
    document.body.append(anchor);
    watcher.keep(node, 'prepend', anchor, controller.signal, '.home');
    anchor.remove();
    await settle();
    expect(node.isConnected).toBe(false);
    const next = h('div', { class: 'home' }, h('i'));
    document.body.append(next);
    await settle();
    expect(next.firstChild).toBe(node);
  });

  it('takes the new anchor at once for who still holds the old one', async () => {
    const old = h('header');
    document.body.append(old);
    old.replaceWith(h('header'));
    const node = h('i');
    watcher.keep(node, 'append', old, controller.signal, 'header');
    expect(node.parentElement).toBe(document.querySelector('header'));
    document.querySelector('header')?.remove();
    const other = h('i');
    watcher.keep(other, 'append', old, controller.signal, 'header');
    expect(other.parentElement).toBe(old);
  });

  it('lets go of a node when it does not know where else to put it', async () => {
    const node = h('p');
    const anchor = h('div');
    document.body.append(anchor);
    watcher.keep(node, 'after', anchor, controller.signal);
    anchor.remove();
    node.remove();
    document.body.append(h('div'));
    await settle();
    expect(node.parentElement).toBeNull();
    expect(watcher.active).toBe(false);
  });

  it('leaves a node where it is when Roblox takes it away with its surroundings and puts them back', async () => {
    const node = h('p');
    const anchor = h('b');
    const header = h('div', {}, anchor);
    document.body.append(header);
    watcher.keep(node, 'after', anchor, controller.signal);
    header.remove();
    document.body.append(h('div'));
    await settle();
    document.body.append(header);
    await settle();
    expect(node.isConnected).toBe(true);
    controller.abort();
    expect(node.isConnected).toBe(false);
  });

  it('stays at the end while the rest of the page is still coming in', async () => {
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const anchor = h('div', {}, h('i'));
    const node = h('p', { class: 'rn' });
    document.body.append(anchor);
    watcher.keep(node, 'end', anchor, controller.signal);
    for (let piece = 0; piece < 8; piece++) {
      anchor.append(h('b'));
      await settle();
      expect(anchor.lastElementChild).toBe(node);
    }
    // Afterwards it has as many tries as everything else.
    state.mockReturnValue('complete');
    for (let piece = 0; piece < 5; piece++) {
      anchor.append(h('b'));
      await settle();
      expect(anchor.lastElementChild).toBe(node);
    }
    anchor.append(h('b'));
    await settle();
    expect(anchor.lastElementChild).not.toBe(node);
    controller.abort();
    expect(node.isConnected).toBe(false);
  });

  it.each([
    ['before', 'after'],
    ['after', 'before'],
    ['prepend', 'prepend'],
  ] as const)('comes back when Roblox puts something in between: %s', async (where, between) => {
    const anchor = h('div', {}, h('i'));
    const node = h('p', { class: 'rn' });
    const other = h('p', { class: 'rn' });
    document.body.append(h('div', {}, h('u'), anchor, h('u')));
    watcher.keep(node, where, anchor, controller.signal);
    // What another feature adds is no reason to move.
    if (where === 'prepend') anchor.prepend(other);
    else node[between](other);
    await settle();
    const steps = () => [...(node.parentElement as Element).children].map((child) => child.tagName + (child === node ? '!' : ''));
    const before = steps();
    if (where === 'prepend') anchor.prepend(h('b'));
    else anchor[where](h('b'));
    await settle();
    expect(steps().filter((name) => name !== 'B')).toHaveLength(before.length);
    const beside =
      where === 'before'
        ? anchor.previousElementSibling
        : where === 'after'
          ? anchor.nextElementSibling
          : anchor.firstElementChild;
    expect(beside).toBe(node);
  });

  it('goes along when Roblox replaces or moves the anchor and leaves the node behind', async () => {
    const node = h('p', { class: 'rn' });
    const anchor = h('div', { class: 'badges' });
    const parent = h('section', {}, h('i'), anchor);
    document.body.append(parent);
    watcher.keep(node, 'before', anchor, controller.signal, '.badges');
    anchor.remove();
    await settle();
    expect(node.isConnected).toBe(true);
    const next = h('div', { class: 'badges' });
    parent.append(h('b'), next);
    await settle();
    expect(next.previousElementSibling).toBe(node);
    const elsewhere = h('section');
    document.body.append(elsewhere);
    elsewhere.append(next);
    await settle();
    expect(next.previousElementSibling).toBe(node);
  });

  it('leaves the end to other features, and to somebody who is typing', async () => {
    const field = h('input');
    const node = h('p', { class: 'rn' }, field);
    const anchor = h('div');
    document.body.append(anchor);
    watcher.keep(node, 'end', anchor, controller.signal);
    const other = h('p', { class: 'rn' });
    anchor.append(other, h('script'));
    await settle();
    expect(anchor.firstElementChild).toBe(node);
    field.focus();
    anchor.append(h('b'));
    await settle();
    expect(anchor.firstElementChild).toBe(node);
    field.blur();
    anchor.append(h('b'));
    await settle();
    expect(anchor.lastElementChild).toBe(node);
  });

  it('gives up after five times instead of fighting the page', async () => {
    const anchor = h('div');
    const node = h('p');
    document.body.append(anchor);
    watcher.keep(node, 'before', anchor, controller.signal);
    for (let times = 0; times < 5; times++) {
      node.remove();
      await settle();
      expect(node.isConnected).toBe(true);
    }
    node.remove();
    await settle();
    expect(node.isConnected).toBe(false);
    expect(watcher.active).toBe(false);
  });

  it('goes on all day when that happens only now and then', async () => {
    let now = 1e12;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const node = h('b', {});
    watcher.keep(node, 'append', document.body, controller.signal);
    for (let time = 0; time < 12; time++) {
      now += AWAY;
      node.remove();
      await settle();
      expect(node.isConnected).toBe(true);
    }
  });

  it('lets go of what left with its surroundings and does not come back', async () => {
    let now = 1e12;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const anchor = h('div', {});
    document.body.append(anchor);
    const node = h('b', {});
    watcher.keep(node, 'append', anchor, controller.signal);
    anchor.remove();
    await settle();
    now += AWAY - 1;
    document.body.append(h('i', {}));
    await settle();
    expect([node.parentNode, watcher.active]).toEqual([anchor, true]);
    // It was back for a moment, so the time begins again.
    document.body.append(anchor);
    await settle();
    anchor.remove();
    await settle();
    now += AWAY - 1;
    document.body.append(h('i', {}));
    await settle();
    expect(watcher.active).toBe(true);
    now += 1;
    document.body.append(h('i', {}));
    await settle();
    expect([node.parentNode, watcher.active]).toEqual([null, false]);
  });

  it('leaves a node that several share until the last one is done with it', () => {
    const node = h('b', {});
    const other = new AbortController();
    watcher.keep(node, 'append', document.body, controller.signal);
    for (let time = 0; time < 7; time++) watcher.keep(node, 'append', document.body, controller.signal)();
    watcher.keep(node, 'append', document.body, other.signal);
    controller.abort();
    expect(node.isConnected).toBe(true);
    other.abort();
    expect([node.isConnected, watcher.active]).toEqual([false, false]);
  });

  // Putting something in again, even where it was, takes the keyboard out of it.
  it.each(['before', 'after', 'prepend', 'append'] as const)('leaves alone what is already where %s would put it', (where) => {
    const anchor = h('div');
    const node = h('p');
    document.body.append(h('i'), anchor, h('i'));
    watcher.keep(node, where, anchor, controller.signal);
    // The made-up browser does not report every move, so the call itself is watched.
    const insert = vi.spyOn(anchor, where);
    watcher.keep(node, where, anchor, controller.signal);
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([
    ['before', (anchor: Element) => anchor.previousElementSibling],
    ['after', (anchor: Element) => anchor.nextElementSibling],
    ['prepend', (anchor: Element) => anchor.firstElementChild],
    ['append', (anchor: Element) => anchor.lastElementChild],
  ] as const)('uses %s for what is somewhere else', (where, found) => {
    const anchor = h('div', {}, h('i'));
    const node = h('p');
    document.body.append(node, h('i'), anchor, h('i'));
    watcher.keep(node, where, anchor, controller.signal);
    expect(found(anchor)).toBe(node);
  });

  it('takes it out for good on request', async () => {
    const node = h('p');
    const takeOut = watcher.keep(node, 'append', document.body, controller.signal);
    takeOut();
    await settle();
    expect(node.isConnected).toBe(false);
    expect(watcher.active).toBe(false);
  });

  it('does nothing after the end', () => {
    controller.abort();
    const node = h('p');
    watcher.keep(node, 'append', document.body, controller.signal)();
    expect(node.isConnected).toBe(false);
  });
});

describe('leaving', () => {
  it('says once when an element is out of the page for good', async () => {
    let now = 1e12;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const gone = vi.fn();
    const card = h('i', {});
    document.body.append(card);
    watcher.leaving(card, controller.signal, gone);
    card.remove();
    await settle();
    now += AWAY / 2;
    document.body.append(card);
    await settle();
    card.remove();
    await settle();
    now += AWAY - 1;
    document.body.append(h('b', {}));
    await settle();
    expect(gone).not.toHaveBeenCalled();
    now += 1;
    document.body.append(h('b', {}));
    await settle();
    expect(gone).toHaveBeenCalledOnce();
    expect(watcher.active).toBe(false);
  });

  it('is quiet when its signal ends first', async () => {
    const gone = vi.fn();
    watcher.leaving(h('i', {}), controller.signal, gone);
    expect(watcher.active).toBe(true);
    controller.abort();
    expect(watcher.active).toBe(false);
    watcher.leaving(h('i', {}), controller.signal, gone);
    expect(watcher.active).toBe(false);
    expect(gone).not.toHaveBeenCalled();
  });
});
