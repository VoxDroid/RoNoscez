import { users } from './api/users.ts';
import { FRIENDS_ACCESS } from './core/access.ts';
import { Http } from './core/http.ts';
import { EVERY, look } from './core/online.ts';
import { Settings } from './core/settings.ts';
import { OPEN_SETTINGS } from './core/settings-page.ts';
import { createVault } from './core/vault.ts';

/**
 * Opens the settings when asked to and after installing. If somebody wants to
 * know who is online while Roblox is closed, it also looks every two minutes.
 * It sleeps the rest of the time.
 */
const ALARM = 'online';
const vault = createVault(chrome.storage.local);

async function schedule(): Promise<void> {
  const settings = await new Settings(vault.settings).load();
  const wanted = settings.on('lastOnline') && settings.options('lastOnline').background;
  const allowed = await chrome.permissions.contains(FRIENDS_ACCESS);
  if (wanted && allowed) {
    if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { periodInMinutes: EVERY / 60_000 });
    return;
  }
  await chrome.alarms.clear(ALARM);
  // Keeps no permission that nothing needs, and shows no switch as on that cannot work.
  if (allowed) await chrome.permissions.remove(FRIENDS_ACCESS);
  else if (settings.options('lastOnline').background) await settings.set('lastOnline', 'background', false);
}

chrome.alarms.onAlarm.addListener(async () => {
  // The last person who used Roblox here. Without one there are no friends to look for.
  const { userId } = await vault.seen.get();
  if (!userId) return;
  const http = new Http({
    fetch: (...request) => fetch(...request),
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  // Signed out, offline or busy: the next look is two minutes away.
  await look({ users: users(http) }, vault, userId).catch(() => undefined);
});

chrome.storage.local.onChanged.addListener((changes) => {
  if (vault.settings.key in changes) void schedule();
});
chrome.permissions.onRemoved.addListener(() => void schedule());
chrome.runtime.onStartup.addListener(() => void schedule());

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') void chrome.runtime.openOptionsPage();
  // An update drops the alarm.
  else void schedule();
});

chrome.runtime.onMessage.addListener((message) => {
  if (message === OPEN_SETTINGS) void chrome.runtime.openOptionsPage();
});
