/**
 * The development credentials metaverse-hub's deploy/scripts/check-dist-secrets.sh refuses in a
 * published build (its DEV_VALUES; keep the two lists the same). vite.config.ts fails a build that
 * was given a server key and still holds one, so it shows here instead of at the deploy.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEV_VALUES = [
  'defaultkey',
  'localdb',
  'localhttpkey',
  'defaulthttpkey',
  'defaultencryptionkey',
  'defaultrefreshencryptionkey',
  'dev-ticket-hmac-key',
  'dev-recovery-pepper',
  'dev-audit-key',
];

/** One `file: value, value` line for each file under `dir` that holds a development value. */
export function devValuesIn(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .flatMap((entry) => {
      const file = join(entry.parentPath, entry.name);
      const data = readFileSync(file);
      const found = DEV_VALUES.filter((value) => data.includes(value));
      return found.length ? [`${file}: ${found.join(', ')}`] : [];
    });
}
