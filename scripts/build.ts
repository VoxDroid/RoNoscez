/**
 * Builds the extension into dist/chrome and dist/firefox.
 *
 *   node scripts/build.ts            once
 *   node scripts/build.ts --watch    again after every change
 *   node scripts/build.ts --coverage with names and source maps, for the tests in a browser
 */
import { watch } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { type BuildOptions, build } from 'esbuild';
import { type Browser, manifest } from './manifest.ts';
import { toChromeMessages } from './messages.ts';

const { values } = parseArgs({ options: { watch: { type: 'boolean' }, coverage: { type: 'boolean' } } });

async function bundle(browser: Browser): Promise<void> {
  const out = `dist/${browser}`;
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  const shared: BuildOptions = {
    bundle: true,
    outdir: out,
    target: browser === 'chrome' ? 'chrome123' : 'firefox147',
    charset: 'utf8',
    legalComments: 'none',
    minify: !values.coverage,
    sourcemap: values.coverage ? 'inline' : false,
    external: ['/fonts/*'],
    logLevel: 'warning',
  };
  await Promise.all([
    build({
      ...shared,
      format: 'iife',
      entryPoints: { content: 'src/content.ts', bridge: 'src/bridge.ts', background: 'src/background.ts' },
    }),
    build({ ...shared, format: 'iife', entryPoints: { options: 'src/options/main.ts' } }),
    build({ ...shared, entryPoints: { content: 'src/styles/content.css', options: 'src/options/options.css' } }),
    cp('src/options/options.html', `${out}/options.html`),
    cp('assets/icons', `${out}/icons`, { recursive: true }),
    cp('assets/fonts', `${out}/fonts`, { recursive: true }),
    cp('LICENSE', `${out}/LICENSE`),
    writeFile(`${out}/manifest.json`, `${JSON.stringify(manifest(browser), null, 2)}\n`),
  ]);

  for (const file of await readdir('locales')) {
    const folder = `${out}/_locales/${file.replace('.json', '')}`;
    await mkdir(folder, { recursive: true });
    const messages = toChromeMessages(JSON.parse(await readFile(`locales/${file}`, 'utf8')));
    await writeFile(`${folder}/messages.json`, JSON.stringify(messages));
  }
}

async function all(): Promise<void> {
  const start = performance.now();
  await Promise.all([bundle('chrome'), bundle('firefox')]);
  console.log(`Built dist/chrome and dist/firefox in ${Math.round(performance.now() - start)} ms`);
}

await all();

if (values.watch) {
  let timer: NodeJS.Timeout | undefined;
  for (const folder of ['src', 'locales', 'assets']) {
    watch(folder, { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => all().catch(console.error), 100);
    });
  }
}
