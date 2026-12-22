import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs build script without types
import { simHash } from '../scripts/simHash.mjs';

/** The hash decides who may join a world: it must move with the rules and not with the art. */
describe('sim version hash', () => {
  let root = '';
  const hash = () => simHash(root) as string;
  const edit = (file: string) => {
    const path = join(root, file);
    writeFileSync(path, `${new TextDecoder().decode(readFileSync(path))}\n`);
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'pb-hash-'));
    for (const dir of ['src/sim', 'src/server', 'src/config', 'src/data'])
      cpSync(dir, join(root, dir), { recursive: true });
    cpSync('src/net/protocol.ts', join(root, 'src/net/protocol.ts'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('ignores the asset manifest, which only the renderer reads (NET-2)', () => {
    const before = hash();
    edit('src/config/assets.manifest.json');
    expect(hash()).toBe(before);
  });

  it('still changes with the sim, the server, the protocol, the numbers and the content', () => {
    for (const file of [
      'src/sim/tick.ts',
      'src/server/host.ts',
      'src/net/protocol.ts',
      'src/config/balance.ts',
      'src/data/enemies.json',
    ]) {
      const before = hash();
      edit(file);
      expect(hash(), file).not.toBe(before);
    }
  });

  it('nothing the server bundle is built from imports the manifest', () => {
    for (const dir of ['src/sim', 'src/server', 'src/config'])
      for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts')))
        expect(new TextDecoder().decode(readFileSync(join(dir, f))), f).not.toMatch(
          /from '.*assets\.manifest\.json'/,
        );
  });
});
