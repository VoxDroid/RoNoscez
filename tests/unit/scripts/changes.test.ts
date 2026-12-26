import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = readdirSync(resolve('src'), { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts'))
  .map((file) => ({ file: file.replaceAll('\\', '/'), code: readFileSync(join(resolve('src'), file), 'utf8') }));
const having = (pattern: RegExp) => files.filter(({ code }) => pattern.test(code)).map(({ file }) => file);

/** Every POST with the address that it goes to: the one inside of the call, or the last one before it. */
const posts = files
  .flatMap(({ file, code }) =>
    [...code.matchAll(/\bpost\s*(?:<[^(]*>)?\(/g)]
      .filter(() => file !== 'core/http.ts')
      .map((match) => {
        const inside = /^\w*\s*url\('\w+', '([^']+)'/.exec(code.slice(match.index + match[0].length));
        const before = [...code.slice(0, match.index).matchAll(/url\('\w+', '([^']+)'/g)].at(-1);
        return `${file} ${(inside ?? before)?.[1]}`;
      }),
  )
  .sort();

describe('what can change an account', () => {
  it('is nothing. These posts are questions that Roblox wants asked this way', () => {
    expect(posts).toEqual([
      'api/items.ts /marketplace-items/v1/items/details',
      'api/items.ts /v1/catalog/items/details',
      'api/search.ts /v1/usernames/users',
      'api/thumbnails.ts /v1/batch',
      'api/users.ts /profile-insights-api/v1/multiProfileInsights',
      'api/users.ts /user-profile-api/v1/user/profiles/get-profiles',
      'api/users.ts /v1/presence/users',
      'api/users.ts /v1/user/following-exists',
      'api/users.ts /v1/usernames/users',
      'api/users.ts /v1/users',
    ]);
  });

  it('is left to the editor of Roblox, which is asked for it in one place', () => {
    expect(having(/\btellEditor\(/)).toEqual(['core/accessories.ts', 'features/marketplace/wear.ts']);
    expect(having(/setWearingAssets/)).toEqual(['editor.ts']);
    expect(having(/set-wearing|\/v\d\/avatar['"`]/)).toEqual([]);
  });

  it('has no other way out', () => {
    expect(having(/['"`]POST['"`]/)).toEqual(['core/http.ts']);
    expect(having(/['"`](PUT|PATCH|DELETE)['"`]|sendBeacon|XMLHttpRequest|WebSocket|\.submit\(/)).toEqual([]);
    expect(having(/\bfetch\(/)).toEqual(['background.ts', 'content.ts', 'core/http.ts', 'core/speech.ts']);
  });
});
