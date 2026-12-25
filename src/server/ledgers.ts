/** Crews' brass and fittings, one small file each, named by the crew's code. A crew that has never earned anything has none. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isCode } from '../net/protocol.ts';
import { cleanLedger, type Ledger } from '../sim/yard.ts';

export class Ledgers {
  private readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
    mkdirSync(folder, { recursive: true });
  }

  /** Codes come from strangers, and name files. */
  private file(code: string): string {
    if (!isCode(code)) throw new Error('Not a crew code');
    return join(this.folder, `${code}.json`);
  }

  has(code: string): boolean {
    return isCode(code) && existsSync(this.file(code));
  }

  load(code: string): Ledger | undefined {
    if (!this.has(code)) return undefined;
    const file = this.file(code);
    try {
      const ledger = cleanLedger(JSON.parse(readFileSync(file, 'utf8')));
      if (ledger) return ledger;
    } catch { /* As good as nonsense. */ }
    // Kept for somebody to look at, since the crew is about to write over it.
    try {
      renameSync(file, `${file}.bad`);
    } catch { /* Then it is lost. */ }
    console.error(`The ledger of crew ${code} could not be read, and has been put aside`);
    return undefined;
  }

  /** Written beside the old one and then swapped for it, so that a crash leaves one or the other whole. */
  save(code: string, { bank, trips, owned }: Ledger): void {
    const file = this.file(code);
    try {
      writeFileSync(`${file}.new`, JSON.stringify({ bank, trips, owned }));
      renameSync(`${file}.new`, file);
    } catch (e) {
      // A full disk must not end anyone's dive.
      console.error(`Crew ${code} could not be saved: ${(e as Error).message}`);
    }
  }
}
