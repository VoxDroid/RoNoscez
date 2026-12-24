import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureId } from '../../../src/catalog.ts';
import { Settings } from '../../../src/core/settings.ts';
import { createVault } from '../../../src/core/vault.ts';
import { FakeStorage } from '../../support/chrome.ts';

let storage: FakeStorage;
beforeEach(() => {
  storage = new FakeStorage();
});
const load = () => new Settings(createVault(storage.area).settings).load();

describe('Settings', () => {
  it('starts with the defaults and saves nothing', async () => {
    const settings = await load();
    expect(settings.on('experienceFacts')).toBe(true);
    expect(settings.on('theme')).toBe(false);
    expect(settings.options('theme')).toEqual({ accent: '#335fff', black: false });
    expect(storage.values).toEqual({});
  });

  it('saves only what is different, and cleans up after going back', async () => {
    const settings = await load();
    await settings.set('theme', 'on', true);
    await settings.set('theme', 'accent', '#ff0000');
    await settings.set('serverBrowser', 'sort', 'most');
    expect(storage.values['settings']).toEqual({ theme: { on: true, accent: '#ff0000' }, serverBrowser: { sort: 'most' } });
    expect(settings.on('theme')).toBe(true);
    expect(settings.options('serverBrowser').sort).toBe('most');
    await settings.set('theme', 'on', false);
    await settings.set('theme', 'accent', '#335fff');
    expect(storage.values['settings']).toEqual({ serverBrowser: { sort: 'most' } });
  });

  it.each<[FeatureId, string, string | boolean]>([
    ['theme', 'on', 'yes'],
    ['theme', 'accent', 'red;}body{display:none'],
    ['theme', 'accent', '#fff'],
    ['theme', 'accent', '#ff0000;}body{display:none'],
    ['theme', 'accent', 'x;color:#ff0000'],
    ['theme', 'accent', 5 as unknown as string],
    ['theme', 'accent', true],
    ['theme', 'black', 'true'],
    ['theme', 'nothing', true],
    ['serverBrowser', 'sort', 'best'],
  ])('does not save %s.%s = %s', async (id, key, value) => {
    const settings = await load();
    await settings.set(id, key, value);
    expect(storage.values).toEqual({});
  });

  it('uses the default for saved values that make no sense', async () => {
    storage.values = { settings: { theme: { on: 'maybe', accent: '#12', black: 'x' }, gone: { on: true } } };
    const settings = await load();
    expect(settings.on('theme')).toBe(false);
    expect(settings.options('theme')).toEqual({ accent: '#335fff', black: false });
  });

  it('reports exactly the features that changed', async () => {
    const settings = await load();
    const other = await load();
    const changed = vi.fn();
    settings.onChange(changed, new AbortController().signal);
    await other.set('theme', 'black', true);
    await other.set('serverBrowser', 'sort', 'most');
    expect(changed.mock.calls).toEqual([[['theme']], [['serverBrowser']]]);
    expect(settings.options('theme').black).toBe(true);
    await storage.set({ settings: { theme: { black: true, unknown: 1 }, serverBrowser: { sort: 'most' } } });
    expect(changed).toHaveBeenCalledTimes(3);
    await storage.set({ settings: {} });
    changed.mockClear();
    await storage.set({ settings: { unknown: { on: true } } });
    expect(changed).not.toHaveBeenCalled();
  });

  it('goes back to the start', async () => {
    const settings = await load();
    await settings.set('theme', 'on', true);
    await settings.reset();
    expect(settings.on('theme')).toBe(false);
    expect(storage.values['settings']).toEqual({});
  });
});
