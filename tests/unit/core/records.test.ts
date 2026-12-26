import { describe, expect, it } from 'vitest';
import { keepRefusal, RECORDS } from '../../../src/core/records.ts';
import { Settings } from '../../../src/core/settings.ts';
import { createVault } from '../../../src/core/vault.ts';

/** What somebody who said no to everything in 0.1.0 has saved. */
const NO: Record<string, Record<string, boolean>> = {
  recentItems: { on: false },
  lastOnline: { on: false },
  serverBrowser: { remember: false },
  quickJoin: { remember: false },
};

async function updatedFrom(before: string | undefined, saved: Record<string, unknown> = NO): Promise<Settings> {
  await chrome.storage.local.set({ settings: saved });
  const settings = await new Settings(createVault(chrome.storage.local).settings).load();
  await keepRefusal(settings, before);
  return settings;
}

describe('what writes something down by itself', () => {
  it('is what the welcome asks about, with what came after 0.1.0', () => {
    expect(RECORDS.map(([id]) => id)).toEqual(['recentItems', 'freshUpdates', 'lastOnline', 'serverBrowser', 'quickJoin']);
  });

  it.each(['0.1.0', '0.1.7'])(
    'leaves New updates off for whoever said no to all of it, after the update from %s',
    async (before) => {
      const settings = await updatedFrom(before);
      expect(settings.on('freshUpdates')).toBe(false);
      expect((await chrome.storage.local.get('settings'))['settings']).toEqual({ ...NO, freshUpdates: { on: false } });
    },
  );

  it.each([undefined, '0.2.0', '0.10.0', '1.0.0'])('changes nothing after %s', async (before) => {
    expect((await updatedFrom(before)).on('freshUpdates')).toBe(true);
  });

  it.each(Object.keys(NO))('leaves New updates on for whoever kept what %s writes down', async (kept) => {
    const { [kept]: _, ...others } = NO;
    expect((await updatedFrom('0.1.0', others)).on('freshUpdates')).toBe(true);
  });
});
