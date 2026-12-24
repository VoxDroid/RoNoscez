import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openSettings } from '../../../src/core/settings-page.ts';
import type { FakeChrome } from '../../support/chrome.ts';

const fake = () => chrome as unknown as FakeChrome;
let open: () => Promise<void>;

beforeEach(async () => {
  open = vi.fn(async () => undefined);
  fake().runtime.openOptionsPage = open;
  vi.resetModules();
  await import('../../../src/background.ts');
});

describe('the background script', () => {
  it('does nothing by being loaded', () => {
    expect(open).not.toHaveBeenCalled();
    expect(fake().runtime.onInstalled.size).toBe(1);
    expect(fake().runtime.onMessage.size).toBe(1);
  });

  it('opens the settings after installing', () => {
    fake().runtime.onInstalled.fire({ reason: 'install' });
    expect(open).toHaveBeenCalledOnce();
  });

  it.each(['update', 'chrome_update', 'shared_module_update'])('stays quiet after "%s"', (reason) => {
    fake().runtime.onInstalled.fire({ reason });
    expect(open).not.toHaveBeenCalled();
  });

  it('opens the settings when a page asks for them', async () => {
    fake().runtime.sendMessage = async (message) => fake().runtime.onMessage.fire(message);
    openSettings();
    await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  });

  it.each(['ronoscez:join', 'RONOSCEZ:SETTINGS', '', null, 42, { type: 'ronoscez:settings' }])(
    'ignores the message %j',
    (message) => {
      fake().runtime.onMessage.fire(message);
      expect(open).not.toHaveBeenCalled();
    },
  );
});
