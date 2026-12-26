import { describe, expect, it, vi } from 'vitest';
import { h } from '../../../src/core/dom.ts';
import { Watcher } from '../../../src/core/watch.ts';
import { at, shelf } from '../../../src/ui/shelf.ts';
import { $, $$, page, run } from '../../support/feature.ts';

/** Places things the way the runtime does for one feature. */
function feature(watcher: Watcher, selector?: string) {
  const controller = new AbortController();
  return {
    stop: () => controller.abort(),
    place: (node: Element, where: 'end' | 'append', anchor: Element) =>
      watcher.keep(node, where as never, anchor, controller.signal, anchor.matches('.header') ? selector : undefined),
  };
}
const part = (name: string, place?: Parameters<typeof at>[0]) => {
  const element = h('b', {}, name);
  return place ? at(place, element) : element;
};
/** What is in the row, in the order in which the Tab key and screen readers go through it. */
const row = () => $$('.rn-shelf > *').map((each) => each.textContent);

describe('the row under a heading', () => {
  it('is one row, with each thing on its own in the order of its place, whichever comes first', () => {
    page('<div class="header"></div>');
    const watcher = new Watcher(document);
    shelf(feature(watcher).place, $('.header'), part('note', 'notes'));
    shelf(feature(watcher).place, $('.header'), [part('since', 'friendsSince'), part('mutual', 'mutual')], false);
    shelf(feature(watcher).place, $('.header'), part('label', 'label'), part('star', 'favorite'));
    shelf(feature(watcher).place, $('.header'), part('online'));
    expect($$('.rn-shelf')).toHaveLength(1);
    expect(row()).toEqual(['online', 'since', 'label', 'mutual', 'star', 'note']);
  });

  it('does not move what is there, so that the keyboard stays on it', () => {
    page('<div class="header"></div>');
    const watcher = new Watcher(document);
    const first = feature(watcher);
    const button = at('mutual', h('button', {}, 'mutual'));
    shelf(first.place, $('.header'), button);
    button.focus();
    shelf(feature(watcher).place, $('.header'), part('id', 'id'));
    shelf(first.place, $('.header'), button);
    expect(document.activeElement).toBe(button);
    expect(row()).toEqual(['id', 'mutual']);
  });

  it('takes each thing out with its feature, and nothing is added for one that has ended', () => {
    page('<div class="header"></div>');
    const watcher = new Watcher(document);
    const one = feature(watcher);
    const two = feature(watcher);
    shelf(one.place, $('.header'), part('mutual', 'mutual'));
    shelf(two.place, $('.header'), part('id', 'id'));
    one.stop();
    expect(row()).toEqual(['id']);
    shelf(one.place, $('.header'), part('late', 'joined'));
    expect(row()).toEqual(['id']);
  });

  it('stays one row when Roblox drew the heading again while an answer was on its way', async () => {
    page('<div class="header"></div>');
    const watcher = new Watcher(document);
    const header = $('.header');
    shelf(feature(watcher, '.header').place, header, part('member', 'member'));
    header.replaceWith(h('div', { class: 'header' }));
    await vi.waitFor(() => expect($$('.header > .rn-shelf')).toHaveLength(1));
    // Who waited for an answer still holds the old heading.
    shelf(feature(watcher, '.header').place, header, part('rank', 'ranks'));
    expect($$('.rn-shelf')).toHaveLength(1);
    expect(row()).toEqual(['member', 'rank']);
    expect($('.rn-shelf').parentElement).toBe($('.header'));
  });

  it('is found by every feature of a community after that', async () => {
    page('<div class="group-profile-header"><h1>Name</h1></div>');
    let answer: () => void = () => undefined;
    const asked = new Promise<void>((resolve) => (answer = resolve));
    const running = await run('communityRanks', '/communities/7/x', {
      'groups /v1/groups/7/roles': () => asked.then(() => ({ roles: [{ name: 'Fan', rank: 1, memberCount: 3 }] })),
    });
    $('.group-profile-header').replaceWith(h('div', { class: 'group-profile-header' }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    $('.group-profile-header').append(h('div', { class: 'rn rn-pills rn-shelf' }));
    answer();
    await vi.waitFor(() => expect($$('.rn-shelf > *')).toHaveLength(1));
    expect($$('.rn-shelf')).toHaveLength(1);
    expect(running.errors).toEqual([]);
  });
});
