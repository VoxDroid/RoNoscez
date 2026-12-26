/**
 * Measures what an extension costs on real Roblox pages, signed out.
 *
 * Usage: node tests/bench/bench.ts [rounds] name=folder [name=folder ...]
 * RN_PAGES=profile,charts measures only these pages. Leave the computer alone
 * meanwhile: when the page without any extension takes much longer than usual,
 * something else was running, and the numbers say nothing.
 *
 * Every visit gets a new browser profile. The contenders take turns, so a slow
 * minute of the network is shared by all of them. "Main thread" is the time that
 * the page's process was busy, as counted by Chromium itself.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const PAGES = { experience: '/games/920587237/Adopt-Me', profile: '/users/156/profile', charts: '/charts' };
const SETTLE = 8000;
const wanted = process.env['RN_PAGES']?.split(',');

interface Visit {
  busy: number;
  script: number;
  /** Working out which style everything has. A single costly rule shows here, and nowhere else. */
  style: number;
  blocked: number;
  heap: number;
  requests: number;
  elsewhere: string[];
}

const [first = '5', ...rest] = process.argv.slice(2);
const rounds = Number(first);
const contenders = new Map<string, string | null>([['nothing', null]]);
for (const entry of rest) {
  const [name = '', folder = ''] = entry.split('=');
  contenders.set(name, resolve(folder));
}

async function visit(folder: string | null, path: string): Promise<Visit> {
  const profile = await mkdtemp(join(tmpdir(), 'ronoscez-bench-'));
  const executablePath = process.env['RN_CHROMIUM'];
  const context = await chromium.launchPersistentContext(profile, {
    ...(executablePath ? { executablePath } : { channel: 'chromium' }),
    headless: false,
    viewport: { width: 1360, height: 900 },
    args: ['--headless=new', ...(folder ? [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`] : [])],
  });
  try {
    // Time for the extension to install itself, and for any welcome page to open.
    await new Promise((done) => setTimeout(done, 2500));
    const page = await context.newPage();
    for (const other of context.pages()) if (other !== page) await other.close();
    await page.addInitScript(() => {
      const target = window as unknown as { blocked: number };
      target.blocked = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) target.blocked += Math.max(0, entry.duration - 50);
      }).observe({ type: 'longtask', buffered: true });
    });
    const hosts = new Set<string>();
    let requests = 0;
    context.on('request', (request) => {
      const address = new URL(request.url());
      if (!address.protocol.startsWith('http')) return;
      requests++;
      hosts.add(address.hostname);
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.goto(`https://www.roblox.com${path}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(SETTLE);
    const { metrics } = await cdp.send('Performance.getMetrics');
    const metric = (name: string) => metrics.find((entry) => entry.name === name)?.value ?? 0;
    return {
      busy: metric('TaskDuration') * 1000,
      script: metric('ScriptDuration') * 1000,
      style: metric('RecalcStyleDuration') * 1000,
      blocked: await page.evaluate(() => (window as unknown as { blocked: number }).blocked),
      heap: metric('JSHeapUsedSize') / 1e6,
      requests,
      elsewhere: [...hosts],
    };
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

for (const [name, path] of Object.entries(PAGES).filter(([page]) => wanted?.includes(page) ?? true)) {
  const results = new Map<string, Visit[]>([...contenders.keys()].map((key) => [key, []]));
  for (let round = 0; round < rounds; round++) {
    for (const [contender, folder] of contenders) results.get(contender)?.push(await visit(folder, path));
  }
  const usual = new Set((results.get('nothing') ?? []).flatMap((entry) => entry.elsewhere));
  console.log(`\n${name}, median of ${rounds}`);
  console.table(
    Object.fromEntries(
      [...results].map(([contender, visits]) => {
        const of = (key: 'busy' | 'script' | 'style' | 'blocked' | 'heap' | 'requests') =>
          Math.round(median(visits.map((entry) => entry[key])));
        const extra = new Set(visits.flatMap((entry) => entry.elsewhere).filter((host) => !usual.has(host)));
        return [
          contender,
          {
            'main thread ms': of('busy'),
            'script ms': of('script'),
            'style ms': of('style'),
            'blocked ms': of('blocked'),
            'heap MB': of('heap'),
            requests: of('requests'),
            'new hosts': [...extra].join(' '),
          },
        ];
      }),
    ),
  );
}
