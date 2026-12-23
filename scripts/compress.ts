/** Leaves a Brotli and a gzip copy beside every built file worth squeezing, for the server to send instead. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const dist = resolve(import.meta.dirname, '../dist');
const WORTH_IT = new Set(['.html', '.js', '.css', '.glb']);
const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).map((f) => join(dist, f)).filter((f) => WORTH_IT.has(extname(f)));
const [brotli, zip] = [promisify(brotliCompress), promisify(gzip)];

const sizes = await Promise.all(files.map(async (file) => {
  const body = readFileSync(file);
  const [br, gz] = await Promise.all([
    brotli(body, { params: {
      [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
    } }),
    zip(body, { level: 9 }),
  ]);
  writeFileSync(`${file}.br`, br);
  writeFileSync(`${file}.gz`, gz);
  return [body.length, br.length] as const;
}));
// Only now is the build whole. `npm run playtest` looks for this.
writeFileSync(join(dist, '.built'), '');
const total = (i: 0 | 1) => (sizes.reduce((sum, s) => sum + s[i], 0) / 1e6).toFixed(1);
console.log(`Compressed ${files.length} files from ${total(0)} MB to ${total(1)} MB`);
