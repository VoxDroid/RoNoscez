import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Browser, KEY, manifest, STORE_ID } from '../../../scripts/manifest.ts';

const read = (path: string) => readFileSync(resolve(path), 'utf8');
const BROWSERS: Browser[] = ['chrome', 'firefox'];

interface Manifest {
  version: string;
  icons: Record<string, string>;
  permissions: string[];
  host_permissions?: string[];
  optional_host_permissions: string[];
  web_accessible_resources?: unknown;
  content_scripts: { matches: string[]; js: string[]; css?: string[]; run_at: string; world?: string }[];
  action: { default_popup: string; default_icon: Record<string, string> };
  options_ui: { page: string; open_in_tab: boolean };
  background: { service_worker?: string; scripts?: string[] };
  minimum_chrome_version?: string;
  browser_specific_settings?: { gecko: { id: string; data_collection_permissions: unknown } };
}

const of = (browser: Browser) => manifest(browser) as unknown as Manifest;

it('has the same ID in Chrome as in the store, wherever it is loaded from', () => {
  // This is how Chrome does it. With another ID, everybody would lose what they saved.
  const digest = createHash('sha256').update(Buffer.from(KEY, 'base64')).digest('hex').slice(0, 32);
  expect([...digest].map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 16))).join('')).toBe(STORE_ID);
  expect(manifest('chrome')['key']).toBe(KEY);
  expect(manifest('firefox')).not.toHaveProperty('key');
});

describe.each(BROWSERS)('the %s manifest', (browser) => {
  const made = of(browser);

  it('carries the version of the package', () => {
    expect(made.version).toBe(JSON.parse(read('package.json')).version);
    expect(manifest(browser)['manifest_version']).toBe(3);
  });

  it('asks for storage, a timer and roblox.com only', () => {
    expect(made.permissions).toEqual(['storage', 'alarms']);
    // Not given when installing. The browser asks for it when somebody turns on the one option that needs it.
    expect(made.optional_host_permissions).toEqual(['https://friends.roblox.com/*']);
    expect(made.host_permissions).toBeUndefined();
    expect(made.web_accessible_resources).toBeUndefined();
    for (const script of made.content_scripts) expect(script.matches).toEqual(['https://www.roblox.com/*']);
  });

  it('runs only the small bridge inside the page itself', () => {
    expect(made.content_scripts).toEqual([
      expect.objectContaining({ js: ['content.js'], css: ['content.css'], run_at: 'document_start' }),
      expect.objectContaining({ js: ['bridge.js'], run_at: 'document_start', world: 'MAIN' }),
    ]);
    expect(made.content_scripts[0]).not.toHaveProperty('world');
  });

  it('only names files that the build makes', () => {
    const build = read('scripts/build.ts');
    for (const file of ['content', 'bridge', 'background']) expect(build).toContain(`${file}: 'src/${file}.ts'`);
    expect(build).toContain("options: 'src/options/main.ts'");
    expect(made.options_ui).toEqual({ page: 'options.html', open_in_tab: true });
    expect(made.action.default_popup).toBe('options.html?popup');
    expect(Object.keys(made.icons)).toEqual(['16', '32', '48', '128']);
    for (const path of Object.values(made.icons)) expect(existsSync(resolve('assets', path))).toBe(true);
    expect(made.action.default_icon).toEqual(made.icons);
  });

  it('takes its name and description from the messages', () => {
    const messages = JSON.parse(read('locales/en.json')) as Record<string, string>;
    const names = JSON.stringify(made).match(/__MSG_(\w+)__/g) ?? [];
    expect(names).toEqual(['__MSG_extensionName__', '__MSG_extensionAbout__']);
    for (const name of names) expect(messages[name.slice(6, -2)]).toBeTruthy();
    expect(manifest(browser)['default_locale']).toBe('en');
  });
});

describe('where the browsers differ', () => {
  it('gives Chrome a service worker', () => {
    const made = of('chrome');
    expect(made.background).toEqual({ service_worker: 'background.js' });
    expect(made.minimum_chrome_version).toBe('123');
    expect(made.browser_specific_settings).toBeUndefined();
  });

  it('gives Firefox a background script, an id and the promise to collect nothing', () => {
    const made = of('firefox');
    expect(made.background).toEqual({ scripts: ['background.js'] });
    expect(made.minimum_chrome_version).toBeUndefined();
    expect(made.browser_specific_settings?.gecko.id).toBe('ronoscez@ronoscez');
    expect(made.browser_specific_settings?.gecko.data_collection_permissions).toEqual({ required: ['none'] });
  });
});
