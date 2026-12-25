import { describe, expect, it, vi } from 'vitest';
import { type IconName, icon } from '../../../src/ui/icons.ts';
import { picture } from '../../../src/ui/picture.ts';
import { robux } from '../../../src/ui/robux.ts';
import { $, $$, textOf } from '../../support/feature.ts';

describe('icon', () => {
  it('is hidden from screen readers and 20 px unless asked otherwise', () => {
    const image = icon('check');
    expect(image.getAttribute('aria-hidden')).toBe('true');
    expect(image.getAttribute('width')).toBe('20');
    expect(image.getAttribute('height')).toBe('20');
    expect(image.getAttribute('viewBox')).toBe('0 0 24 24');
    expect($$('path', image).map((path) => path.getAttribute('d'))).toEqual(['m5 12.75 4.5 4.5L19 7.25']);
    expect(icon('check', 28).getAttribute('width')).toBe('28');
  });

  it.each<IconName>(['mark', 'play', 'pinned'])('fills the solid parts of %s', (name) => {
    const paths = $$('path', icon(name));
    const filled = paths.filter((path) => path.getAttribute('class') === 'rn-icon-fill');
    expect(filled).toHaveLength(1);
    // The "~" that marks a filled path is not part of the drawing.
    for (const path of paths) expect(path.getAttribute('d')).toMatch(/^[Mm]/);
  });
});

describe('picture', () => {
  it('adds the image when the address is known', async () => {
    const frame = picture(Promise.resolve('https://tr.rbxcdn.com/a.png'), 'round');
    expect(frame.className).toBe('rn-picture rn-picture-round');
    expect(frame.children).toHaveLength(0);
    await vi.waitFor(() => expect($('img', frame).getAttribute('src')).toBe('https://tr.rbxcdn.com/a.png'));
    expect($('img', frame).getAttribute('alt')).toBe('');
    expect($('img', frame).getAttribute('loading')).toBe('lazy');
  });

  it('simply has the image when the page shows it already', () => {
    const frame = picture('https://tr.rbxcdn.com/a.png', 'round');
    const image = $('img', frame);
    expect(image.getAttribute('src')).toBe('https://tr.rbxcdn.com/a.png');
    expect(image.className).toBe('rn-still');
    expect(image.getAttribute('alt')).toBe('');
    expect(image.hasAttribute('loading')).toBe(false);
    expect($('img', picture('javascript:alert(1)')).getAttribute('src')).toBe('#');
  });

  it('stays empty when there is no image', async () => {
    const address = Promise.resolve(null);
    const frame = picture(address);
    await address;
    expect(frame.className).toBe('rn-picture rn-picture-square');
    expect(frame.children).toHaveLength(0);
  });

  it('is marked as missing when the address cannot be read', async () => {
    const frame = picture(Promise.reject(new Error('offline')));
    await vi.waitFor(() => expect(frame.classList.contains('rn-picture-missing')).toBe(true));
    expect(frame.children).toHaveLength(0);
  });

  it('refuses a script as an image address', async () => {
    const frame = picture(Promise.resolve('javascript:alert(1)'));
    await vi.waitFor(() => expect($('img', frame).getAttribute('src')).toBe('#'));
  });
});

describe('robux', () => {
  it('says the amount in words for screen readers and on hover', () => {
    const element = robux(1234567);
    expect(element.title).toBe('1,234,567 Robux');
    expect(textOf($('.rn-hidden', element))).toBe('Robux');
    expect(element.textContent).toBe('Robux 1,234,567');
    expect($('svg', element).getAttribute('aria-hidden')).toBe('true');
  });

  it('can be written short, with the exact amount still on hover', () => {
    const element = robux(1234567, true);
    expect(element.textContent).toBe('Robux 1.2M');
    expect(element.title).toBe('1,234,567 Robux');
  });
});
