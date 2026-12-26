export const OPEN_SETTINGS = 'ronoscez:settings';
/** What the toolbar window asks the page behind it: which kind of page it is. */
export const ASK_PAGE = 'ronoscez:page';

/** Pages cannot open the settings themselves, so the background script does. */
export function openSettings(): void {
  void chrome.runtime.sendMessage(OPEN_SETTINGS);
}
