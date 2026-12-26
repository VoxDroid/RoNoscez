import { describe, expect, it, vi } from 'vitest';
import { type Card, cardAt } from '../../../../src/features/home/card.ts';
import { type CardListener, onCard } from '../../../../src/ui/hover.ts';
import { $, page } from '../../../support/feature.ts';
import { addCard, addElsewhere, hover } from './fixtures.ts';

describe('cardAt', () => {
  it('reads the experience from any element inside the card link', () => {
    const link = addCard(20, '  Tower of Testing  ');
    for (const target of [link, $('img', link), $('.game-card-name', link)]) {
      expect(cardAt(target)).toEqual({ link, placeId: 20, name: 'Tower of Testing', thumb: $('.game-card-thumb-container') });
    }
  });

  it('does not take a name of any length', () => {
    expect(cardAt(addCard(20, 'x'.repeat(5000)))?.name).toHaveLength(200);
  });

  it('finds nothing where there is no card', () => {
    addCard(20, 'Name');
    expect(cardAt(null)).toBeNull();
    expect(cardAt(document)).toBeNull();
    expect(cardAt(window)).toBeNull();
    expect(cardAt($('.game-card-name').firstChild)).toBeNull();
    expect(cardAt(addElsewhere())).toBeNull();
    expect(cardAt($('li'))).toBeNull();
  });

  it.each([
    ['a link that is not to an experience', '/games/start?placeId=20'],
    ['an id that is not a number', '/games/abc/Name'],
    ['a number with letters after it', '/games/20abc/Name'],
    ['the id zero', '/games/0/Name'],
    ['an id that JavaScript cannot hold', '/games/99999999999999999999/Name'],
    ['the id only in the query', '/catalog?from=/games/20/'],
  ])('refuses %s', (_, href) => {
    page(`<a href="${href}"><img><div class="game-card-name">Name</div></a>`);
    expect(cardAt($('a'))).toBeNull();
  });

  it('refuses the picture in the menu on the left', () => {
    page('<div class="left-nav"><ul><li><a href="/games/20/event"><img></a></li></ul></div>');
    expect(cardAt($('.left-nav img'))).toBeNull();
  });

  it('refuses a text link without a picture', () => {
    page('<a href="/games/20/Name"><span class="game-card-name">Name</span></a>');
    expect(cardAt($('a'))).toBeNull();
  });

  it('accepts addresses without a slash at the end and with a language in front', () => {
    page('<a id="short" href="https://www.roblox.com/games/21"><img></a>');
    page('<a id="german" href="https://www.roblox.com/de/games/22/Name?x=1"><img></a>');
    expect(cardAt($('#short'))?.placeId).toBe(21);
    expect(cardAt($('#german'))?.placeId).toBe(22);
  });

  it('takes the name from the title element, else from the hint of the link', () => {
    page('<a id="a" href="/games/1/x" title="Hint"><img><span class="game-name-title">Written</span></a>');
    page('<a id="b" href="/games/2/x" title="  Hint  "><div class="thumbnail-2d-container"></div></a>');
    page('<a id="c" href="/games/3/x"><img></a>');
    expect(cardAt($('#a'))?.name).toBe('Written');
    expect(cardAt($('#b'))).toMatchObject({ name: 'Hint', thumb: $('#b .thumbnail-2d-container') });
    expect(cardAt($('#c'))?.name).toBe('');
  });
});

