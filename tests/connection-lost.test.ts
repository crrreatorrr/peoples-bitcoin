/**
 * The way to the world breaks and comes back: what the player reads, and what becomes of what they do
 * meanwhile. The hub SDK's own client runs here over a socket that can be cut or fall silent, with a
 * real world at the other end.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRealtime } from '@metaverse/hub-sdk/realtime';
import { START_ZONE_ID } from '../src/config/balance';
import { AddFriend } from '../src/game/friends';
import { OnlineDriver } from '../src/game/onlineDriver';
import { askWorld, LINE_UNSURE } from '../src/game/unsent';
import { CONNECTION } from '../src/input/config';
import { HubTransport } from '../src/net/hubTransport';
import { LoopbackTransport } from '../src/net/loopbackTransport';
import type { ChatOut, SocialOut, TradeIn, TradeOut } from '../src/net/protocol';
import { Chat } from '../src/ui/chat';
import { ConnectionLine } from '../src/ui/connectionLine';
import { TradeWindow } from '../src/ui/trade';
import { el, fake, fakeDom } from './domFakes';
import { content } from './helpers';

const FRAME = 50;
const MATCH = 'm1';
const KEPT = 'No connection to the world. Your line was not sent and is still in the box.';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  fakeDom();
  Object.assign(document, { documentElement: el('html') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The page in a world, wired as in main.ts, one frame every 50 ms. */
async function inWorld() {
  const server = new LoopbackTransport({
    content: content(),
    bots: 1,
    chat: false,
    autoLoop: false,
  });
  /** `cut`: the socket closes, and no new one opens. `silent`: it stays open, nothing gets through. */
  let network: 'up' | 'cut' | 'silent' = 'up';
  /** What a silent socket was given: it arrives when the network is back. */
  const stuck: (() => void)[] = [];
  let live: Socket | null = null;

  class Socket {
    readyState = 0;
    onopen?: () => void;
    onerror?: () => void;
    onclose?: (e: { code: number; reason: string }) => void;
    onmessage?: (e: { data: string }) => void;
    constructor() {
      setTimeout(() => (network === 'up' ? opened(this) : this.onerror?.()), 20);
    }
    send(text: string): void {
      const arrive = () => this.arrive(JSON.parse(text) as Record<string, never>);
      if (network === 'silent') stuck.push(arrive);
      else arrive();
    }
    answer(envelope: object): void {
      if (network === 'up' && live === this) this.onmessage?.({ data: JSON.stringify(envelope) });
    }
    close(): void {
      this.readyState = 3;
      if (live !== this) return;
      live = null;
      void server.leave();
    }
    private arrive(env: {
      cid?: string;
      match_join?: object;
      match_data_send?: { op_code: string; data: string };
    }): void {
      if (live !== this) return;
      if (env.match_join) {
        void server.join();
        const self = { user_id: 'me', session_id: 's', username: 'You' };
        this.answer({ cid: env.cid, match: { match_id: MATCH, self, presences: [] } });
      } else if (env.match_data_send) {
        const { op_code, data } = env.match_data_send;
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        server.send(Number(op_code), new TextDecoder().decode(bytes));
      }
    }
  }
  const opened = (socket: Socket) => {
    socket.readyState = 1;
    live = socket;
    socket.onopen?.();
  };
  server.onMessage((op, text) => {
    const data = btoa(String.fromCharCode(...new TextEncoder().encode(text)));
    live?.answer({ match_data: { match_id: MATCH, op_code: String(op), data } });
  });

  const rt = createRealtime({
    serverUrl: 'http://hub.test',
    getToken: () => 'a.e30.b',
    WebSocketImpl: Socket as unknown as new (url: string) => WebSocket,
  });
  const transport = new HubTransport(rt);
  const driver = new OnlineDriver(content(), START_ZONE_ID, transport, () => Date.now());
  const line = new ConnectionLine();
  const root = el();
  const chat = new Chat(root, 'Me', (text) => driver.queue({ type: 'chat', text }));
  const ask = askWorld(driver, (text) => chat.add(text, 'warning'));
  const trade = new TradeWindow(el(), content(), ask.trade, () => []);
  const heard: string[] = [];
  let lists: SocialOut | null = null;
  driver.chat.add((c: ChatOut) => void (c.ch === 'public' && heard.push(c.text)));
  driver.social.add((s) => (lists = s));
  driver.trade.add((t: TradeOut) => trade.update(t));
  driver.unsure.add(() => chat.add(LINE_UNSURE, 'warning'));
  transport.onRejoin(() => void trade.rejoined());
  const kicked: string[] = [];
  driver.kicked.add((reason) => kicked.push(reason));
  chat.goOnline(
    {
      pm: (to, text) => driver.say({ ch: 'pm', to, text }),
      reply: (text) => driver.say({ ch: 'reply', text }),
      filters: (f) => ask.social({ op: 'filters', ...f }),
      quickChat: () => undefined,
      knownNames: () => [],
    },
    'Me',
  );

  let loops = 0;
  /** Whether the line was seen at any time. */
  const pass = async (ms: number) => {
    let seen = false;
    for (let t = 0; t < ms; t += FRAME) {
      await vi.advanceTimersByTimeAsync(FRAME);
      if (++loops % 4 === 0) server.pump();
      driver.advance(Date.now());
      line.update(driver.away);
      seen ||= !line.el.hidden;
    }
    return seen;
  };
  const joining = transport.join(MATCH);
  await vi.advanceTimersByTimeAsync(100);
  await joining;
  await pass(3_000);
  heard.length = 0;
  return {
    server,
    driver,
    transport,
    ask,
    trade,
    heard,
    kicked,
    pass,
    lists: () => lists,
    shown: () => (line.el.hidden ? null : line.el.textContent),
    cut: () => {
      network = 'cut';
      const socket = live;
      socket?.close();
      socket?.onclose?.({ code: 1006, reason: '' });
    },
    silence: () => void (network = 'silent'),
    back: () => {
      network = 'up';
      for (const arrive of stuck.splice(0)) arrive();
    },
    type: (text: string) => {
      chat.input.value = text;
      fake(chat.input).fire('keydown', { key: 'Enter' });
      return chat.input.value;
    },
    tab: (id: string) =>
      fake(root)
        .querySelectorAll('.chat-tab')
        .find((e) => e.dataset.tab === id)!,
    chatLines: () =>
      fake(root)
        .querySelectorAll('.chat-line')
        .map((e) => e.textContent),
  };
}

