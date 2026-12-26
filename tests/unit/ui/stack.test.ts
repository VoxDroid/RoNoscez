import { describe, expect, it, vi } from 'vitest';
import { Watcher, type Where } from '../../../src/core/watch.ts';
import { stack } from '../../../src/ui/stack.ts';
import { $, $$, page } from '../../support/feature.ts';

/** Places things the way the runtime does for one feature. */
function feature(watcher: Watcher, selector?: string) {
  const controller = new AbortController();
  return {
    stop: () => controller.abort(),
    place: (node: Element, where: Where, anchor: Element) =>
      watcher.keep(node, where, anchor, controller.signal, anchor.matches('.anchor') ? selector : undefined),
  };
}

const make = (id: string) => Object.assign(document.createElement('div'), { id });
const inside = () => $$('.column > *').map((child) => `${child.id}:${child.style.order}`);

describe('a column that features share', () => {
  it('is made once, next to the anchor, and each thing gets its number', () => {
    page('<main><p id="anchor"></p><p id="after"></p></main>');
    const watcher = new Watcher(document);
    stack(feature(watcher).place, 'before', $('#anchor'), 'column', 2, make('b'));
    stack(feature(watcher).place, 'before', $('#anchor'), 'column', 1, make('a'));
    expect($$('.column')).toHaveLength(1);
    expect($('#anchor').previousElementSibling).toBe($('.column'));
    expect($('.column').className).toBe('rn rn-stack column');
    expect(inside()).toEqual(['a:1', 'b:2']);
  });

  it('stays where it is when another thing joins, so the keyboard stays in it', () => {
    page('<main><p id="anchor"></p></main>');
    const watcher = new Watcher(document);
    stack(feature(watcher).place, 'after', $('#anchor'), 'column', 1, make('a'));
    const move = vi.spyOn($('#anchor'), 'after');
    stack(feature(watcher).place, 'after', $('#anchor'), 'column', 2, make('b'));
    expect(move).not.toHaveBeenCalled();
    expect(inside()).toEqual(['a:1', 'b:2']);
  });

  it('has the things in the order of their numbers in the page too, without moving what is there', () => {
    page('<main><p id="anchor"></p></main>');
    const watcher = new Watcher(document);
    stack(feature(watcher).place, 'after', $('#anchor'), 'column', 3, make('c'));
    const button = document.createElement('button');
    $('#c').append(button);
    button.focus();
    stack(feature(watcher).place, 'after', $('#anchor'), 'column', 1, make('a'));
    // Somebody arranged the page, which changes the order on the screen and not the numbers.
    $('#a').style.order = '9';
    stack(feature(watcher).place, 'after', $('#anchor'), 'column', 2, make('b'));
    expect($$('.column > *').map((child) => child.id)).toEqual(['a', 'b', 'c']);
    expect(document.activeElement).toBe(button);
  });

  it('puts nothing into a shared column for a feature that has ended', () => {
    page('<main><p id="anchor"></p></main>');
    const watcher = new Watcher(document);
    stack(feature(watcher).place, 'after', $('#anchor'), 'column', 2, make('b'));
    const gone = feature(watcher);
    const place = gone.place;
    gone.stop();
    stack(place, 'after', $('#anchor'), 'column', 1, make('a'));
    expect(inside()).toEqual(['b:2']);
  });

  it('stays one column when Roblox drew the anchor again while an answer was on its way', async () => {
    page('<main><p class="anchor"></p></main>');
    const watcher = new Watcher(document);
    const anchor = $('.anchor');
    const again = feature(watcher, '.anchor').place;
    stack(again, 'after', anchor, 'column', 2, make('b'));
    anchor.replaceWith(Object.assign(document.createElement('p'), { className: 'anchor' }));
    await vi.waitFor(() => expect($('.anchor').nextElementSibling).toBe($('.column')));
    // Who waited for an answer still holds the old anchor.
    stack(feature(watcher, '.anchor').place, 'after', anchor, 'column', 1, make('a'));
    expect($$('.column')).toHaveLength(1);
    expect(inside()).toEqual(['a:1', 'b:2']);
    expect($('.anchor').nextElementSibling).toBe($('.column'));
  });

  it('does not take a column of the same name from further in', () => {
    page('<main><p id="anchor"></p><div><div class="column" id="deeper"></div></div></main>');
    stack(feature(new Watcher(document)).place, 'after', $('#anchor'), 'column', 1, make('a'));
    expect($$('#deeper > *')).toHaveLength(0);
    expect($('#anchor').nextElementSibling?.firstElementChild?.id).toBe('a');
  });

  it('leaves with the last feature, and each takes only its own thing', () => {
    page('<main><p id="anchor"></p></main>');
    const watcher = new Watcher(document);
    const one = feature(watcher);
    const two = feature(watcher);
    stack(one.place, 'after', $('#anchor'), 'column', 1, make('a'));
    stack(two.place, 'after', $('#anchor'), 'column', 2, make('b'));
    one.stop();
    expect(inside()).toEqual(['b:2']);
    two.stop();
    expect($$('.column, #a, #b')).toHaveLength(0);
    expect(watcher.active).toBe(false);
  });

  it('gives back a way to take its thing out again', () => {
    page('<main><p id="anchor"></p></main>');
    const watcher = new Watcher(document);
    const remove = stack(feature(watcher).place, 'after', $('#anchor'), 'column', 1, make('a'));
    stack(feature(watcher).place, 'after', $('#anchor'), 'column', 2, make('b'));
    remove();
    expect(inside()).toEqual(['b:2']);
  });
});
