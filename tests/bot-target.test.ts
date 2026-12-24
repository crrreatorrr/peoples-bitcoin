import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { env } from 'node:process';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs script without types
import { botTarget } from '../scripts/botTarget.mjs';

interface Target {
  base?: string;
  refusal?: string;
}
const target = (url: string, testServer?: string) => botTarget(url, testServer) as Target;

/** Bots are guest accounts that stay in the database for good: the live server must never see one. */
describe('where the load bots may go', () => {
  it.each([
    ['http://127.0.0.1:7350', 'http://127.0.0.1:7350'],
    ['http://127.8.9.10:7350', 'http://127.8.9.10:7350'],
    ['http://localhost:7350/', 'http://localhost:7350'],
    ['HTTP://LocalHost:7350', 'http://localhost:7350'],
    ['https://[::1]:7350', 'https://[::1]:7350'],
    ['http://127.0.0.1:8080/hub/?x=1', 'http://127.0.0.1:8080/hub'],
  ])('lets %s through without a question', (url, base) => {
    expect(target(url)).toEqual({ base });
  });

  it.each([
    ['a public name', 'https://game.example', 'game.example'],
    ['a private network', 'http://192.168.1.20:7350', '192.168.1.20'],
    ['every interface', 'http://0.0.0.0:7350', '0.0.0.0'],
    ['a name that starts like loopback', 'http://127.0.0.1.game.example', '127.0.0.1.game.example'],
    [
      'a name that starts with localhost',
      'http://localhost.game.example',
      'localhost.game.example',
    ],
    ['a name under localhost', 'http://game.localhost', 'game.localhost'],
    ['loopback as a user name', 'http://127.0.0.1:7350@game.example', 'game.example'],
    ['another IPv6 address', 'http://[2001:db8::1]:7350', '[2001:db8::1]'],
  ])('stops at %s until TEST_SERVER repeats the host', (_what, url, host) => {
    for (const wrong of [undefined, '', '1', 'yes', 'localhost', `${host}.`, ` ${host}`, url]) {
      const { base, refusal } = target(url, wrong);
      expect(base).toBeUndefined();
      expect(refusal).toContain(`TEST_SERVER=${host}`);
    }
    expect(target(url, host).base).toMatch(/^https?:\/\//);
    expect(target(url, host).refusal).toBeUndefined();
  });

  it('sends the bots to the host it checked, never to a user name or a query', () => {
    expect(target('http://127.0.0.1@game.example:81/a/?b#c', 'game.example')).toEqual({
      base: 'http://game.example:81/a',
    });
  });

  it('says why, and that only a temporary test server will do', () => {
    const { refusal } = target('https://game.example');
    expect(refusal).toMatch(/not this computer/);
    expect(refusal).toMatch(/guest account that stays in the server's database for good/);
    expect(refusal).toMatch(/temporary test server/);
    expect(refusal).toMatch(/never the live server/i);
  });

  it.each([
    '',
    'localhost:7350',
    '127.0.0.1:7350',
    'ws://127.0.0.1:7350',
    'file:///tmp',
    'http://',
  ])('stops at %j, which is no web address, whatever TEST_SERVER says', (url) => {
    for (const testServer of [undefined, url, 'localhost', '127.0.0.1']) {
      expect(target(url, testServer).base).toBeUndefined();
      expect(target(url, testServer).refusal).toMatch(/NAKAMA_URL/);
    }
  });

  it('repeats no password or wrong value', () => {
    const { refusal } = target('https://me:hunter2@game.example', 'pasted-secret');
    expect(refusal).not.toMatch(/hunter2|pasted-secret/);
  });
});

describe('scripts/pb-bots.mjs', () => {
  /** Stands in for the network: the first request is printed and ends the script. */
  const noNetwork = `data:text/javascript,${encodeURIComponent(`
    const stop = (url, init) => {
      console.log('REQUEST', String(url), init?.redirect);
      process.exit(7);
    };
    globalThis.fetch = stop;
    globalThis.WebSocket = class { constructor(url) { stop(url); } };
  `)}`;
  const run = (vars: Record<string, string>, network = noNetwork) => {
    const clean = { ...env };
    delete clean.NAKAMA_URL;
    delete clean.TEST_SERVER;
    return spawnSync('node', ['--import', network, 'scripts/pb-bots.mjs'], {
      encoding: 'utf8',
      env: { ...clean, NAKAMA_SERVER_KEY: 'made-up-key', BOTS: '1', SECONDS: '1', ...vars },
    });
  };

  it.each([
    ['no TEST_SERVER', { NAKAMA_URL: 'https://game.example' }],
    ['another TEST_SERVER', { NAKAMA_URL: 'https://game.example', TEST_SERVER: 'test.example' }],
    ['an empty NAKAMA_URL', { NAKAMA_URL: '' }],
  ])('stops before the first request with %s', (_what, vars) => {
    const { status, stdout, stderr } = run(vars);
    expect(stdout).toBe('');
    expect(stderr).toMatch(/^Stopped before the first request: /);
    expect(stderr).not.toContain('made-up-key');
    expect(status).toBe(1);
  });

  it.each([
    ['this computer by default', {}, 'http://127.0.0.1:7350'],
    ['this computer', { NAKAMA_URL: 'http://localhost:7999/' }, 'http://localhost:7999'],
    [
      'a repeated test server',
      { NAKAMA_URL: 'https://test.example', TEST_SERVER: 'test.example' },
      'https://test.example',
    ],
  ])('goes ahead with %s, and follows no redirect elsewhere', (_what, vars, base) => {
    const { status, stdout } = run(vars);
    expect(stdout.trim()).toBe(`REQUEST ${base}/v2/account/authenticate/device?create=true manual`);
    expect(status).toBe(7);
  });

  /** What the server sends one bot, as Nakama words it: after its join, and after its HELLO. */
  interface Answers {
    join?: object[];
    hello?: object[];
    /** The connection is gone after that, without a word. */
    drop?: boolean;
  }
  const data = (op: number, body: object) => ({
    match_data: { match_id: 'm1', op_code: String(op), data: btoa(JSON.stringify(body)) },
  });
  const left = { match_presence_event: { match_id: 'm1', leaves: [{ session_id: 'mine' }] } };
  const someoneLeft = { match_presence_event: { match_id: 'm1', leaves: [{ session_id: 'x' }] } };
  const joined = { cid: '1', match: { match_id: 'm1', self: { session_id: 'mine' } } };
  const welcome = data(101, { tick: 1 });
  const picture = data(102, { tick: 2 });
  const kick = (reason: string) => data(107, { reason });
  const plays: Answers = { join: [joined, welcome], hello: [picture, someoneLeft] };
  const refused = (code: number, message?: string): Answers => ({
    join: [{ cid: '1', error: { code, message } }],
  });

  /** Runs the script against a pretend server, fifty times faster than the clock. */
  const load = (bots: Answers[]) => {
    const server = `data:text/javascript,${encodeURIComponent(`
      const bots = ${JSON.stringify(bots)};
      const wait = setTimeout;
      globalThis.setTimeout = (run, ms) => wait(run, ms / 50);
      const replies = {
        '/v2/account/authenticate/device': { token: 'hub' },
        '/v2/rpc/portal.enter': { ticket: 'ticket' },
        '/v2/account/authenticate/custom': { token: 'game' },
        '/v2/rpc/pb.worlds': { sim: 'abc', worlds: [{ world: 1, matchId: 'm1' }] },
      };
      globalThis.fetch = async (url) => Response.json(replies[new URL(url).pathname]);
      globalThis.WebSocket = class {
        static OPEN = 1;
        readyState = 1;
        bot = bots.shift();
        constructor() { queueMicrotask(() => this.onopen()); }
        send(text) {
          const { match_join, match_data_send } = JSON.parse(text);
          const step = match_join ? 'join' : match_data_send.op_code === '1' ? 'hello' : '';
          for (const answer of this.bot[step] ?? []) this.onmessage({ data: JSON.stringify(answer) });
          if (step === 'hello' && this.bot.drop) this.readyState = 3;
        }
        close() {}
      };
    `)}`;
    const vars = { BOTS: String(bots.length), SECONDS: '0.05' };
    const { status, stdout, stderr } = run(vars, server);
    expect(stderr).toBe('');
    return { status, last: stdout.trim().split('\n').at(-1) };
  };

  it('ends well when every bot got into the world and stayed', () => {
    const { status, last } = load([plays, plays]);
    expect(last).toMatch(
      /^2\/2 got into world 1, 0 refused, 0 kicked, 0 lost the connection, 2 still connected, [\d.]+ KB\/s per client$/,
    );
    expect(status).toBe(0);
  });

  it('does not count refused bots as connected, and says why each was refused', () => {
    const { status, last } = load([
      refused(5, 'world_full'),
      plays,
      refused(5, 'world_full'),
      refused(4, 'Match not found'),
      refused(3),
      // The join was accepted, but the world never made it a player.
      { join: [joined, kick('load_failed'), left] },
      { join: [joined, welcome], hello: [kick('sim_mismatch'), left] },
      { join: [joined, welcome] },
      {},
    ]);
    expect(last).toContain(
      '1/9 got into world 1, 8 refused (2 world_full, 1 Match not found, 1 error 3, ' +
        '1 load_failed, 1 sim_mismatch, 2 no answer), 0 kicked, 0 lost the connection, 1 still connected, ',
    );
    expect(status).toBe(1);
  });

  it('ends with an error when a bot was kicked, with or without a word from the world', () => {
    const { status, last } = load([
      plays,
      { join: [joined, welcome], hello: [picture, kick('flood'), left] },
      { join: [joined, welcome], hello: [picture, left] },
    ]);
    expect(last).toContain(
      '3/3 got into world 1, 0 refused, 2 kicked (1 flood, 1 no reason given), ' +
        '0 lost the connection, 1 still connected, ',
    );
    expect(status).toBe(1);
  });

  it('ends with an error when a bot in the world lost its connection', () => {
    const { status, last } = load([
      plays,
      { ...plays, drop: true },
      // Kicked first: counted once.
      { join: [joined, welcome], hello: [picture, kick('flood')], drop: true },
    ]);
    expect(last).toContain(
      '3/3 got into world 1, 0 refused, 1 kicked (1 flood), 1 lost the connection, ' +
        '1 still connected, ',
    );
    expect(status).toBe(1);

    const gone = load([{ ...plays, drop: true }]);
    expect(gone.last).toContain('0 kicked, 1 lost the connection, 0 still connected, ');
    expect(gone.status).toBe(1);
  });
});

describe('the load test command in handoff.md', () => {
  const handoff = new TextDecoder().decode(readFileSync('handoff.md'));
  const command = handoff.match(/```bash\n([^`]*pb-bots\.mjs[^`]*)```/)?.[1] ?? '';

  it('names the test server twice and leaves no quote open when pasted', () => {
    expect(command).toContain('NAKAMA_URL=https://<test host> TEST_SERVER=<test host>');
    // -n only reads the command and runs nothing.
    const { status, stderr } = spawnSync('bash', ['-n', '-c', command], { encoding: 'utf8' });
    expect(stderr).toBe('');
    expect(status).toBe(0);
  });
});
