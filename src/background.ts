import { OPEN_SETTINGS } from './core/settings-page.ts';

/** Opens the settings when asked to and after installing. It sleeps the rest of the time. */
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') void chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener((message) => {
  if (message === OPEN_SETTINGS) void chrome.runtime.openOptionsPage();
});