describe('the line about the connection', () => {
  for (const how of ['cut', 'silence'] as const)
    it(`comes when the network goes for 20 s (${how}), and goes when the world speaks again`, async () => {
      const w = await inWorld();
      expect(w.shown()).toBeNull();
      w[how]();
      await w.pass(CONNECTION.silentMs + 100);
      expect(w.shown()).toBe('Connection lost. Reconnecting…');
      expect(fake(document.documentElement).classList.contains('world-away')).toBe(true);
      await w.pass(17_000);
      expect(w.shown()).toBe('Connection lost. Reconnecting…');
      w.back();
      await w.pass(16_000); // the SDK's longest pause between two tries
      expect(w.shown()).toBeNull();
      expect(fake(document.documentElement).classList.contains('world-away')).toBe(false);
      expect(w.kicked).toEqual([]);
      expect(w.type('hello again')).toBe('');
      await w.pass(1_000);
      expect(w.heard).toEqual(['hello again']);
    });

  it('is brought up to date with every frame of the game', () => {
    const main = new TextDecoder().decode(readFileSync('src/main.ts'));
    const frame = main.slice(main.indexOf('const frame = createFrameLoop('));
    expect(frame.slice(0, frame.indexOf('return step('))).toContain(
      'if (online && !worldGone.isOpen) connection.update(online.away);',
    );
  });

  it('says nothing about a blip, and what the player did in it goes out after it', async () => {
    const w = await inWorld();
    const from = { ...w.driver.state.player.pos };
    w.cut();
    w.driver.queue({ type: 'walk', x: from.x, y: from.y + 3 });
    let seen = await w.pass(150);
    w.back();
    seen = (await w.pass(5_000)) || seen;
    expect(seen).toBe(false);
    expect(w.driver.state.player.pos).not.toEqual(from);
    expect(w.driver.settled()).toBe(true);
  });

  it('does not take a page that stood still for a silent world', async () => {
    const w = await inWorld();
    await vi.advanceTimersByTimeAsync(60_000); // a hidden tab draws no frames
    expect(await w.pass(1_000)).toBe(false);
  });
});

