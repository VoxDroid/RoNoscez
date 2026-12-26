import { describe, expect, it, vi } from 'vitest';
import { append, fill, focusAfter, focusBefore, h, keepIn, safeUrl, sideways, svg } from '../../../src/core/dom.ts';

describe('h', () => {
  it('builds elements with attributes, listeners and children', () => {
    const click = vi.fn();
    const element = h(
      'a',
      { href: '/x', title: 'T', hidden: true, id: null, lang: undefined, dir: false, onClick: click },
      'one',
      2,
      ['three', [h('b', {}, 'four')], null, undefined, false],
    );
    element.click();
    expect(element.outerHTML).toBe('<a href="/x" title="T" hidden="">one2three<b>four</b></a>');
    expect(click).toHaveBeenCalledOnce();
  });

  it('ignores what a script does to it', () => {
    const click = vi.fn();
    const element = h('button', { onClick: click });
    const event = new Event('click');
    Object.defineProperty(event, 'isTrusted', { value: false });
    element.dispatchEvent(event);
    expect(click).not.toHaveBeenCalled();
    element.dispatchEvent(new Event('click'));
    expect(click).toHaveBeenCalledOnce();
  });

  it('never reads text as HTML', () => {
    const element = h('p', { title: '"><img src=x>' }, '<img src=x onerror=alert(1)>');
    expect(element.children).toHaveLength(0);
    expect(element.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(element.title).toBe('"><img src=x>');
  });

  it('works without attributes', () => {
    expect(h('p').outerHTML).toBe('<p></p>');
  });
});

describe('safeUrl', () => {
  it.each(['https://www.roblox.com/', '/games/1', '#', '#part'])('keeps %s', (value) => {
    expect(safeUrl(value)).toBe(value);
  });

  it.each([
    'javascript:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,x',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    'http://x.example',
    '',
    'JAVASCRIPT:1',
  ])('drops %s', (value) => {
    expect(safeUrl(value)).toBe('#');
    expect(h('a', { href: value }).getAttribute('href')).toBe('#');
    expect(h('img', { src: value }).getAttribute('src')).toBe('#');
  });
});

it('leaves other attributes that sound like an address alone', () => {
  expect(h('div', { 'data-src': 'a:b', 'data-href': 'a:b', hreflang: 'de' }).outerHTML).toBe(
    '<div data-src="a:b" data-href="a:b" hreflang="de"></div>',
  );
});

describe('svg, append and fill', () => {
  it('makes elements that draw', () => {
    const image = svg('svg', { viewBox: '0 0 1 1' }, svg('path'));
    expect(image.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(image.firstElementChild?.namespaceURI).toBe('http://www.w3.org/2000/svg');
  });

  it('replaces what was there', () => {
    const element = h('div', {}, 'old');
    fill(element, 'new', h('i'));
    expect(element.innerHTML).toBe('new<i></i>');
    append(element, 'er');
    expect(element.innerHTML).toBe('new<i></i>er');
  });
});

describe('the arrow keys', () => {
  it.each([
    ['ltr', 'ArrowRight', 1],
    ['ltr', 'ArrowLeft', -1],
    ['rtl', 'ArrowRight', -1],
    ['rtl', 'ArrowLeft', 1],
    ['ltr', 'Enter', 0],
  ])('go on where people read %s: %s is %i', (way, key, expected) => {
    const seen: number[] = [];
    const box = h('div', { style: `direction: ${way}` });
    box.addEventListener('keydown', (event) => seen.push(sideways(event)));
    document.body.append(box);
    box.dispatchEvent(new KeyboardEvent('keydown', { key }));
    expect(seen[0] === expected || Math.abs(Number(seen[0])) + Math.abs(expected) === 0).toBe(true);
    box.remove();
  });
});

describe('where the focus goes when something goes away', () => {
  const page = (html: string) => {
    document.body.innerHTML = html;
    return document.getElementById('gone') as HTMLElement;
  };
  const at = () => document.activeElement?.id;

  it('is the next thing after it that can have it, not one inside of it', () => {
    const gone = page(
      '<button id="before">b</button><div id="gone"><button id="inside">i</button></div>' +
        '<button disabled>d</button><button id="stuck">s</button><a id="plain">no link</a><a id="next" href="/x">n</a>',
    );
    // As one that cannot be seen: it does not take the focus.
    (document.getElementById('stuck') as HTMLElement).focus = () => undefined;
    focusAfter(gone);
    expect(at()).toBe('next');
  });

  it('can go back too, to the closest one, and never around it or to one that Tab leaves out', () => {
    const gone = page(
      '<button id="far">f</button><button id="close">c</button><button id="out" tabindex="-1">o</button><a id="around" href="/x"><i id="gone"></i></a>',
    );
    focusBefore(gone);
    expect(at()).toBe('close');
  });

  it('stays where it is when nothing comes after', () => {
    const gone = page('<input id="before"><div id="gone"></div>');
    (document.getElementById('before') as HTMLElement).focus();
    focusAfter(gone);
    expect(at()).toBe('before');
  });
});

describe('keepIn', () => {
  it('puts these in, in this order, and leaves what can stay where it is', () => {
    const into = h('div', {}, h('button', { id: 'a' }), h('button', { id: 'b' }), h('button', { id: 'c' }));
    document.body.append(into);
    const [a, b, c] = [...into.children] as [HTMLElement, HTMLElement, HTMLElement];
    a.focus();
    const d = h('button', { id: 'd' });
    keepIn(into, [a, d, b]);
    expect([...into.children].map((child) => child.id)).toEqual(['a', 'd', 'b']);
    expect(c.isConnected).toBe(false);
    expect(document.activeElement).toBe(a);
    keepIn(into, [a, d, b, c]);
    expect(into.lastElementChild).toBe(c);
  });
});
