import { describe, expect, it, vi } from 'vitest';
import { button, linkButton, onceButton, searchBox, select, toggle } from '../../../src/ui/controls.ts';
import { $, $$, textOf } from '../../support/feature.ts';

const HOSTILE = '<img src=x onerror=alert(1)>';

describe('button', () => {
  it('shows its label, never submits a form and reports presses', () => {
    const press = vi.fn();
    const element = button({ label: 'Join', onClick: press });
    element.click();
    expect(element.type).toBe('button');
    expect(element.className).toBe('rn-button rn-standard rn-medium');
    expect(textOf(element)).toBe('Join');
    expect(element.hasAttribute('aria-label')).toBe(false);
    expect(element.hasAttribute('title')).toBe(false);
    expect(element.querySelector('svg')).toBeNull();
    expect(press).toHaveBeenCalledOnce();
  });

  it('keeps the label for screen readers and as a hint when only the icon shows', () => {
    const element = button({ label: 'Close', icon: 'close', kind: 'quiet', iconOnly: true });
    expect(element.className).toBe('rn-button rn-quiet rn-medium rn-square');
    expect(element.getAttribute('aria-label')).toBe('Close');
    expect(element.title).toBe('Close');
    expect(textOf(element)).toBe('');
    expect($('svg', element).getAttribute('width')).toBe('20');
  });

  it('uses a smaller icon when small', () => {
    const element = button({ label: 'Pin', icon: 'pin', kind: 'primary', size: 'small' });
    expect(element.className).toBe('rn-button rn-primary rn-small');
    expect($('svg', element).getAttribute('width')).toBe('16');
    expect(textOf(element)).toBe('Pin');
  });

  it('writes a hostile label as text', () => {
    const element = button({ label: HOSTILE });
    expect(element.querySelector('img')).toBeNull();
    expect(textOf(element)).toBe(HOSTILE);
  });
});

describe('a button that takes something out of a list', () => {
  const press = (element: Element, detail: number) => element.dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));
  const hold = (element: Element, repeat: boolean, key = 'Enter') =>
    !element.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, cancelable: true }));

  it('acts once for a double click, and for every press of its own', () => {
    const run = vi.fn();
    const element = onceButton({ label: 'Remove', icon: 'close', iconOnly: true, onClick: run });
    expect(element.getAttribute('aria-label')).toBe('Remove');
    press(element, 1);
    press(element, 2);
    press(element, 3);
    expect(run).toHaveBeenCalledOnce();
    // The keyboard and a script of a screen reader count no clicks.
    press(element, 0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('takes no press from a key that is held down', () => {
    const element = onceButton({ label: 'Remove' });
    expect([hold(element, false), hold(element, true)]).toEqual([false, true]);
    expect(() => press(element, 1)).not.toThrow();
  });

  it('lets every other key that is held go on moving and scrolling', () => {
    const element = onceButton({ label: 'Remove' });
    const keys = ['Tab', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'];
    expect(keys.filter((key) => hold(element, true, key))).toEqual([]);
  });
});

describe('linkButton', () => {
  it('is a link that looks like a button', () => {
    const element = linkButton({ label: 'Open', href: '/games/1' });
    expect(element.tagName).toBe('A');
    expect(element.getAttribute('href')).toBe('/games/1');
    expect(element.className).toBe('rn-button rn-standard rn-medium');
    expect(textOf(element)).toBe('Open');
    expect(element.hasAttribute('aria-label')).toBe(false);
  });

  it('names an icon on its own', () => {
    const element = linkButton({ label: 'Open', href: '#', icon: 'external', iconOnly: true });
    expect(element.getAttribute('aria-label')).toBe('Open');
    expect(element.getAttribute('title')).toBe('Open');
  });

  it('refuses a script as its address', () => {
    expect(linkButton({ label: 'x', href: 'javascript:alert(1)' }).getAttribute('href')).toBe('#');
  });
});

describe('select', () => {
  const choices = [
    { value: 'a', label: 'First' },
    { value: 'b', label: HOSTILE },
  ] as const;

  it('shows the chosen value under a spoken label', () => {
    const element = select('Sort by', choices, 'b', () => undefined);
    const list = $<HTMLSelectElement>('select', element);
    expect(list.value).toBe('b');
    expect($$('option', element).map((option) => option.textContent)).toEqual(['First', HOSTILE]);
    expect(element.querySelector('img')).toBeNull();
    expect(textOf($('.rn-hidden', element))).toBe('Sort by');
  });

  it('reports the new value', () => {
    const changed = vi.fn();
    const element = select('Sort by', choices, 'a', changed);
    const list = $<HTMLSelectElement>('select', element);
    list.value = 'b';
    list.dispatchEvent(new Event('change'));
    expect(changed).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('can have nothing to choose', () => {
    const element = select('Empty', [], 'a', () => undefined);
    expect($$('option', element)).toEqual([]);
  });
});

describe('toggle', () => {
  it('is a switch that flips on every press, a double press included', () => {
    const changed = vi.fn();
    const element = toggle('True black', false, changed);
    expect(element.getAttribute('role')).toBe('switch');
    expect(element.getAttribute('aria-label')).toBe('True black');
    expect(element.getAttribute('aria-checked')).toBe('false');
    element.click();
    expect(element.getAttribute('aria-checked')).toBe('true');
    element.click();
    expect(element.getAttribute('aria-checked')).toBe('false');
    expect(changed.mock.calls).toEqual([[true], [false]]);
  });

  it('can start switched on', () => {
    const changed = vi.fn();
    const element = toggle('x', true, changed);
    expect(element.getAttribute('aria-checked')).toBe('true');
    element.click();
    expect(changed).toHaveBeenCalledExactlyOnceWith(false);
  });
});

describe('searchBox', () => {
  function type(box: HTMLElement, value: string): void {
    const input = $<HTMLInputElement>('input', box);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  it('reports what was typed once the typing pauses, without the outer spaces', () => {
    vi.useFakeTimers();
    const report = vi.fn();
    const box = searchBox('Search items', report);
    const input = $<HTMLInputElement>('input', box);
    expect(input.type).toBe('search');
    expect(input.getAttribute('aria-label')).toBe('Search items');
    expect(input.placeholder).toBe('Search items');
    type(box, 'ha');
    vi.advanceTimersByTime(119);
    type(box, '  hat  ');
    vi.advanceTimersByTime(119);
    expect(report).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(report).toHaveBeenCalledExactlyOnceWith('hat');
  });

  it('waits as long as asked, and reports an emptied box', () => {
    vi.useFakeTimers();
    const report = vi.fn();
    const box = searchBox('Search', report, 500);
    type(box, '');
    vi.advanceTimersByTime(499);
    expect(report).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(report).toHaveBeenCalledExactlyOnceWith('');
  });
});
