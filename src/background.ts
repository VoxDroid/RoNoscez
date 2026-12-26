import { users } from './api/users.ts';
import { FRIENDS_ACCESS } from './core/access.ts';
import { ApiError, Http } from './core/http.ts';
import type { Texts } from './core/i18n.ts';
import { EVERY, look } from './core/online.ts';
import { keepRefusal } from './core/records.ts';
import { Settings } from './core/settings.ts';
import { OPEN_SETTINGS } from './core/settings-page.ts';
import { forgetTexts, keepTexts, wantsTexts } from './core/speech.ts';
import { createVault } from './core/vault.ts';

/**
 * Opens the settings when asked to and after installing. If somebody wants to
 * know who is online while Roblox is closed, it also looks every two minutes.
 * It sleeps the rest of the time.
 */
const ALARM = 'online';
const vault = createVault(chrome.storage.local);

const wanted = (settings: Settings) => settings.on('lastOnline') && settings.options('lastOnline').background;

/** Whether the timer should run. `tidy` also takes away what is left over when it should not. */
async function schedule(tidy: boolean): Promise<void> {
  const settings = await new Settings(vault.settings).load();
  const allowed = await chrome.permissions.contains(FRIENDS_ACCESS);
  if (wanted(settings) && allowed) {
    if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { periodInMinutes: EVERY / 60_000 });
    return;
  }
  if (!tidy) return;
  await chrome.alarms.clear(ALARM);
  // Keeps no permission that nothing needs, and shows no switch as on that cannot work.
  if (allowed) await chrome.permissions.remove(FRIENDS_ACCESS);
  else if (settings.options('lastOnline').background) await settings.set('lastOnline', 'background', false);
}

chrome.alarms.onAlarm.addListener(async () => {
  if (!wanted(await new Settings(vault.settings).load())) return;
  // The last person who used Roblox here. Without one there are no friends to look for.
  const { userId } = await vault.seen.get();
  if (!userId) return;
  const http = new Http({
    fetch: (...request) => fetch(...request),
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  const { online } = users(http);
  await look({ users: { online } }, vault, userId).catch(async (error) => {
    // Offline or busy: the next look is two minutes away. Signed out: there is nobody
    // to look for until somebody opens Roblox again.
    if (error instanceof ApiError && error.kind === 'signedOut') await vault.seen.update((seen) => ({ ...seen, userId: null }));
  });
});

chrome.storage.local.onChanged.addListener((changes) => {
  if (vault.settings.key in changes) void schedule(true);
});
chrome.permissions.onRemoved.addListener(() => void schedule(true));
chrome.runtime.onStartup.addListener(() => void schedule(true));

chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  void forgetTexts(chrome.storage.local);
  void new Settings(vault.settings).load().then((settings) => keepRefusal(settings, previousVersion));
  if (reason === 'install') void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?welcome') });
  // An update drops the alarm.
  else void schedule(true);
});

chrome.runtime.onMessage.addListener((message, _sender, answer: (texts?: Texts) => void) => {
  if (message === OPEN_SETTINGS) void chrome.runtime.openOptionsPage();
  if (!wantsTexts(message)) return;
  keepTexts(chrome.storage.local, message.texts).then(answer, () => answer());
  // Keeps the line open until the texts are there.
  return true;
});

// Some browsers forget timers, for example when the extension was switched off for a while.
void schedule(false);
