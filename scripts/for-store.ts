/**
 * Makes dist/store from dist/chrome, for the Chrome Web Store. The store puts
 * in the key itself, and may refuse a package that brings one.
 */
import { cp, readFile, rm, writeFile } from 'node:fs/promises';

const out = 'dist/store';
await rm(out, { recursive: true, force: true });
await cp('dist/chrome', out, { recursive: true });
const { key: _, ...manifest } = JSON.parse(await readFile(`${out}/manifest.json`, 'utf8')) as Record<string, unknown>;
await writeFile(`${out}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
