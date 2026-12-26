import { afterEach, describe, expect, it, vi } from 'vitest';
import { AHEAD, PATIENCE, shapeOf } from '../../../../src/features/appearance/ahead.ts';
import { $, $$, page, run } from '../../../support/feature.ts';

const rules = () => document.querySelector('script[type="speculationrules"]');
const shapes = () => document.querySelector<HTMLElement>('.rn-shapes');
const content = (html = '') => page(`<div id="content">${html}</div>`);
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
  Reflect.deleteProperty(navigator, 'connection');
});

describe('fetching pages ahead', () => {
  const { where, eagerness } = JSON.parse(AHEAD).prefetch[0];
  const [everywhere, not] = where.and;

  /** Whether the browser would leave a link like this alone. */
  const left = (attributes: Record<string, string>) => {
    const link = document.createElement('a');
    for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
    return link.matches(not.not.selector_matches);
  };

  it('asks the browser to fetch a page of Roblox while the pointer rests on a link to it', () => {
    expect(where.and).toHaveLength(2);
    expect(everywhere).toEqual({ href_matches: '/*' });
    expect(eagerness).toBe('moderate');
    // Only fetched: a page that is drawn ahead would run its scripts before anybody is there.
    expect(Object.keys(JSON.parse(AHEAD))).toEqual(['prefetch']);
  });

  it.each([
    '/logout',
    '/Logout?x=1',
    '/login',
    'https://www.roblox.com/Login?returnUrl=x',
    '/de/login',
    '/newlogin',
    '/NewLogin',
    '/games/start?placeId=1',
    '/de/games/start?placeId=1',
    '/download',
    '/download/client',
    '/de/download',
    '/account/signupredir',
    '/de/authentication/two-step',
    '/authentication/x',
  ])('never fetches %s', (href) => {
    expect(left({ href })).toBe(true);
  });

  it('leaves alone what opens in a new tab or is saved as a file', () => {
    expect(left({ href: '/home', target: '_blank' })).toBe(true);
    expect(left({ href: '/home', download: '' })).toBe(true);
  });

  it.each(['/home', '/games/1/Tower', '/users/7/profile', '/my/account', '/catalog', '/communities/3/x'])(
    'does fetch %s',
    (href) => {
      expect(left({ href })).toBe(false);
    },
  );

  it('puts the rules in the head, once, and takes them out again', async () => {
    const { stop, errors } = await run('headStart', '/home', {}, { shapes: false });
    await vi.waitFor(() => expect(rules()?.textContent).toBe(AHEAD));
    expect(rules()?.parentElement).toBe(document.head);
    expect($$('script')).toHaveLength(1);
    stop();
    expect(rules()).toBeNull();
    expect(errors).toEqual([]);
  });

  it('does without a head', async () => {
    document.head.remove();
    await run('headStart', '/home', {}, { shapes: false });
    expect(rules()?.parentElement).toBe(document.documentElement);
  });

  it('fetches nothing for somebody who saves data', async () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
    await run('headStart', '/home', {}, { shapes: false });
    await settle();
    expect(rules()).toBeNull();
  });

  it('fetches when the connection does not ask to save data', async () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: false }, configurable: true });
    await run('headStart', '/home', {}, { shapes: false });
    expect(rules()).not.toBeNull();
  });

  it('can be turned off without losing the shapes', async () => {
    content();
    await run('headStart', '/home', {}, { fetch: false });
    await vi.waitFor(() => expect(shapes()).not.toBeNull());
    expect(rules()).toBeNull();
  });
});