describe('onCard', () => {
  function follow(inside: CardListener<Card>['inside'] = () => false) {
    const calls: string[] = [];
    const controller = new AbortController();
    const enter = (card: Card) => calls.push(`enter ${card.placeId}`);
    const listener = { find: cardAt, enter, leave: () => calls.push('leave'), moved: () => calls.push('moved'), inside };
    onCard(listener, controller.signal);
    return { calls, controller };
  }

  it('enters a card once, however much the pointer moves inside it', () => {
    const link = addCard(1, 'One');
    const { calls } = follow();
    hover(link);
    hover($('img', link));
    hover($('.game-card-name', link));
    expect(calls).toEqual(['enter 1']);
  });

  it('leaves the old card before it enters the next, and leaves when the pointer goes elsewhere', () => {
    const one = addCard(1, 'One');
    const two = addCard(2, 'Two');
    const elsewhere = addElsewhere();
    const { calls } = follow();
    hover(one);
    hover(two);
    hover(elsewhere);
    hover(elsewhere);
    expect(calls).toEqual(['enter 1', 'leave', 'enter 2', 'leave']);
  });

  it('follows the keyboard from card to card', () => {
    const one = addCard(1, 'One');
    const two = addCard(2, 'Two');
    const { calls } = follow();
    one.focus();
    two.focus();
    expect(calls).toEqual(['enter 1', 'leave', 'enter 2']);
  });

  it('stays while the pointer is on what belongs to it', () => {
    const link = addCard(1, 'One');
    const elsewhere = addElsewhere();
    const { calls } = follow((node) => node === elsewhere);
    hover(link);
    hover(elsewhere);
    expect(calls).toEqual(['enter 1']);
  });

  it('asks nothing about events that do not come from a node', () => {
    const inside = vi.fn(() => false);
    follow(inside);
    window.dispatchEvent(new Event('focusin'));
    document.dispatchEvent(Object.defineProperty(new Event('pointerover'), 'target', { value: window }));
    expect(inside).not.toHaveBeenCalled();
  });

  it('leaves on scroll, also inside a part of the page, and enters again afterwards', () => {
    const link = addCard(1, 'One');
    const { calls } = follow();
    document.dispatchEvent(new Event('scroll'));
    hover(link);
    $('ul').dispatchEvent(new Event('scroll'));
    hover(link);
    expect(calls).toEqual(['enter 1', 'leave', 'enter 1']);
  });

  it('goes along when a card with the focus moves, or one whose buttons have it', () => {
    const link = addCard(1, 'One');
    const own = document.createElement('button');
    document.body.append(own);
    const { calls } = follow((node) => node === own);
    link.focus();
    document.dispatchEvent(new Event('scroll'));
    own.focus();
    document.dispatchEvent(new Event('scroll'));
    own.blur();
    document.dispatchEvent(new Event('scroll'));
    expect(calls).toEqual(['enter 1', 'moved', 'moved', 'leave']);
  });

  it('stays with the keyboard until the mouse really moves', () => {
    const one = addCard(1, 'One');
    const two = addCard(2, 'Two');
    const { calls } = follow();
    one.focus();
    hover(two);
    hover(addElsewhere());
    expect(calls).toEqual(['enter 1']);
    two.dispatchEvent(new Event('pointermove', { bubbles: true }));
    expect(calls).toEqual(['enter 1', 'leave', 'enter 2']);
    one.dispatchEvent(new Event('pointermove', { bubbles: true }));
    expect(calls).toHaveLength(3);
  });

  it('stays while something else scrolls, such as a carousel that moves by itself', () => {
    const link = addCard(1, 'One');
    const elsewhere = addElsewhere();
    const { calls } = follow();
    hover(link);
    elsewhere.dispatchEvent(new Event('scroll'));
    expect(calls).toEqual(['enter 1']);
  });

  it('ignores a pointer that a script made up', () => {
    const link = addCard(1, 'One');
    const { calls } = follow();
    const event = new Event('pointerover', { bubbles: true });
    Object.defineProperty(event, 'isTrusted', { value: false });
    link.dispatchEvent(event);
    expect(calls).toEqual([]);
  });

  it('leaves once when it ends, and hears nothing afterwards', () => {
    const link = addCard(1, 'One');
    const { calls, controller } = follow();
    hover(link);
    controller.abort();
    hover(link);
    link.focus();
    document.dispatchEvent(new Event('scroll'));
    expect(calls).toEqual(['enter 1', 'leave']);
  });

  it('has nothing to leave when it ends away from a card', () => {
    const { calls, controller } = follow();
    controller.abort();
    expect(calls).toEqual([]);
  });
});

describe('cardAt on a tile of RoNoscez and on an item card', () => {
  it('takes the name that is written, not the title that says more', () => {
    page(
      '<a class="rn-tile" href="/games/20/experience" title="Tower\nSomebody"><span class="rn-picture"></span><span class="rn-tile-name">Tower</span></a>',
    );
    // The frame of the picture is there before the picture.
    expect(cardAt($('a'))).toMatchObject({ name: 'Tower', thumb: $('.rn-picture') });
  });

  it('reads the name of a card among favorites', () => {
    page('<a href="/games/20/Name"><img><div class="item-card-name" title="Tower">Tower</div></a>');
    expect(cardAt($('a'))?.name).toBe('Tower');
  });
});