describe('what the player does while the connection is away', () => {
  it('keeps a chat line that could not be sent in the box, and sends it on the next Enter', async () => {
    const w = await inWorld();
    w.cut();
    // At once, also before the line about the connection is up.
    expect(w.type('are you there')).toBe('are you there');
    expect(w.chatLines().at(-1)).toBe(KEPT);
    await w.pass(5_000);
    expect(w.type('/m Bob hello')).toBe('/m Bob hello');
    expect(w.type('/r hello')).toBe('/r hello');
    w.back();
    await w.pass(16_000);
    expect(w.heard).toEqual([]);
    expect(w.type('are you there')).toBe('');
    await w.pass(1_000);
    expect(w.heard).toEqual(['are you there']);
  });

  it('gives a silent socket nothing that the player was told is not sent', async () => {
    const w = await inWorld();
    w.silence();
    await w.pass(CONNECTION.silentMs + 100);
    expect(w.type('are you there')).toBe('are you there');
    w.back(); // the same socket goes on
    await w.pass(2_000);
    expect(w.shown()).toBeNull();
    expect(w.heard).toEqual([]);
  });

  it('says so when a line went out just before the break, and only then', async () => {
    const w = await inWorld();
    expect(w.type('long ago')).toBe('');
    await w.pass(3_000);
    w.silence();
    await w.pass(5_000);
    expect(w.chatLines()).not.toContain(LINE_UNSURE);
    w.back();
    await w.pass(2_000);
    w.silence();
    expect(w.type('gone?')).toBe('');
    await w.pass(5_000);
    expect(w.chatLines().filter((t) => t === LINE_UNSURE)).toHaveLength(1);
  });

  it('walks nowhere later on a press from the break', async () => {
    const w = await inWorld();
    w.cut();
    await w.pass(3_000);
    const from = { ...w.driver.state.player.pos };
    w.driver.queue({ type: 'walk', x: from.x, y: from.y + 3 });
    await w.pass(1_000);
    expect(w.driver.settled()).toBe(true); // a dialogue takes the next press again
    w.back();
    await w.pass(16_000);
    expect(w.driver.state.player.pos).toEqual(from);
  });

  it('forgets a press that the break swallowed, so a dialogue takes the next one', async () => {
    const w = await inWorld();
    w.silence();
    w.driver.queue({ type: 'toggleRun' });
    await w.pass(100);
    expect(w.driver.settled()).toBe(false);
    w.cut();
    w.back();
    await w.pass(4_000);
    expect(w.driver.settled()).toBe(true);
  });

  it('answers what is asked of the lists, and leaves the chat filter as it is', async () => {
    const w = await inWorld();
    w.cut();
    expect(w.ask.social({ op: 'addFriend', name: 'Bot 1' })).toBe(false);
    expect(w.chatLines().at(-1)).toBe(
      'No connection to the world. Bot 1 was not added to your friends.',
    );
    w.ask.social({ op: 'delIgnore', name: 'Bob' });
    expect(w.chatLines().at(-1)).toBe(
      'No connection to the world. Bob was not removed from your ignore list.',
    );
    w.ask.quickChat('hi');
    expect(w.chatLines().at(-1)).toBe('No connection to the world. Your quick chat was not sent.');
    w.tab('public').fire('click');
    w.tab('public').fire('click');
    expect(w.tab('public').textContent).toContain('On');
    expect(w.chatLines().at(-1)).toBe(
      'No connection to the world. Your chat filter was not changed.',
    );
    w.back();
    await w.pass(16_000);
    const said = w.chatLines().length;
    expect(w.ask.social({ op: 'addFriend', name: 'Bot 1' })).toBe(true);
    await w.pass(1_000);
    expect(w.lists()?.friends.map((f) => f.name)).toEqual(['Bot 1']);
    expect(w.chatLines()).toHaveLength(said);
  });

  it('adds nothing to a refusal about somebody without a hub account', async () => {
    const said: string[] = [];
    const add = new AddFriend({
      friends: {
        on: true,
        guest: false,
        add: () => Promise.reject(Object.assign(new Error('x'), { code: 'not_found' })),
      },
      send: () => false,
      say: (text) => said.push(text),
    });
    await add.add({ userId: 'u', name: 'Bob' });
    expect(said).toEqual([]);
  });
});

describe('a trade when the connection breaks', () => {
  const offer: TradeOut = {
    stage: 'offer',
    with: 'Bob',
    mine: [],
    theirs: [],
    accepted: { me: false, them: false },
    theirFree: 20,
  };

  it('can be closed at once, and a press in it is answered', async () => {
    const w = await inWorld();
    w.trade.update(offer);
    w.cut();
    expect(w.ask.trade({ op: 'accept' })).toBe(false);
    expect(w.chatLines().at(-1)).toBe('No connection to the world. The trade was not changed.');
    const said = w.chatLines().length;
    w.trade.close();
    expect(w.trade.isOpen).toBe(false);
    expect(w.chatLines()).toHaveLength(said);
  });

  it('is over once the connection is back: the world has ended it and told nobody here', async () => {
    const w = await inWorld();
    w.trade.update(offer);
    w.cut();
    await w.pass(3_000);
    expect(w.trade.isOpen).toBe(true);
    w.back();
    await w.pass(16_000);
    expect(w.trade.isOpen).toBe(false);
  });

  it('tells the world too, which may still hold it after a short break', () => {
    const sent: TradeIn[] = [];
    let up = true;
    const trade = new TradeWindow(
      el(),
      content(),
      (msg) => {
        sent.push(msg);
        return up;
      },
      () => [],
    );
    expect(trade.rejoined()).toBe(false);
    expect(sent).toEqual([]);
    trade.update(offer);
    expect(trade.rejoined()).toBe(true);
    expect(sent).toEqual([{ op: 'decline' }]);
    trade.update(offer);
    up = false;
    trade.close();
    up = true;
    expect(trade.rejoined()).toBe(false); // closed by the player already: no news
    expect(sent).toHaveLength(3);
  });
});
