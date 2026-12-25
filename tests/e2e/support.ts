import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type BrowserContext, test as base, chromium, expect, type Page, type Worker } from '@playwright/test';

const EXTENSION = resolve(import.meta.dirname, '../../dist/chrome');

type Answer = unknown | ((request: { url: URL; body: unknown }) => unknown);

interface Tools {
  context: BrowserContext;
  worker: Worker;
  /** Problems that the extension wrote to the console of any page. */
  complaints: string[];
  settings: Page;
  /** Shows this HTML at an address of Roblox, and answers its services from `answers`. */
  visit: (path: string, html: string, answers?: Record<string, Answer>) => Promise<Page>;
  store: (values: Record<string, unknown>) => Promise<void>;
  stored: (key: string) => Promise<unknown>;
}

/** A browser with nothing in it but the extension, new for every test. */
export const test = base.extend<Tools>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the names from this pattern.
  context: async ({}, use, { project }) => {
    const profile = await mkdtemp(join(tmpdir(), 'ronoscez-'));
    const context = await chromium.launchPersistentContext(profile, {
      // Set RN_CHROMIUM to use a Chromium that is already on this computer.
      ...(process.env['RN_CHROMIUM'] ? { executablePath: process.env['RN_CHROMIUM'] } : { channel: 'chromium' }),
      headless: !process.env['RN_CHROMIUM'],
      locale: 'en-US',
      viewport: { width: 1360, height: 900 },
      args: [
        ...(process.env['RN_CHROMIUM'] ? ['--headless=new'] : []),
        `--disable-extensions-except=${EXTENSION}`,
        `--load-extension=${EXTENSION}`,
        // Made-up pages get made-up answers only. What the browser fetches ahead goes past those, and must not get to Roblox.
        ...(project.name === 'live' ? [] : ['--host-resolver-rules=MAP * ~NOTFOUND']),
      ],
    });
    // Installing opens the settings once. Close them, so that every test starts from nothing.
    const welcome = () => context.pages().find((page) => page.url().endsWith('/options.html?welcome'));
    await expect.poll(() => welcome() !== undefined).toBe(true);
    // Chromium loses the texts of an extension when its first page closes while it still opens.
    await welcome()?.getByRole('navigation').waitFor();
    await welcome()?.close();
    await use(context);
    await context.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  },
  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
  },
  complaints: async ({ context }, use) => {
    const found: string[] = [];
    const listen = (page: Page) => {
      page.on('console', (message) => {
        if (message.text().includes('[RoNoscez]')) found.push(message.text());
      });
      page.on('pageerror', (error) => {
        if (String(error.stack).includes('chrome-extension://')) found.push(String(error));
      });
    };
    context.pages().forEach(listen);
    context.on('page', listen);
    await use(found);
  },
  settings: async ({ context, worker }, use) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/options.html`);
    await use(page);
  },
  store: async ({ worker }, use) => {
    await use((values) => worker.evaluate((all) => chrome.storage.local.set(all), values));
  },
  stored: async ({ worker }, use) => {
    await use((key) => worker.evaluate(async (name) => (await chrome.storage.local.get(name))[name], key));
  },
  visit: async ({ context, worker }, use) => {
    await use(async (path, html, answers = {}) => {
      // The extension has to be ready before the page is.
      await worker.evaluate(() => chrome.runtime.id);
      const page = await context.newPage();
      await page.route('https://*.roblox.com/**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.host === 'www.roblox.com') {
          if (request.resourceType() !== 'document') return route.fulfill({ status: 204 });
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
        }
        const all: Record<string, Answer> = { ...answers, 'economy /v1/users/7/currency': { robux: 1234 } };
        const key = Object.keys(all).find((name) => {
          const [service, start = ''] = name.split(' ');
          return url.host === `${service}.roblox.com` && url.pathname.startsWith(start);
        });
        const headers = {
          'access-control-allow-origin': 'https://www.roblox.com',
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers': 'content-type,x-csrf-token',
        };
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
        if (!key) return route.fulfill({ status: 404, headers, json: { errors: [] } });
        const answer = all[key];
        const json = typeof answer === 'function' ? await answer({ url, body: request.postDataJSON() }) : answer;
        return route.fulfill({ headers, json });
      });
      await page.goto(`https://www.roblox.com${path}`);
      return page;
    });
  },
});

export { expect };

/** The parts of a Roblox page that every page has. `user` signs a made-up person in. */
export function shell(content: string, { user = 0, theme = 'dark' } = {}): string {
  return `<!doctype html><html lang="en"><head><title>Roblox</title>
    ${user ? `<meta name="user-data" data-userid="${user}" data-name="tester">` : ''}
    <meta name="csrf-token" data-token="made-up">
    <style>body{margin:0;font:16px sans-serif;background:${theme === 'dark' ? '#111216;color:#f7f7f8' : '#fff;color:#202227'}}</style>
    </head><body class="rbx-body ${theme}-theme">
    <div id="header"><span id="nav-robux-amount" class="text-robux">1K+</span>
      <ul id="settings-popover-menu"><li><a class="rbx-menu-item" href="/my/account">Settings</a></li></ul></div>
    <div id="container-main"><div class="content">${content}</div></div>
    <footer class="container-footer" id="footer-container">Footer</footer></body></html>`;
}

/**
 * The newer way in which Roblox builds a page, as of December 2026: the avatar editor, messages and gift cards. It has no
 * #content, and nothing in its names says which part is the one with the links at the bottom.
 */
export function newShell(content: string, { user = 7, menu = '' } = {}): string {
  return `<!doctype html><html lang="en"><head><title>Roblox</title>
    ${user ? `<meta name="user-data" data-userid="${user}" data-name="tester">` : ''}
    <meta name="csrf-token" data-token="made-up">
    <style>body{margin:0;font:16px sans-serif;background:#111216;color:#f7f7f8} .left-nav-offset{margin-left:289px}
      .min-height{min-height:100vh}</style>
    </head><body class="relative dark-theme logged-in left-nav-new-width">
    <main class="grid min-height"><div id="header"><ul id="settings-popover-menu"><li><a class="rbx-menu-item" href="/my/account">Settings</a></li></ul></div>
      ${menu}<div id="container-main" class="left-nav-offset relative flex flex-col"><div class="width-full">${content}</div></div></main>
    <div class="left-nav-offset"><div class="padding-medium"><footer class="margin-x-auto"><nav><ul><li><a href="/info/about-us">About Us</a></li></ul></nav><p>Roblox Corporation</p></footer></div></div>
    </body></html>`;
}
