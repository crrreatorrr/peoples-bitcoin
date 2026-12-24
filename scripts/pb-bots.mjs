#!/usr/bin/env node
/**
 * Load test for online worlds against a running hub Nakama (not part of
 * npm test). Each bot is a guest: device auth, portal.enter for
 * peoples-bitcoin, ticket redeem, then it joins a world, walks and chats.
 * The world logs "[pb_world N] P players, loop avg X ms, worst Y ms" about
 * once a minute; watch the Nakama log while this runs.
 *
 *   NAKAMA_URL=http://127.0.0.1:7350 NAKAMA_SERVER_KEY=defaultkey \
 *     BOTS=100 SECONDS=120 WALK=0.3 node scripts/pb-bots.mjs
 *
 * Never run this against the live server: every bot is a guest account that stays in the database
 * for good. Only this computer (localhost, 127.0.0.0/8, [::1]) works without a question. For any
 * other address the script stops before the first request, unless TEST_SERVER=<host> repeats the
 * exact host in NAKAMA_URL (no https://, no port). Do that only for a temporary test server, with
 * its own database that you throw away afterwards (the rule is in botTarget.mjs).
 *
 * WORLD picks a world number (default 1). CHAT=0 keeps the bots silent (walk only). Node 22 (global fetch and WebSocket).
 *
 * The last line says how many bots got into the world, and why the others did not. The exit code is
 * 1 when any bot did not get in, was kicked or lost its connection.
 */
import { botTarget } from './botTarget.mjs';

const { base: BASE, refusal } = botTarget(
  process.env.NAKAMA_URL ?? 'http://127.0.0.1:7350',
  process.env.TEST_SERVER,
);
if (refusal) {
  console.error(`Stopped before the first request: ${refusal}`);
  process.exit(1);
}
const KEY = process.env.NAKAMA_SERVER_KEY ?? 'defaultkey';
const BOTS = Number(process.env.BOTS ?? 50);
const SECONDS = Number(process.env.SECONDS ?? 60);
const WALK = Number(process.env.WALK ?? 0.3);
const WORLD = Number(process.env.WORLD ?? 1);
const CHAT = process.env.CHAT !== '0';
const GAME = 'peoples-bitcoin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const basic = `Basic ${Buffer.from(`${KEY}:`).toString('base64')}`;

async function post(path, body, auth) {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'manual', // a redirect could lead to a server botTarget() never saw
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${path} ${r.status} ${text}`);
  return text ? JSON.parse(text) : {};
}

async function login() {
  const hub = await post(
    '/v2/account/authenticate/device?create=true',
    { id: crypto.randomUUID() },
    basic,
  );
  const opened = await post(
    '/v2/rpc/portal.enter?unwrap=true',
    { game: GAME, ranked: false },
    `Bearer ${hub.token}`,
  );
  if (!opened.ticket) throw new Error(`portal.enter: ${JSON.stringify(opened)}`);
  const game = await post(
    '/v2/account/authenticate/custom?create=false',
    { id: `t:${opened.ticket}`, vars: { game: GAME } },
    basic,
  );
  return game.token;
}

const send = (ws, matchId, op, body) =>
  ws.send(
    JSON.stringify({
      match_data_send: {
        match_id: matchId,
        op_code: String(op),
        data: Buffer.from(JSON.stringify(body)).toString('base64'),
      },
    }),
  );

const tokens = [];
for (let i = 0; i < BOTS; i++) tokens.push(await login());
const listed = await post('/v2/rpc/pb.worlds?unwrap=true', {}, `Bearer ${tokens[0]}`);
const world = listed.worlds.find((w) => w.world === WORLD) ?? listed.worlds[0];
console.log(`world ${world.world} (${world.matchId}), sim ${listed.sim}, ${BOTS} bots`);

let bytes = 0;
/** One per bot. It is in the world once its HELLO was answered with a first picture (op 102). */
const bots = [];
for (const token of tokens) {
  const ws = new WebSocket(
    `${BASE.replace(/^http/, 'ws')}/ws?lang=en&status=false&token=${encodeURIComponent(token)}`,
  );
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const bot = { ws, session: null, inWorld: false, refused: null, kicked: null };
  ws.onmessage = (e) => {
    bytes += String(e.data).length;
    const msg = JSON.parse(String(e.data));
    const data = msg.match_data;
    if (msg.cid === '1') {
      bot.session = msg.match?.self?.session_id ?? null;
      if (msg.error) bot.refused = msg.error.message || `error ${msg.error.code}`;
    } else if (data?.op_code === '102') bot.inWorld = true;
    else if (data?.op_code === '107')
      bot.kicked ??= JSON.parse(Buffer.from(data.data, 'base64').toString()).reason;
    // Thrown out without a KICK: the world failed on this bot, and only its leaving is told.
    else if (msg.match_presence_event?.leaves?.some((p) => p.session_id === bot.session))
      bot.kicked ??= 'no reason given';
  };
  ws.send(JSON.stringify({ cid: '1', match_join: { match_id: world.matchId } }));
  bots.push(bot);
}
await sleep(1000);
for (const { ws } of bots) send(ws, world.matchId, 1, { proto: 1, sim: listed.sim, client: 'bot' });
const start = Date.now();
let seq = 0;
while (Date.now() - start < SECONDS * 1000) {
  for (const { ws } of bots) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (Math.random() < WALK) {
      const walk = {
        type: 'walk',
        x: 12 + Math.floor(Math.random() * 30),
        y: 20 + Math.floor(Math.random() * 20),
      };
      send(ws, world.matchId, 2, { seq: ++seq, intents: [walk] });
    }
    if (CHAT && Math.random() < 0.01) send(ws, world.matchId, 3, { ch: 'quick', phrase: 'hi' });
  }
  await sleep(600);
}
const gotIn = bots.filter((bot) => bot.inWorld);
const refused = bots.filter((bot) => !bot.inWorld);
const kicked = gotIn.filter((bot) => bot.kicked);
const stayed = gotIn.filter((bot) => !bot.kicked);
const open = stayed.filter((bot) => bot.ws.readyState === WebSocket.OPEN).length;
const lost = stayed.length - open;
/** " (2 world_full, 1 no answer)", or nothing. */
const reasons = (list) => {
  const count = new Map();
  for (const bot of list) {
    const why = bot.refused ?? bot.kicked ?? 'no answer';
    count.set(why, (count.get(why) ?? 0) + 1);
  }
  return count.size > 0 ? ` (${[...count].map(([why, n]) => `${n} ${why}`).join(', ')})` : '';
};
const rate = bytes / Math.max(1, gotIn.length) / SECONDS / 1024;
console.log(
  `${gotIn.length}/${BOTS} got into world ${world.world}, ${refused.length} refused${reasons(refused)}, ` +
    `${kicked.length} kicked${reasons(kicked)}, ${lost} lost the connection, ${open} still connected, ` +
    `${rate.toFixed(1)} KB/s per client`,
);
for (const { ws } of bots) ws.close();
process.exit(open === BOTS ? 0 : 1);
