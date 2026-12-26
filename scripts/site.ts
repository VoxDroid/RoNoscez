/**
 * Makes the website in dist/site: the page from `site`, with every feature
 * from the catalog and the English texts, so that it never says anything
 * else than the extension.
 * Usage: node scripts/site.ts
 */
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import english from '../locales/en.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };
import { CATALOG, FEATURE_IDS, type FeatureId, SECTIONS } from '../src/catalog.ts';
import { manifest, STORE_ID } from './manifest.ts';

const OUT = 'dist/site';
const ADDRESS = 'https://voxdroid.github.io/RoNoscez/';
/**
 * The version that the Chrome Web Store has. As long as it is an older one, the
 * page says so next to the button. Change it, and publish the page again, when
 * the store has caught up.
 */
const IN_STORE = '0.1.0';
const texts = english as Record<string, string | { message: string }>;

const say = (key: string): string => {
  const text = texts[key];
  if (text === undefined) throw new Error(`There is no text called ${key}`);
  return (typeof text === 'string' ? text : text.message).replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
};

const row = (id: FeatureId): string => {
  const { on } = CATALOG[id];
  return `<li class="feature" data-feature="${id}"><svg aria-hidden="true"><use href="#eye-${on ? 2 : 0}"/></svg><div><strong>${say(`f_${id}`)}</strong>${on ? '' : ' <small>off at first</small>'}<p>${say(`f_${id}_about`)}</p></div></li>`;
};
const sections = SECTIONS.map(
  (section) =>
    `<section class="group" id="${section}" role="tabpanel" aria-labelledby="tab-${section}"><h3>${say(`section_${section}`)}</h3><p class="about">${say(`section_${section}_about`)}</p><ul>${FEATURE_IDS.filter(
      (id) => CATALOG[id].section === section,
    )
      .map(row)
      .join('')}</ul></section>`,
);
const tabs = SECTIONS.map(
  (section) =>
    `<button type="button" role="tab" id="tab-${section}" data-section="${section}" aria-controls="${section}">${say(`section_${section}`)}</button>`,
);

const { minimum_chrome_version: chrome } = manifest('chrome');
const { gecko } = manifest('firefox')['browser_specific_settings'] as { gecko: { strict_min_version: string } };
const languages = (await readdir('locales')).filter((file) => file.endsWith('.json'));

const values: Record<string, string> = {
  address: ADDRESS,
  chrome: String(chrome),
  count: String(FEATURE_IDS.length),
  firefox: String(Number.parseInt(gecko.strict_min_version, 10)),
  languages: String(languages.length),
  late:
    IN_STORE === pkg.version
      ? ''
      : ` <strong>The store still has version ${IN_STORE}, with fewer features and in English only, until ${pkg.version} is through its review.</strong>`,
  sections: sections.join('\n          '),
  store: `https://chromewebstore.google.com/detail/ronoscez/${STORE_ID}`,
  tabs: tabs.join(''),
  version: pkg.version,
};
const page = (await readFile('site/index.html', 'utf8')).replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
  const value = values[name];
  if (value === undefined) throw new Error(`Nobody knows what {{${name}}} is`);
  return value;
});

await rm(OUT, { recursive: true, force: true });
await mkdir(`${OUT}/images`, { recursive: true });
await Promise.all([
  writeFile(`${OUT}/index.html`, page),
  // GitHub would leave out files that begin with an underscore, and run its own tool over the rest.
  writeFile(`${OUT}/.nojekyll`, ''),
  cp('site/404.html', `${OUT}/404.html`),
  cp('assets/icons/mark.svg', `${OUT}/mark.svg`),
  cp('assets/fonts', `${OUT}/fonts`, { recursive: true }),
  ...['servers', 'experience', 'history', 'search']
    .flatMap((name) => [`${name}.webp`, `${name}-small.webp`])
    .concat('social-preview.png')
    .map((file) => cp(`docs/images/${file}`, `${OUT}/images/${file}`)),
  build({
    entryPoints: ['site/site.ts', 'site/site.css'],
    outdir: OUT,
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['chrome123', 'firefox121', 'safari17.5'],
    external: ['fonts/*'],
    legalComments: 'none',
    logLevel: 'warning',
  }),
]);
console.log(`${OUT}: ${FEATURE_IDS.length} features`);