describe('the shape of a page before it has content', () => {
  it.each([
    ['/home', 'tiles'],
    ['/charts', 'tiles'],
    ['/discover', 'tiles'],
    ['/catalog', 'tiles'],
    ['/my/avatar', 'tiles'],
    ['/users/7/inventory', 'tiles'],
    ['/users/friends', 'tiles'],
    ['/users/7/favorites', 'tiles'],
    ['/games/1/x', 'detail'],
    ['/catalog/5/Hat', 'detail'],
    ['/bundles/5', 'detail'],
    ['/badges/5', 'detail'],
    ['/game-pass/5', 'detail'],
    ['/communities/5/x', 'detail'],
    ['/groups/5', 'detail'],
    ['/users/7/profile', 'detail'],
    ['/transactions', 'rows'],
    ['/trades', 'rows'],
    ['/homestead', 'rows'],
  ])('of %s is %s', (path, shape) => {
    expect(shapeOf(path)).toBe(shape);
  });

  it.each([
    ['/home', 'tiles', 14],
    ['/games/1/x', 'detail', 9],
    ['/de/games/1/x', 'detail', 9],
    ['/trades', 'rows', 8],
  ])('on %s is made of %s', async (path, shape, count) => {
    content('<div class="spinner"></div>');
    const { stop, errors } = await run('headStart', path);
    await vi.waitFor(() => expect(shapes()).not.toBeNull());
    expect(shapes()?.classList.contains(`rn-shapes-${shape}`)).toBe(true);
    expect(shapes()?.getAttribute('aria-hidden')).toBe('true');
    expect(shapes()?.parentElement?.id).toBe('content');
    expect(shapes()?.children).toHaveLength(count);
    stop();
    expect(shapes()).toBeNull();
    expect(errors).toEqual([]);
  });

  it('waits for the place where the content goes', async () => {
    await run('headStart', '/home');
    await settle();
    expect(shapes()).toBeNull();
    content();
    await vi.waitFor(() => expect(shapes()).not.toBeNull());
  });

  it('takes the place of the dots of Roblox, and gives way to the title', async () => {
    content('<div class="spinner"></div>');
    const waiting = () => $('#content').hasAttribute('data-rn-shaped');
    await run('headStart', '/home');
    await vi.waitFor(() => expect(waiting()).toBe(true));
    expect(shapes()?.classList.contains('rn-shapes-titled')).toBe(false);
    $('#content').insertAdjacentHTML('afterbegin', '<h1>Home</h1>');
    await vi.waitFor(() => expect(shapes()?.classList.contains('rn-shapes-titled')).toBe(true));
    $('#content').insertAdjacentHTML('beforeend', '<div class="game-card"></div>');
    await vi.waitFor(() => expect(waiting()).toBe(false));
  });

  it('leaves no mark behind when it is turned off before that', async () => {
    content('<div class="spinner"></div>');
    const { stop } = await run('headStart', '/home');
    await vi.waitFor(() => expect($$('[data-rn-shaped]')).toHaveLength(1));
    stop();
    expect($$('[data-rn-shaped]')).toHaveLength(0);
  });

  it('goes once there is something to look at', async () => {
    content('<h1>Home</h1>');
    await run('headStart', '/home');
    await vi.waitFor(() => expect(shapes()).not.toBeNull());
    // A title is not yet what a page of cards is for.
    await settle();
    expect(shapes()).not.toBeNull();
    $('#content').insertAdjacentHTML('beforeend', '<div class="game-card"></div>');
    await vi.waitFor(() => expect(shapes()).toBeNull());
  });

  it.each([
    ['/home', '<div class="grid-item-container"></div>'],
    ['/users/7/profile', '<h2>About</h2>'],
    ['/trades', '<table></table>'],
    ['/users/1/inventory', '<div class="request-error-page-content"></div>'],
    ['/report-abuse/', '<div id="abuse-report-web-platform-web-app"><p class="error-message"></p></div>'],
  ])('is not drawn on %s when the content is there already', async (path, ready) => {
    content(ready);
    await run('headStart', path);
    await settle();
    expect(shapes()).toBeNull();
  });

  it('can be turned off', async () => {
    content();
    await run('headStart', '/home', {}, { shapes: false });
    await settle();
    expect(shapes()).toBeNull();
  });

  it.each([
    ['below the title', 40, 100, -200],
    ['at the top of the content when there is no title to see', 0, 100, -250],
    ['where they are when nothing is above them', 40, 900, 0],
  ])('begins %s', async (_, height, bottom, margin) => {
    content('<h1>Title</h1>');
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.tagName === 'H1') return new DOMRect(0, 0, 10, bottom);
      return new DOMRect(0, this.id === 'content' ? 50 : 300, 10, 10);
    });
    await run('headStart', '/home');
    await vi.waitFor(() => expect(shapes()?.style.marginTop).toBe(`${margin}px`));
  });

  it('gives up after a while, and only once', async () => {
    vi.useFakeTimers();
    content();
    const { errors } = await run('headStart', '/home');
    await vi.advanceTimersByTimeAsync(PATIENCE - 1);
    const drawn = shapes() as HTMLElement;
    expect(drawn).not.toBeNull();
    let faded: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => {
      faded = resolve;
    });
    drawn.getAnimations = () => [{ finished } as unknown as Animation];
    const asked = vi.spyOn(drawn.classList, 'add');
    await vi.advanceTimersByTimeAsync(1);
    expect(drawn.classList.contains('rn-leaving')).toBe(true);
    expect(drawn.isConnected).toBe(true);
    // The content that comes late finds them on their way out already.
    $('#content').insertAdjacentHTML('beforeend', '<div class="game-card"></div>');
    await vi.advanceTimersByTimeAsync(10);
    expect(asked).toHaveBeenCalledOnce();
    faded();
    await vi.advanceTimersByTimeAsync(0);
    expect(shapes()).toBeNull();
    expect(errors).toEqual([]);
  });

  it('forgets about the time when the feature is turned off', async () => {
    vi.useFakeTimers();
    content();
    const { stop, errors } = await run('headStart', '/home');
    await vi.advanceTimersByTimeAsync(10);
    expect(shapes()).not.toBeNull();
    stop();
    expect(shapes()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    expect(errors).toEqual([]);
  });
});
