declare module 'node:fs' {
  export function readFileSync(path: string): Uint8Array;
  export function readdirSync(path: string): string[];
  export function statSync(path: string): {
    isDirectory(): boolean;
    isFile(): boolean;
    size: number;
  };
  export function existsSync(path: string): boolean;
  export function writeFileSync(path: string, data: string): void;
  export function mkdirSync(path: string): void;
  export function mkdtempSync(prefix: string): string;
  export function cpSync(from: string, to: string, options?: { recursive?: boolean }): void;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
}

declare module 'node:os' {
  export function tmpdir(): string;
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
}

declare module 'node:child_process' {
  export function spawnSync(
    command: string,
    args: readonly string[],
    options?: { encoding: 'utf8'; env?: Record<string, string | undefined> },
  ): { status: number | null; stdout: string; stderr: string; error?: Error };
}

declare module 'node:process' {
  export const env: Record<string, string | undefined>;
}

declare module 'node:crypto' {
  export interface Sha256 {
    update(data: Uint8Array | string): Sha256;
    digest(encoding: 'hex'): string;
  }
  export function createHash(algorithm: 'sha256'): Sha256;
}

declare module 'node:vm' {
  interface Context {
    readonly __context: unique symbol;
  }
  const vm: {
    createContext(sandbox: Record<string, unknown>): Context;
    runInContext(code: string, context: Context): unknown;
  };
  export default vm;
}
