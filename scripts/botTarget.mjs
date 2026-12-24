/**
 * Where the load bots (pb-bots.mjs) may go. Every bot is a guest account that stays in the server's
 * database for good, so the live server must never see one. This computer (localhost, 127.0.0.0/8,
 * [::1]) needs no question; any other host must be repeated exactly in TEST_SERVER.
 *
 * Returns { base }, the address to send the bots to, or { refusal }, the reason to stop. `base` is
 * rebuilt from the address that was checked, so the requests can't go to another host than the check.
 */
const THIS_COMPUTER = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

export function botTarget(nakamaUrl, testServer) {
  const url = URL.canParse(nakamaUrl) ? new URL(nakamaUrl) : null;
  if (!url || !/^https?:$/.test(url.protocol)) {
    return {
      refusal:
        'NAKAMA_URL is not an http:// or https:// address. ' +
        'For this computer use http://127.0.0.1:7350, or leave it out.',
    };
  }
  const host = url.hostname;
  if (THIS_COMPUTER.test(host) || testServer === host) {
    return { base: url.origin + url.pathname.replace(/\/+$/, '') };
  }
  return {
    refusal: `NAKAMA_URL points at ${host}, which is not this computer${
      testServer ? ', and TEST_SERVER does not repeat that host exactly' : ''
    }.
Every bot is a guest account that stays in the server's database for good.
Only if ${host} is a temporary test server, with its own database that you throw away
afterwards, repeat its host to go ahead: TEST_SERVER=${host}
Never the live server, not even for a short run.`,
  };
}
