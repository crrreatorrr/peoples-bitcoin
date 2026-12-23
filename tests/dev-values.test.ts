import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs build script without types
import { devValuesIn } from '../scripts/devValues.mjs';

/** A keyed build with one of these values is refused by the hub's publish script. */
describe('development values in a build', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pb-dist-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<p>password</p>');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('passes a build without one', () => {
    writeFileSync(join(dir, 'assets/index.js'), 'const key = "made-up-key";');
    expect(devValuesIn(dir)).toEqual([]);
  });

  it('names the file and the value, and nothing else from the file', () => {
    const file = join(dir, 'assets/index.js');
    writeFileSync(file, 'const key = "made-up-key", old = "defaultkey", db = "localdb";');
    expect(devValuesIn(dir)).toEqual([`${file}: defaultkey, localdb`]);
  });
});
