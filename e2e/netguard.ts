import type { BrowserContext } from 'playwright/test';

/**
 * Loopback only: the smoke test runs offline, with no hub and no Nakama. Any request to
 * another host, to the dev stack's ports (Nakama 7349-7351, Postgres 5432, the plaza 5173)
 * or to a Nakama path (/v2, /ws, which Vite would proxy) is aborted and recorded.
 */
const FORBIDDEN_PORTS = new Set(['7349', '7350', '7351', '5432', '5173']);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function allowed(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'about:')
    return true;
  if (!LOOPBACK.has(url.hostname) || FORBIDDEN_PORTS.has(url.port)) return false;
  return !/^\/(v2|ws)(\/|$)/.test(url.pathname);
}

/** Installs the guard on a context; returns the list of blocked URLs (filled as it runs). */
export async function guard(context: BrowserContext): Promise<string[]> {
  const blocked: string[] = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (allowed(url)) return route.continue();
    blocked.push(url);
    return route.abort('blockedbyclient');
  });
  await context.routeWebSocket(
    () => true,
    (ws) => {
      if (allowed(ws.url().replace(/^ws/, 'http'))) {
        ws.connectToServer();
        return;
      }
      blocked.push(ws.url());
      void ws.close();
    },
  );
  return blocked;
}
