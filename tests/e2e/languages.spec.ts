import { readFileSync } from 'node:fs';
import { expect, shell, test } from './support.ts';

const COMMUNITY = shell('<div class="group-profile-header"><h1>x</h1></div>', { user: 7 });
const ANSWERS = {
  'groups /v1/groups/7/roles': { roles: [] },
  'groups /v1/groups/7': { id: 7, name: 'x', memberCount: 12345 },
  'groups /v1/users/7/groups/roles': { data: [] },
  'groups /v2/users/7/groups/roles': { data: [] },
  'groups /v2/groups': { data: [] },
  'games /v2/groups/7': { data: [], nextPageCursor: null },
};
const inLanguage = (language: string, way = 'ltr') =>
  COMMUNITY.replace('<html lang="en">', `<html lang="${language}">`).replace('<body', `<body dir="${way}"`);
/** What a translation says about 12,345 members. */
const members = (name: string, form: string, count: string) =>
  JSON.parse(readFileSync(`locales/${name}.json`, 'utf8'))[`members_${form}`].replace('$1', count);

test('a page is spoken to in the language that Roblox has there', async ({ visit, stored, settings, complaints }) => {
  const german = await visit('/de/communities/7/x', inLanguage('de'), ANSWERS);
  await expect(german.getByText(members('de', 'other', '12.345'))).toBeVisible();
  expect(await stored('spoken')).toBe('de');
  // The second time the texts are there already, and another language takes their place.
  const again = await visit('/de/communities/7/x', inLanguage('de'), ANSWERS);
  await expect(again.getByText(members('de', 'other', '12.345'))).toBeVisible();
  const chinese = await visit('/communities/7/x', inLanguage('zh-hant'), ANSWERS);
  await expect(chinese.getByText(members('zh_TW', 'other', '12,345'))).toBeVisible();
  // The settings, which are not a page of Roblox, follow.
  await settings.reload();
  await expect(settings.locator('html')).toHaveAttribute('lang', 'zh-TW');
  expect(complaints).toEqual([]);
});

test('an account in a language that Roblox does not show its pages in', async ({ visit, stored, complaints }) => {
  let asked = 0;
  const answers = {
    ...ANSWERS,
    'locale /v1/locales/user-locale': () => {
      asked++;
      return { supportedLocale: { id: 1, locale: 'ru_ru' } };
    },
  };
  const page = await visit('/communities/7/x', COMMUNITY, answers);
  await expect(page.getByText(members('ru', 'many', '12 345'))).toBeVisible();
  expect(await stored('account')).toMatchObject({ userId: 7, language: 'ru_ru' });
  const next = await visit('/communities/7/x', COMMUNITY, answers);
  await expect(next.getByText(members('ru', 'many', '12 345'))).toBeVisible();
  expect(asked).toBe(1);
  expect(complaints).toEqual([]);
});

test('another language is chosen in the settings, and an open page changes at once', async ({ visit, settings, stored }) => {
  const page = await visit('/communities/7/x', COMMUNITY, ANSWERS);
  await expect(page.getByText('12,345 members')).toBeVisible();
  // Only what a person does counts, so this is done with the keyboard.
  await settings.getByRole('combobox', { name: 'Language' }).focus();
  await settings.keyboard.type('Fran');
  await expect(settings.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByText('12,345 members')).toHaveCount(0);
  await expect(page.getByText(/^12.345\smembres$/)).toHaveCount(1);
  await settings.getByRole('combobox', { name: 'Langue' }).focus();
  await settings.keyboard.press('Home');
  await expect(settings.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('12,345 members')).toHaveCount(1);
  expect((await stored('language')) ?? '').toBe('');
});

test('Arabic goes from right to left, on the page and in the settings', async ({ visit, settings }) => {
  const page = await visit('/ar/communities/7/x', inLanguage('ar', 'rtl'), ANSWERS);
  const pill = page.getByText(members('ar', 'many', '12,345')).or(page.getByText(members('ar', 'other', '12,345')));
  await expect(pill.first()).toBeVisible();
  expect(await pill.first().evaluate((element) => getComputedStyle(element).direction)).toBe('rtl');
  await settings.reload();
  const box = async (selector: string) => (await settings.locator(selector).first().boundingBox())?.x ?? 0;
  expect(await box('.brand')).toBeGreaterThan(await box('.top .rn-search'));
  // An eye that is open sits at the end of its switch, and that is on the left here.
  const toggle = settings.locator('.options .rn-toggle[aria-checked=true]').first();
  await settings.getByRole('navigation').getByRole('link').nth(1).click();
  const side = await toggle.evaluate((element) => getComputedStyle(element, '::before').translate);
  expect(side).toBe('-20px');
});

test('without the texts of a language, everything still works in English', async ({ visit, store, complaints }) => {
  await store({ language: 'klingon' });
  const page = await visit('/communities/7/x', inLanguage('xx'), ANSWERS);
  await expect(page.getByText('12,345 members')).toBeVisible();
  expect(complaints).toEqual([]);
});
