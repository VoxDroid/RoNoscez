import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Half a second when nothing else runs, but a busy computer can need ten times as long.
    testTimeout: 20_000,
    environment: 'happy-dom',
    // Every file still gets a clean page, but not a new process: four times as fast.
    pool: 'vmThreads',
    environmentOptions: { happyDOM: { url: 'https://www.roblox.com/home', settings: { disableCSSFileLoading: true } } },
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/support/setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'custom',
      customProviderModule: './tests/coverage/provider.ts',
      include: ['src/**/*.ts', 'scripts/{manifest,messages}.ts', 'tests/coverage/regions.ts'],
      reporter: ['text-summary', 'html', 'json-summary', ['text', { skipFull: true }]],
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
