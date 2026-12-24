import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toChromeMessages } from '../../../scripts/messages.ts';

type Converted = ReturnType<typeof toChromeMessages>;

/** What chrome.i18n.getMessage does with a converted entry. */
function say(converted: Converted, key: string, values: string[]): string {
  const { message, placeholders = {} } = converted[key] ?? { message: '' };
  return message.replace(/\$(\w+)\$/g, (_, name: string) => {
    const content = placeholders[name]?.content ?? '';
    return content.replace(/\$([1-9])/, (__, index) => values[Number(index) - 1] ?? '');
  });
}

describe('toChromeMessages', () => {
  it('leaves a plain message alone', () => {
    expect(toChromeMessages({ a: 'Close' })).toEqual({ a: { message: 'Close' } });
    expect(toChromeMessages({})).toEqual({});
  });

  it('names every value, once each, however often it is used', () => {
    expect(toChromeMessages({ a: '$2 of $1 and $2' })).toEqual({
      a: { message: '$v2$ of $v1$ and $v2$', placeholders: { v2: { content: '$2' }, v1: { content: '$1' } } },
    });
  });

  it('names a value that touches other text', () => {
    expect(toChromeMessages({ a: 'ID$1x' })).toEqual({ a: { message: 'ID$v1$x', placeholders: { v1: { content: '$1' } } } });
  });

  it('leaves a dollar that is not followed by a value', () => {
    expect(toChromeMessages({ a: '$ and $0' })).toEqual({ a: { message: '$ and $0' } });
  });

  it('keeps the words of every English message', () => {
    const messages = JSON.parse(readFileSync(resolve('locales/en.json'), 'utf8')) as Record<string, string>;
    const converted = toChromeMessages(messages);
    const values = ['one', 'two', 'three'];
    expect(Object.keys(converted)).toEqual(Object.keys(messages));
    for (const [key, text] of Object.entries(messages)) {
      const direct = text.replace(/\$([1-9])/g, (_, index) => values[Number(index) - 1] ?? '');
      expect([key, say(converted, key, values)]).toEqual([key, direct]);
    }
  });
});
