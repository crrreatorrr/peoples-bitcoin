/**
 * Picks how this page plays. With a hub session (or `?net=loopback` for
 * development) the player sees world select and may join a world; otherwise,
 * or on "Play offline", the game runs standalone as before. Joining plays `ui.confirm`; a
 * failed join `ui.error` (with world select's message).
 */
import { realtimeFromSdk } from '@metaverse/hub-sdk';
import { uiSound } from '../audio/uiSound';
import { AWAKENING, NET, START_ZONE_ID, TICK_MS } from '../config/balance';
import { HubAccount, sessionEndedText, sessionIsOver } from '../hub/account';
import type { HubBridge } from '../hub/bridge';
import type { PartyTrips } from '../hub/party';
import { HubTransport } from '../net/hubTransport';
import { SIM_VERSION } from '../net/simVersion';
import type { Transport } from '../net/transport';
import type { Content } from '../sim/content';
import type { StandardActions } from '../ui/menuOptions';
import { PartyWait } from '../ui/partyWait';
import { choiceFromUrl } from '../ui/testworld';
import { rememberWorld, WorldSelect, type WorldChoice } from '../ui/worldselect';
import { OnlineDriver } from './onlineDriver';
import { PartyArrival } from './partyArrival';

const HUB_INIT_TIMEOUT_MS = 8000;
const WELCOME_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 1500;
/** World select waits this long for the hub's word on a trip, and only where the hub has parties. */
const PARTY_WORD_MS = 1000;
/** Tries this quick are the usual handover; after them the player is told what it waits for. */
const QUIET_RETRIES = 3;
/** A fight keeps the character in the old world for the logout grace: outlast that, and its save. */
const ALREADY_ONLINE_RETRIES =
  QUIET_RETRIES + Math.ceil((NET.logoutGraceTicks * TICK_MS) / RETRY_DELAY_MS);

