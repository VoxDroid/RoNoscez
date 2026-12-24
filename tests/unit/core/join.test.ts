import { expect, it, vi } from 'vitest';
import { JOIN_EVENT, join, serverLink } from '../../../src/core/join.ts';

it('makes a link to one server and escapes what goes in', () => {
  expect(serverLink(20, 'a-b')).toBe('https://www.roblox.com/games/start?placeId=20&gameInstanceId=a-b');
  expect(serverLink(20, 'x&y=1')).toBe('https://www.roblox.com/games/start?placeId=20&gameInstanceId=x%26y%3D1');
});

it('leaves it to the launcher of the page when that is there', () => {
  const assign = vi.spyOn(location, 'assign').mockImplementation(() => undefined);
  const details: unknown[] = [];
  const listener = (event: Event) => {
    details.push(JSON.parse((event as CustomEvent<string>).detail));
    event.preventDefault();
  };
  document.addEventListener(JOIN_EVENT, listener);
  join(20, 'server');
  join(20);
  document.removeEventListener(JOIN_EVENT, listener);
  expect(details).toEqual([
    { placeId: 20, serverId: 'server' },
    { placeId: 20, serverId: null },
  ]);
  expect(assign).not.toHaveBeenCalled();
});

it('goes to the start page of Roblox otherwise', () => {
  const assign = vi.spyOn(location, 'assign').mockImplementation(() => undefined);
  join(20, 'server');
  join(20);
  expect(assign.mock.calls).toEqual([
    ['https://www.roblox.com/games/start?placeId=20&gameInstanceId=server'],
    ['https://www.roblox.com/games/start?placeId=20'],
  ]);
});
