import { expect, it } from 'vitest';
import { FRIENDS_ACCESS } from '../../../src/core/access.ts';

it('asks for no more than reading the friends service', () => {
  expect(FRIENDS_ACCESS).toEqual({ origins: ['https://friends.roblox.com/*'] });
});
