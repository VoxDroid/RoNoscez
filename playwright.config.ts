import { defineConfig } from '@playwright/test';

/**
 * Two groups. "made-up" uses pages and answers from this repository, so it
 * always gives the same result and can test what needs an account. "live"
 * visits Roblox itself, signed out, and shows when Roblox has changed.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'artifacts/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 2,
  reporter: [['list']],
  projects: [
    { name: 'made-up', testIgnore: 'live.spec.ts' },
    { name: 'live', testMatch: 'live.spec.ts', retries: 1 },
  ],
});
