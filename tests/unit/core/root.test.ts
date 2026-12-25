import { describe, expect, it, vi } from 'vitest';
import { markRoot } from '../../../src/core/root.ts';

const html = document.documentElement;
const soon = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('a mark on <html>', () => {
  it('does not freeze the page when somebody else insists on another one', async () => {
    const stop = new AbortController();
    let mine = 'a';
    markRoot('data-rn-test', () => mine, stop.signal);
    markRoot('data-rn-test', () => 'b', stop.signal);
    // Without a limit, the two would go on for ever, and this would never come.
    await soon();
    expect(html.getAttribute('data-rn-test')).toMatch(/^[ab]$/);
    mine = 'b';
    // A second later it looks again.
    await vi.waitFor(() => expect(html.getAttribute('data-rn-test')).toBe('b'), { timeout: 2000 });
    stop.abort();
    expect(html.hasAttribute('data-rn-test')).toBe(false);
  });

  it('is put there, and put back when the page takes it away or changes it', async () => {
    const stop = new AbortController();
    markRoot('data-rn-test', () => 'on', stop.signal);
    expect(html.getAttribute('data-rn-test')).toBe('on');
    html.removeAttribute('data-rn-test');
    await soon();
    expect(html.getAttribute('data-rn-test')).toBe('on');
    html.setAttribute('data-rn-test', 'theirs');
    await soon();
    expect(html.getAttribute('data-rn-test')).toBe('on');
    stop.abort();
  });

  it('follows its value when asked, also to nothing', async () => {
    const stop = new AbortController();
    let value: string | null = null;
    const set = markRoot('data-rn-test', () => value, stop.signal);
    expect(html.hasAttribute('data-rn-test')).toBe(false);
    value = '';
    set();
    expect(html.getAttribute('data-rn-test')).toBe('');
    value = null;
    set();
    expect(html.hasAttribute('data-rn-test')).toBe(false);
    // Nothing is wanted, so what the page puts there goes too.
    html.setAttribute('data-rn-test', 'theirs');
    await soon();
    expect(html.hasAttribute('data-rn-test')).toBe(false);
    stop.abort();
  });

  it('is gone for good when it ends', async () => {
    const stop = new AbortController();
    const set = markRoot('data-rn-test', () => 'on', stop.signal);
    stop.abort();
    set();
    expect(html.hasAttribute('data-rn-test')).toBe(false);
    html.setAttribute('data-rn-test', 'theirs');
    await soon();
    expect(html.getAttribute('data-rn-test')).toBe('theirs');
    html.removeAttribute('data-rn-test');
  });
});
