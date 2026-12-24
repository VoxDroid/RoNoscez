import { mkdir, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import v8 from '@vitest/coverage-v8';
import { type FunctionCoverage, type RegionResult, regionsOf } from './regions.ts';

interface Hooks {
  options: { reportsDirectory: string };
  /** Vitest calls this once per file, with the merged counts of all tests. */
  remapCoverage(url: string, offset: number, source: { code: string }, functions: FunctionCoverage[]): Promise<unknown>;
  generateReports(map: unknown, allTestsRun?: boolean): Promise<void>;
}

async function report(results: Map<string, RegionResult>, folder: string, strict: boolean): Promise<void> {
  const files = [...results].sort(([a], [b]) => a.localeCompare(b));
  const total = files.reduce((sum, [, result]) => sum + result.total, 0);
  const missed = files.reduce((sum, [, result]) => sum + result.missed.length, 0);
  await mkdir(folder, { recursive: true });
  await writeFile(`${folder}/regions.json`, JSON.stringify({ total, missed, files: Object.fromEntries(files) }, null, 2));

  for (const [file, result] of files) {
    for (const region of result.missed) console.log(`  not run: ${file} (built line ${region.line}): ${region.text}`);
  }
  const share = total === 0 ? 0 : ((total - missed) / total) * 100;
  console.log(`Regions      : ${missed === 0 ? share : Math.min(share, 99.99).toFixed(2)}% ( ${total - missed}/${total} )`);
  if (missed > 0 && strict) {
    console.error('ERROR: Coverage for regions does not meet the threshold (100%)');
    process.exitCode = 1;
  }
}

/** The usual V8 coverage of Vitest, with a fifth number: regions. */
async function getProvider() {
  const provider = await v8.getProvider();
  const hooks = provider as unknown as Hooks;
  const remap = hooks.remapCoverage.bind(provider);
  const reports = hooks.generateReports.bind(provider);
  const results = new Map<string, RegionResult>();

  hooks.remapCoverage = (url, offset, source, functions) => {
    if (functions.length > 0) {
      const file = relative(process.cwd(), fileURLToPath(url)).replaceAll('\\', '/');
      results.set(file, regionsOf(source.code, functions, offset));
    }
    return remap(url, offset, source, functions);
  };
  hooks.generateReports = async (map, allTestsRun) => {
    await reports(map, allTestsRun);
    await report(results, hooks.options.reportsDirectory, allTestsRun === true);
  };
  return provider;
}

export default { ...v8, getProvider };
