import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './support.ts';

/** WCAG 2.2 A and AA, on everything that RoNoscez draws. */
async function check(page: Page, include?: string) {
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
  if (include) builder.include(include);
  const { violations } = await builder.analyze();
  return violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.target.join(' ')} (${node.failureSummary})`));
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the settings, ${colorScheme}`, async ({ settings }) => {
    await settings.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const link of await settings.getByRole('navigation').getByRole('link').all()) {
      await link.click();
      expect(await check(settings)).toEqual([]);
    }
  });
}
