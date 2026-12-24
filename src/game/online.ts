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
import { HubTransport } from '../net/hubTransport';
import { SIM_VERSION } from '../net/simVersion';
import type { Transport } from '../net/transport';
import type { Content } from '../sim/content';
import type { StandardActions } from '../ui/menuOptions';
import { choiceFromUrl } from '../ui/testworld';
import { WorldSelect } from '../ui/worldselect';
import { OnlineDriver } from './onlineDriver';

const HUB_INIT_TIMEOUT_MS = 8000;
const WELCOME_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 1500;
/** Tries this quick are the usual handover; after them the player is told what it waits for. */
const QUIET_RETRIES = 3;
/** A fight keeps the character in the old world for the logout grace: outlast that, and its save. */
const ALREADY_ONLINE_RETRIES =
  QUIET_RETRIES + Math.ceil((NET.logoutGraceTicks * TICK_MS) / RETRY_DELAY_MS);

export interface OnlineSession {
  driver: OnlineDriver;
  world: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The hub account of the page at `href`, or null in the test world: that has no account. */
export function accountFor(bridge: HubBridge, href: string): HubAccount | null {
  return choiceFromUrl(href) === null ? new HubAccount(bridge) : null;
}

/** The transport for this page, or null when there is no way online. */
async function transportFor(content: Content, bridge: HubBridge): Promise<Transport | null> {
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
  const outcome = await Promise.race([
    bridge.init().then(() => 'ok' as const),
    sleep(HUB_INIT_TIMEOUT_MS).then(() => 'timeout' as const),
  ]);
  if (outcome === 'timeout' || bridge.mode !== 'hub') return null;
  const rt = realtimeFromSdk(bridge.sdk);
  return rt ? new HubTransport(rt) : null;
}

function joinMessage(err: unknown): string {
  const code = err instanceof Error ? err.message : String(err);
  if (code.includes('world_full')) return 'That world is full. Pick another.';
  if (code.includes('already_online'))
    return 'You are still logged in on another world. Try again in a moment.';
  if (sessionIsOver(err)) return sessionEndedText('world');
  return `Could not join (${code}).`;
}

/** Joins and waits for WELCOME, retrying while the old world logs us out. */
export async function join(
  content: Content,
  transport: Transport,
  matchId: string,
  clock: () => number,
  onWait?: () => void,
): Promise<OnlineDriver> {
  for (let attempt = 0; ; attempt++) {
    const driver = new OnlineDriver(content, START_ZONE_ID, transport, clock);
    let clearWelcome = () => {};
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
      await Promise.all([transport.join(matchId), welcomed]);
      return driver;
    } catch (err) {
      clearWelcome();
      driver.dispose();
      const code = err instanceof Error ? err.message : String(err);
      if (code.includes('already_online') && attempt < ALREADY_ONLINE_RETRIES) {
        if (attempt === QUIET_RETRIES) onWait?.();
        await sleep(RETRY_DELAY_MS);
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
  /** The Hub items window, where the SDK has shared items. */
  hubItems?(): void;
}

/** World select until the player joins a world (or picks offline: null). */
export async function chooseOnline(
  content: Content,
  bridge: HubBridge,
  clock: () => number,
  menu?: MainMenuOptions,
): Promise<OnlineSession | null> {
  const transport = await transportFor(content, bridge);
  if (!transport) {
    // Standalone visitors enter the floor through the offline practice office.
    if (menu) {
      const select = new WorldSelect(null, SIM_VERSION, menu);
      menu.onEnded?.((text) => select.setStatus(text));
      await select.choose(menu.greeting?.());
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
  const select = new WorldSelect(() => transport.listWorlds(), SIM_VERSION, menu);
  menu?.onEnded?.((text) => select.setStatus(text));
  let message = menu?.greeting?.();
  for (;;) {
    const choice = await select.choose(message);
    if (choice.kind === 'offline') {
      select.close();
      if (transport.kind === 'loopback') await transport.leave();
      return null;
    }
    select.setStatus(`Joining world ${choice.world.world}...`);
    try {
      const driver = await join(content, transport, choice.world.matchId, clock, () =>
        select.setStatus('Waiting for your last world to let you go. A fight takes about 10 s...'),
      );
      select.close();
      uiSound('ui.confirm');
      return { driver, world: choice.world.world };
    } catch (err) {
      uiSound('ui.error');
      message = joinMessage(err);
      menu?.refused?.(err);
    }
  }
}
