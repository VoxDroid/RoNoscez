/**
 * Installs the Firefox build in a real Firefox with an empty profile and checks
 * that it works on Roblox. It talks to the browser over WebDriver BiDi, so it
 * needs no other packages. Usage: node tests/e2e/firefox.ts [path to firefox]
 */
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const FIREFOX = process.argv[2] ?? process.env['RN_FIREFOX'] ?? 'firefox';
const PORT = 9333;
const profile = await mkdtemp(join(tmpdir(), 'ronoscez-firefox-'));
const browser = spawn(FIREFOX, ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', String(PORT)], {
  stdio: 'ignore',
});
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function connect(): Promise<WebSocket> {
  for (let tries = 0; tries < 60; tries++) {
    const socket = new WebSocket(`ws://127.0.0.1:${PORT}/session`);
    const open = await new Promise<boolean>((done) => {
      socket.addEventListener('open', () => done(true));
      socket.addEventListener('error', () => done(false));
    });
    if (open) return socket;
    await wait(500);
  }
  throw new Error('Firefox did not start');
}

let failed = false;
try {
  const socket = await connect();
  const waiting = new Map<number, (message: { result?: unknown; error?: string; message?: string }) => void>();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(String(data));
    waiting.get(message.id)?.(message);
  });
  let last = 0;
  const send = <T>(method: string, params: object): Promise<T> =>
    new Promise((done, fail) => {
      const id = ++last;
      waiting.set(id, ({ result, error, message }) =>
        error ? fail(new Error(`${method}: ${error} ${message}`)) : done(result as T),
      );
      socket.send(JSON.stringify({ id, method, params }));
    });

  const { capabilities } = await send<{ capabilities: { browserVersion: string } }>('session.new', { capabilities: {} });
  console.log(`Firefox ${capabilities.browserVersion}`);
  await send('webExtension.install', { extensionData: { type: 'path', path: resolve('dist/firefox') } });
  const { context } = await send<{ context: string }>('browsingContext.create', { type: 'tab' });
  const evaluate = async (expression: string) => {
    const answer = await send<{ result?: { value?: unknown } }>('script.evaluate', {
      expression,
      target: { context },
      awaitPromise: true,
    });
    // Without a result the element is not there yet.
    return answer.result?.value;
  };
  const check = async (name: string, path: string, expression: string) => {
    await send('browsingContext.navigate', { context, url: `https://www.roblox.com${path}`, wait: 'interactive' });
    for (let tries = 0; tries < 60; tries++) {
      if (await evaluate(`Boolean(${expression})`)) return console.log(`  ok  ${name}`);
      await wait(500);
    }
    failed = true;
    console.log(`  x   ${name}`);
  };
  await check(
    'an experience shows its numbers',
    '/games/920587237/Adopt-Me',
    `document.querySelectorAll('.rn-experience-facts .rn-fact').length >= 6`,
  );
  await check(
    'the panel follows the style of the page',
    '/games/920587237/Adopt-Me',
    `getComputedStyle(document.querySelector('.rn-facts')).display === 'grid'`,
  );
  await check(
    'servers are listed',
    '/games/920587237/Adopt-Me#!/game-instances',
    `document.querySelectorAll('.rn-servers .rn-row').length > 5`,
  );
  await check(
    'a profile shows when it was made',
    '/users/156/profile',
    `/2006/.test(document.querySelector('.user-profile-header .rn-pills')?.textContent)`,
  );
  await check('an item has a price history', '/catalog/1365767/Valkyrie-Helm', `document.querySelector('.rn-chart-line')`);
  socket.close();
} finally {
  browser.kill();
  await wait(1500);
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
process.exitCode = failed ? 1 : 0;