export interface OnlineSession {
  driver: OnlineDriver;
  world: number;
  /** The hub led the player here, with their party. A reload leads here again. */
  withParty?: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The hub account of the page at `href`, or null in the test world: that has no account. */
export function accountFor(bridge: HubBridge, href: string): HubAccount | null {
  return choiceFromUrl(href) === null ? new HubAccount(bridge) : null;
}

/** The transport for this page, or null when there is no way online. */
async function transportFor(
  content: Content,
  bridge: HubBridge,
  party?: PartyTrips,
): Promise<Transport | null> {
  const params = new URLSearchParams(window.location.search);
  if (params.get('net') === 'loopback') {
    // &awaken=1: bots play the awakening story (&pace=N speeds it up, &act=1..6 starts later).
    const awaken = params.get('awaken') === '1';
    const fallback = awaken ? AWAKENING.defaultBots : 3;
    const bots = Math.min(99, Math.max(0, Number(params.get('bots') ?? fallback) || 0));
    // &chat=0: bots only walk, so the chat stays empty (players only).
    const chat = params.get('chat') !== '0';
    const pace = Number(params.get('pace') ?? 1) || 1;
    const startAct = Number(params.get('act') ?? 1) || 1;
    // Dev only: the in-page server is its own chunk, so normal play never downloads it.
    const { LoopbackTransport } = await import('../net/loopbackTransport');
    return new LoopbackTransport({
      content,
      bots,
      chat,
      awaken: awaken ? { pace, startAct, seed: Date.now() % 100000 } : false,
    });
  }
  const ready = bridge.init();
  const outcome = await Promise.race([
    ready.then(() => 'ok' as const),
    sleep(HUB_INIT_TIMEOUT_MS).then(() => 'timeout' as const),
  ]);
  // A slow hub still learns that the player is here.
  if (outcome === 'timeout') void ready.then(() => party?.begin(null));
  if (outcome === 'timeout' || bridge.mode !== 'hub') return null;
  const rt = realtimeFromSdk(bridge.sdk);
  party?.begin(rt);
  return rt ? new HubTransport(rt, bridge.sdk) : null;
}

function joinMessage(err: unknown, ended = sessionEndedText('menu')): string {
  const code = err instanceof Error ? err.message : String(err);
  if (code.includes('world_full')) return 'That world is full. Pick another.';
  if (code.includes('already_online'))
    return 'You are still logged in on another world. Try again in a moment.';
  if (sessionIsOver(err)) return ended;
  return `Could not join (${code}).`;
}

/**
 * Joins and waits for WELCOME, retrying while the old world logs us out. After `signal` it gives
 * up, and has left the world when it rejects.
 */
export async function join(
  content: Content,
  transport: Transport,
  matchId: string,
  clock: () => number,
  onWait?: () => void,
  signal?: AbortSignal,
): Promise<OnlineDriver> {
  const stopped = new Promise<never>((_, reject) => {
    signal?.addEventListener('abort', () => reject(new Error('stopped')), { once: true });
  });
  stopped.catch(() => undefined);
  for (let attempt = 0; ; attempt++) {
    const driver = new OnlineDriver(content, START_ZONE_ID, transport, clock);
    let clearWelcome = () => {};
    let entered: Promise<void> | null = null;
    try {
      const welcomed = new Promise<void>((resolve, reject) => {
        const done = () => {
          clearTimeout(timer);
          stopKick();
          stopWelcome();
        };
        clearWelcome = done;
        const timer = setTimeout(() => {
          done();
          reject(new Error('timeout'));
        }, WELCOME_TIMEOUT_MS);
        const stopKick = driver.kicked.add((reason) => {
          done();
          reject(new Error(`match_rejected:${reason}`));
        });
        const stopWelcome = driver.welcomed.add(() => {
          done();
          resolve();
        });
        if (driver.welcome) {
          done();
          resolve();
        }
      });
      entered = transport.join(matchId);
      await Promise.race([Promise.all([entered, welcomed]), stopped]);
      return driver;
    } catch (err) {
      clearWelcome();
      // The world can only be left once the join has been answered.
      if (signal?.aborted) await entered?.catch(() => undefined);
      driver.dispose();
      const code = err instanceof Error ? err.message : String(err);
      if (code.includes('already_online') && attempt < ALREADY_ONLINE_RETRIES) {
        if (attempt === QUIET_RETRIES) onWait?.();
        await Promise.race([sleep(RETRY_DELAY_MS), stopped]);
        continue;
      }
      throw new Error(code, { cause: err });
    }
  }
}

/** What the main menu (world select) offers besides worlds, and whether to stop there. */
export interface MainMenuOptions extends StandardActions {
  /** The player chose "Main menu": show it even offline or in the test world. */
  show: boolean;
  settings(): void;
  /** What to say first, asked once the hub has answered (src/hub/account.ts). */
  greeting?(): string | undefined;
  /** Tells the main menu when the hub session ends while it is open. */
  onEnded?(say: (text: string) => void): void;
  /** Hears why a join or the list of worlds failed. */
  refused?(err: unknown): void;
  /** What to say when the hub session is over: the SDK may know that the progress is kept. */
  endedText?(): string;
  /** Opens the Hub items window. */
  hubItems?(): void;
  /** The player's party. None in the test world. */
  party?: PartyTrips;
  /** World select has come up, or come back. */
  opened?(): void;
}

const OLD_WORLD_WAIT = 'Waiting for your last world to let you go. A fight takes about 10 s...';

/**
 * World select until the player joins a world (or picks offline: null). Who came with their party
 * goes straight into its world.
 */
export async function chooseOnline(
  content: Content,
  bridge: HubBridge,
  clock: () => number,
  menu?: MainMenuOptions,
): Promise<OnlineSession | null> {
  // Who asks for the main menu wants the worlds, also after a reload.
  if (menu?.show) menu.party?.goOwnWay();
  const transport = await transportFor(content, bridge, menu?.party);
  if (!transport) {
    // Standalone visitors enter the floor through the offline practice office.
    if (menu) {
      const select = new WorldSelect(null, SIM_VERSION, menu);
      menu.onEnded?.((text) => select.setStatus(text));
      const chosen = select.choose(menu.greeting?.());
      menu.opened?.();
      await chosen;
      select.close();
    }
    return null;
  }
  // The test world (loopback) has one world: go straight in (Settings → Test world to leave),
  // unless the player asked for the main menu.
  if (transport.kind === 'loopback' && !menu?.show) {
    const [only] = await transport.listWorlds();
    try {
      const driver = await join(content, transport, only.matchId, clock);
      uiSound('ui.confirm');
      return { driver, world: only.world };
    } catch {
      // Fall back to world select, which shows the error.
    }
  }
  const party = transport.kind === 'hub' ? menu?.party : undefined;
  const wait = new PartyWait();
  let arrival =
    party?.social && !party.ownWay
      ? new PartyArrival(party.social, (matchId, signal) =>
          join(content, transport, matchId, clock, () => wait.say(OLD_WORLD_WAIT), signal),
        )
      : null;
  let left: Promise<void> | null = null;
  /** The player plays without the party: nothing that still comes from the trip counts. */
  const goOwnWay = () => {
    party?.goOwnWay();
    left ??= arrival?.leave() ?? null;
    arrival = null;
  };
  // Where the hub has parties, its first word decides which screen comes. The worlds are asked for
  // meanwhile, so world select has them as early as ever.
  let ahead: ReturnType<Transport['listWorlds']> | null = null;
  if (arrival && bridge.sdk.supports?.('party.v1')) {
    ahead = transport.listWorlds();
    ahead.catch(() => undefined);
    await Promise.race([arrival.answered, sleep(PARTY_WORD_MS)]);
  }
  const listWorlds = () => {
    const first = ahead;
    ahead = null;
    return first ?? transport.listWorlds();
  };
  const select = new WorldSelect(listWorlds, SIM_VERSION, menu);
  menu?.onEnded?.((text) => select.setStatus(text));
  let message: string | undefined;
  /** What world select says first, once, however often the arrival takes its place. */
  let greeting: string | undefined;
  let greeted = false;
  const say = (text?: string) => [text, greeting].filter(Boolean).join(' ') || undefined;
  for (;;) {
    let choice: WorldChoice | null = null;
    if (!arrival?.hasNews) {
      if (!greeted) {
        greeted = true;
        greeting = menu?.greeting?.();
        message = say(message);
      }
      const chosen = select.choose(message);
      menu?.opened?.();
      choice = await (arrival ? Promise.race([chosen, arrival.news.then(() => null)]) : chosen);
    }
    if (arrival && !choice) {
      select.close();
      const end = await Promise.race([arrival.end, wait.open(goOwnWay)]);
      wait.close();
      arrival = null;
      ahead = null; // the worlds may have changed meanwhile
      message = say(end && 'refusal' in end ? end.refusal : undefined);
      if (end && 'driver' in end) {
        const world = end.driver.welcome!.world;
        rememberWorld(world);
        party!.arrived();
        uiSound('ui.confirm');
        return { driver: end.driver, world, withParty: true };
      }
      if (end) {
        uiSound('ui.error');
        menu?.refused?.(new Error(end.code));
      }
    }
    if (!choice) continue;
    goOwnWay();
    if (choice.kind === 'offline') {
      select.close();
      if (transport.kind === 'loopback') await transport.leave();
      return null;
    }
    select.setStatus(`Joining world ${choice.world.world}...`);
    try {
      await left;
      const driver = await join(content, transport, choice.world.matchId, clock, () =>
        select.setStatus(OLD_WORLD_WAIT),
      );
      select.close();
      uiSound('ui.confirm');
      return { driver, world: choice.world.world };
    } catch (err) {
      uiSound('ui.error');
      message = joinMessage(err, menu?.endedText?.());
      menu?.refused?.(err);
    }
  }
}
