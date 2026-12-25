import { expect, it } from 'vitest';
import { isOtherServers, saysSponsored } from '../../../src/core/words.ts';

it.each(['Other Servers', ' other servers\n', 'Andere Server', '其他伺服器', 'خوادم أخرى', 'Máy Chủ khác'])(
  'knows the title "%s"',
  (title) => {
    expect(isOtherServers(title)).toBe(true);
    expect(saysSponsored(title)).toBe(false);
  },
);

it.each(['Sponsored', 'Sponsored Experiences', 'Gesponsert', 'Patrocinadas', 'スポンサー広告', '赞助'])(
  'sees that "%s" is paid for',
  (title) => {
    expect(saysSponsored(title)).toBe(true);
    expect(isOtherServers(title)).toBe(false);
  },
);

it.each(['', 'Servers', 'Friends’ servers', 'Other Servers near you', 'Recommended'])('makes nothing of "%s"', (title) => {
  expect(isOtherServers(title)).toBe(false);
  expect(saysSponsored(title)).toBe(false);
});
