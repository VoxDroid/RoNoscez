import { vi } from 'vitest';
import { toChromeMessages } from '../../scripts/messages.ts';

/** Answers for the text files inside of the extension, by language, in the form that the build gives them. */
export function textFiles(files: Record<string, Record<string, string>>, others?: typeof fetch) {
  const asked: string[] = [];
  const fake: typeof fetch = async (address, ...rest) => {
    const name = /^chrome-extension:\/\/made-up\/_locales\/(\w+)\/messages\.json$/.exec(String(address))?.[1];
    if (!name) {
      if (others) return others(address, ...rest);
      throw new TypeError(`Nothing is at ${address}`);
    }
    asked.push(name);
    if (!files[name]) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(toChromeMessages(files[name])));
  };
  vi.stubGlobal('fetch', fake);
  return asked;
}
