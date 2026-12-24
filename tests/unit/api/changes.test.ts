import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = readdirSync(resolve('src'), { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts'))
  .map((file) => ({ file: file.replaceAll('\\', '/'), code: readFileSync(join(resolve('src'), file), 'utf8') }));

/** Questions that Roblox wants asked with POST. They change nothing. */
const QUESTIONS = [
  '/profile-insights-api/v1/multiProfileInsights',
  '/v1/catalog/items/details',
  '/v1/user/following-exists',
  '/v1/batch',
  '/v1/usernames/users',
  '/v1/users',
];
const CHANGE = '/v2/avatar/set-wearing-assets';

describe('what can change an account', () => {
  it('is one address, and it is only used where somebody presses Save', () => {
    const posts = files.flatMap(({ file, code }) => [...code.matchAll(/http\.post\(/g)].map(() => file));
    const paths = files
      .filter(({ file }) => posts.includes(file))
      .flatMap(({ code }) => [...code.matchAll(/'(\/[\w/-]+)'/g)].map(([, path]) => path as string));
    expect(posts.filter((file) => file !== 'api/avatar.ts')).toHaveLength(7);
    expect(posts.filter((file) => file === 'api/avatar.ts')).toHaveLength(1);
    expect([...QUESTIONS, CHANGE].filter((path) => !paths.includes(path))).toEqual([]);
    expect(files.filter(({ code }) => code.includes('avatar.wear(')).map(({ file }) => file)).toEqual([
      'features/marketplace/wear.ts',
    ]);
    expect(files.filter(({ code }) => code.includes('set-wearing-assets')).map(({ file }) => file)).toEqual(['api/avatar.ts']);
  });

  it('never uses another way to send something', () => {
    const other = files.filter(({ code }) => /'(PUT|PATCH|DELETE)'|sendBeacon|XMLHttpRequest|WebSocket/.test(code));
    expect(other.map(({ file }) => file)).toEqual([]);
  });
});
