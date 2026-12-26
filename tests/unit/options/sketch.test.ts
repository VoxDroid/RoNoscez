import { describe, expect, it, vi } from 'vitest';
import { CATALOG, FEATURE_IDS, type FeatureId, SECTIONS } from '../../../src/catalog.ts';
import { start } from '../../../src/options/options.ts';
import { DRAWINGS, HEIGHT, WIDTH } from '../../../src/options/sketch.ts';
import type { FakeStorage } from '../../support/chrome.ts';
import { $, $$, byName, textOf } from '../../support/feature.ts';

const stored = () => (chrome.storage.local as unknown as FakeStorage).values;
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const part = (id: FeatureId) => $(`.sketch [data-feature="${id}"]`);
const lit = (id: FeatureId) => part(id).getAttribute('data-on');
const pointed = () => $$('.sketch .pointed').map((element) => element.getAttribute('data-feature'));
const caption = () => textOf($('.caption'));
const row = (title: string) => byName(title).closest('.setting') as HTMLElement;
const send = (target: Element, type: string) => target.dispatchEvent(new Event(type));

async function open(section: string, settings = {}): Promise<void> {
  await chrome.storage.local.set({ settings });
  history.replaceState(null, '', `https://www.roblox.com/options.html#${section}`);
  await settle();
  await start(document.body);
}

async function search(value: string): Promise<void> {
  const box = byName<HTMLInputElement>('Search settings');
  box.value = value;
  box.dispatchEvent(new Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 140));
}

describe('the drawings', () => {
  it('draws the buttons for more to wear as buttons, not as things', async () => {
    await open(CATALOG.wearMore.section);
    expect($$('circle', part('wearMore'))).toHaveLength(5);
  });

  it.each(SECTIONS)('have exactly one place for every feature of "%s"', (section) => {
    const expected = FEATURE_IDS.filter((id) => CATALOG[id].section === section);
    expect(Object.keys(DRAWINGS[section].parts).sort()).toEqual([...expected].sort());
  });

  it.each(SECTIONS)('keep every part of "%s" on one of its pages, and apart from the others', (section) => {
    const { sheets, parts, roblox } = DRAWINGS[section];
    const boxes = Object.entries(parts).map(([id, [box]]) => ({ id, box }));
    for (const [x, y, width, height] of sheets) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(WIDTH);
      expect(y + height).toBeLessThanOrEqual(HEIGHT);
    }
    const inside = ([x, y, width, height]: readonly number[], page: readonly number[]) =>
      Number(x) >= Number(page[0]) &&
      Number(y) >= Number(page[1]) &&
      Number(x) + Number(width) <= Number(page[0]) + Number(page[2]) &&
      Number(y) + Number(height) <= Number(page[1]) + Number(page[3]);
    for (const { id, box } of [...boxes, ...roblox.map((box) => ({ id: `Roblox at ${box}`, box }))]) {
      expect(
        sheets.filter((page) => inside(box, page)),
        id,
      ).toHaveLength(1);
    }
    for (const [index, { id, box }] of boxes.entries()) {
      for (const other of [...boxes.slice(index + 1), ...roblox.map((there) => ({ id: `Roblox at ${there}`, box: there }))]) {
        const apart =
          box[0] + box[2] <= other.box[0] ||
          other.box[0] + other.box[2] <= box[0] ||
          box[1] + box[3] <= other.box[1] ||
          other.box[1] + other.box[3] <= box[1];
        expect(apart, `${id} and ${other.id}`).toBe(true);
      }
    }
  });
});

describe('the picture next to the settings', () => {
  it('lights up what is on, and is not read out', async () => {
    await open('experiences', { experienceBadges: { on: false } });
    expect($('.sketch').getAttribute('aria-hidden')).toBe('true');
    expect($('.caption').getAttribute('aria-hidden')).toBe('true');
    expect([lit('experienceBadges'), lit('experienceFacts')]).toEqual(['false', 'true']);
    byName('Badges').click();
    expect(lit('experienceBadges')).toBe('true');
  });

  it('shows where a setting is when it is pointed at or reached with the keyboard', async () => {
    await open('experiences');
    expect(pointed()).toEqual([]);
    send(row('Passes'), 'pointerenter');
    expect(pointed()).toEqual(['experiencePasses']);
    expect($('.sketch').classList.contains('pointing')).toBe(true);
    send(row('Passes'), 'pointerleave');
    expect(pointed()).toEqual([]);
    expect($('.sketch').classList.contains('pointing')).toBe(false);
    send(row('Places'), 'focusin');
    expect(pointed()).toEqual(['experiencePlaces']);
  });

  it('names a part under the pointer and marks its setting', async () => {
    await open('experiences');
    expect(caption()).toBe('Press a part to turn it on or off');
    send(part('experiencePlaces'), 'pointerenter');
    expect(caption()).toBe('Places');
    expect($$('.setting.pointed')).toEqual([row('Places')]);
    send(part('experiencePlaces'), 'pointerleave');
    expect(caption()).toBe('Press a part to turn it on or off');
    expect($$('.setting.pointed')).toEqual([]);
  });

  it('turns a feature on and off, with its switch and its options', async () => {
    await open('servers');
    const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    part('serverBrowser').dispatchEvent(new MouseEvent('click'));
    expect(lit('serverBrowser')).toBe('false');
    expect(byName('Better server list').getAttribute('aria-checked')).toBe('false');
    expect($('.options', row('Better server list')).hidden).toBe(true);
    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest' });
    await vi.waitFor(() => expect(stored()['settings']).toEqual({ serverBrowser: { on: false } }));
    part('serverBrowser').dispatchEvent(new MouseEvent('click'));
    expect(byName('Better server list').getAttribute('aria-checked')).toBe('true');
  });

  it('follows the search from page to page, and also turns on what was not found', async () => {
    await open('experiences');
    await search('streamer');
    expect(part('streamerMode').closest('.sketch')).not.toBeNull();
    part('declutter').dispatchEvent(new MouseEvent('click'));
    expect(lit('declutter')).toBe('true');
    await vi.waitFor(() => expect(stored()['settings']).toEqual({ declutter: { on: true } }));
    await search('friend');
    send(row('Friends are playing'), 'pointerenter');
    expect(pointed()).toEqual(['friendsPlaying']);
    send(row('Friends who own it'), 'pointerenter');
    expect(pointed()).toEqual(['friendsOwn']);
  });
});

describe('the words of a setting', () => {
  it('are part of its switch', async () => {
    await open('experiences');
    $('.line p', row('Passes')).click();
    expect(byName('Passes').getAttribute('aria-checked')).toBe('false');
    await vi.waitFor(() => expect(stored()['settings']).toEqual({ experiencePasses: { on: false } }));
  });

  it('do nothing for a script that only pretends to press them', async () => {
    await open('experiences');
    const pretended = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(pretended, 'isTrusted', { value: false });
    $('.line p', row('Passes')).dispatchEvent(pretended);
    expect(byName('Passes').getAttribute('aria-checked')).toBe('true');
  });
});
