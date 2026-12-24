import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import english from '../../../locales/en.json' with { type: 'json' };
import project from '../../../package.json' with { type: 'json' };
import { CATALOG } from '../../../src/catalog.ts';

const root = resolve(import.meta.dirname, '../../..');
const files = ['.', 'docs'].flatMap((folder) =>
  readdirSync(join(root, folder))
    .filter((name) => name.endsWith('.md'))
    .map((name) => join(root, folder, name)),
);
const read = (file: string) => readFileSync(file, 'utf8');
/** The names GitHub gives to headings. */
const anchors = (file: string) =>
  [...read(file).matchAll(/^#+ (.+)$/gm)].map(([, title = '']) =>
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .replaceAll(' ', '-'),
  );

it.each(files)('every link inside the project leads somewhere: %s', (file) => {
  const links = [...read(file).matchAll(/\]\(([^)\s]+)\)|src="([^"]+)"/g)].map(([, link, source]) => link ?? source ?? '');
  const broken = links
    .filter((link) => !/^https?:/.test(link))
    .filter((link) => {
      const [path = '', anchor] = link.split('#');
      const target = path ? resolve(dirname(file), path) : file;
      return !existsSync(target) || (anchor !== undefined && !anchors(target).includes(anchor));
    });
  expect(broken).toEqual([]);
});

it.each(files)('every command exists: %s', (file) => {
  const own = ['install', 'exec', 'run', ...Object.keys(project.scripts)];
  // Prose may say "pnpm" too, so look at code only.
  const code = [...read(file).matchAll(/```sh\n([\s\S]*?)```|`([^`\n]+)`/g)].map(([, block, inline]) => block ?? inline ?? '');
  const used = code.flatMap((text) => [...text.matchAll(/\bpnpm (?:run )?([\w:]+)/g)].map(([, name = '']) => name));
  expect(used.filter((name) => !own.includes(name))).toEqual([]);
});

it('the list of features is complete, and says which ones are off', () => {
  const text = read(join(root, 'docs/features.md'));
  const texts = english as Record<string, string | { message: string }>;
  const ids = Object.keys(CATALOG) as (keyof typeof CATALOG)[];
  expect(text).toContain(`${ids.length} features`);
  const missing = ids.filter((id) => {
    const entry = texts[`f_${id}`] as string | { message: string };
    const name = typeof entry === 'string' ? entry : entry.message;
    const off = text.includes(`**${name}** (off)`);
    return !text.includes(`| **${name}**`) || off === CATALOG[id].on;
  });
  expect(missing).toEqual([]);
});
