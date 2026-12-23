/** Type checking, a browser build, and every test file, all at once. Fails if any fail. */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = mkdtempSync(join(tmpdir(), 'grotworks-check-'));
const jobs: Record<string, string[]> = {
  types: ['node_modules/typescript/bin/tsc'],
  build: ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn', '--outDir', scratch, '--emptyOutDir'],
  tests: ['--test', '--test-timeout=40000', 'tests/*.test.ts'],
};

const results = await Promise.all(Object.entries(jobs).map(([name, args]) => new Promise<boolean>((resolve) => {
  const started = performance.now();
  let output = '';
  const child = spawn(process.execPath, args);
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  child.on('close', (code) => {
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(`${code === 0 ? 'pass' : 'FAIL'}  ${name} (${seconds}s)`);
    if (code !== 0) console.log(output);
    resolve(code === 0);
  });
})));
rmSync(scratch, { recursive: true, force: true });
process.exit(results.every(Boolean) ? 0 : 1);
