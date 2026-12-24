export const OPEN_SETTINGS = 'ronoscez:settings';

/** Pages cannot open the settings themselves, so the background script does. */
export function openSettings(): void {
  void chrome.runtime.sendMessage(OPEN_SETTINGS);
}
