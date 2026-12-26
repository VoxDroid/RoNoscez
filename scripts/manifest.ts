import pkg from '../package.json' with { type: 'json' };
import { FRIENDS_ACCESS } from '../src/core/access.ts';

export type Browser = 'chrome' | 'firefox';

/**
 * The public key of RoNoscez in the Chrome Web Store. Without it, Chrome makes
 * up an ID from the folder, and everybody who loads a new version from another
 * one starts with nothing. It must never change, or all data is left behind.
 */
export const KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEApZ73atxruLj3ccs/hdF8DmiECJ5H7mQ9eOTcivQ3Rvpeh4QV2xxjIIrkNPFvpOz7sgX+j2dWpt8NATEyaHYQku6tb5YGeM5xN+fIe4q2EKq88N94O5qqj15PVNqgV2P4UTy4MVvnbyBOou9NxamdtBnlK4TvH92s2O3Me5gxFIxDkiftMLMrA7ZJBpAYO0dpdY/tjg+juMDY332l39NImvZG1VoI9OAsrqmKvx7AoDvaRlIhzJY6MNarc9zt3b2SFr4frFPct3KEt/jsqieTtwwRd9QjSJeEML5NZkOkI8mEuXOQPeaVuSd0ahCmcJLmDrp6RbS8Hx/z1+O2CsM17wIDAQAB';
export const STORE_ID = 'eloepbmkfogjmdanobjcnennllllegmi';

const ROBLOX = 'https://www.roblox.com/*';
const icons = Object.fromEntries([16, 32, 48, 128].map((size) => [size, `icons/${size}.png`]));

/** The manifest, with the few lines in which the browsers differ. */
export function manifest(browser: Browser): Record<string, unknown> {
  return {
    manifest_version: 3,
    name: '__MSG_extensionName__',
    description: '__MSG_extensionAbout__',
    version: pkg.version,
    homepage_url: 'https://github.com/VoxDroid/RoNoscez',
    default_locale: 'en',
    icons,
    permissions: ['storage', 'alarms'],
    optional_host_permissions: FRIENDS_ACCESS.origins,
    content_scripts: [
      { matches: [ROBLOX], js: ['content.js'], css: ['content.css'], run_at: 'document_start' },
      { matches: [ROBLOX], js: ['bridge.js'], run_at: 'document_start', world: 'MAIN' },
    ],
    action: { default_title: 'RoNoscez', default_popup: 'options.html?popup', default_icon: icons },
    options_ui: { page: 'options.html', open_in_tab: true },
    ...(browser === 'chrome'
      ? { key: KEY, background: { service_worker: 'background.js' }, minimum_chrome_version: '123' }
      : {
          background: { scripts: ['background.js'] },
          // Mozilla does not let anything from a private window be saved, not even what somebody writes on purpose.
          incognito: 'not_allowed',
          browser_specific_settings: {
            gecko: {
              id: 'ronoscez@ronoscez',
              strict_min_version: '147.0',
              data_collection_permissions: { required: ['none'] },
            },
          },
        }),
  };
}
