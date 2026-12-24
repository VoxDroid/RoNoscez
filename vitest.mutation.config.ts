import { mergeConfig } from 'vitest/config';
import base from './vitest.config.ts';

/** Mutation tests change the core and the API, so only their own tests have to run. */
const config = mergeConfig(base, {});
config.test = { ...config.test, include: ['tests/unit/{core,api}/*.test.ts'], coverage: { enabled: false } };
export default config;
