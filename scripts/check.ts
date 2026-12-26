/** Type checking, a browser build, and every test file. Fails if any fail. Long simulations go side by side. Tests that play in real time, some of which measure smoothness, wait until those have finished. */
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = mkdtempSync(join(tmpdir(), 'grotworks-check-'));
const files = readdirSync('tests').filter((f) => f.endsWith('.test.ts')).map((f) => join('tests', f));
const live = files.filter((f) => /startServer|setTimeout/.test(readFileSync(f, 'utf8')));
const jobs: Record<string, string[]> = {
  types: ['node_modules/typescript/bin/tsc'],
  build: ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn', '--outDir', scratch, '--emptyOutDir'],
  tests: ['--test', '--test-timeout=40000', ...files.filter((f) => !live.includes(f))],
};

const run = (name: string, args: string[]) => new Promise<boolean>((resolve) => {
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
});
const results = await Promise.all(Object.entries(jobs).map(([name, args]) => run(name, args)));
results.push(await run('live tests', ['--test', '--test-timeout=40000', ...live]));
rmSync(scratch, { recursive: true, force: true });
process.exit(results.every(Boolean) ? 0 : 1);
