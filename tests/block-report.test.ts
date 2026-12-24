/**
 * Block and Report: when they show, what the world is asked and what the player reads, against the
 * game's own world in this process. What the hub's part of a world answers is copied from there.
 * On the real SDK: block-report-sdk.test.ts.
 */
import { HubSdkError } from '@metaverse/hub-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BlockReport,
  REPORT_UNANSWERED,
  type BlockReportDeps,
  type Line,
  type Person,
  type Sent,
} from '../src/game/blockReport';
import { START_ZONE_ID } from '../src/config/balance';
import { sessionEndedText } from '../src/hub/account';
import {
  accountOf,
  HubSocial,
  refusalText,
  REPORT_REASONS,
  unanswered,
  type ReportReason,
} from '../src/hub/social';
import { ASK } from '../src/input/config';
import type { ChatOut, SocialIn } from '../src/net/protocol';
import { LoopbackTransport } from '../src/net/loopbackTransport';
import type { Listeners } from '../src/net/transport';
import { OnlineDriver } from '../src/game/onlineDriver';
import { content } from './helpers';

/** The SDK's `socialFromSdk`: missing, as in 0.16.1, unless a test puts one here. */
const social = vi.hoisted(() => ({ from: undefined as ((sdk: unknown) => unknown) | undefined }));
vi.mock('@metaverse/hub-sdk', async (original) => {
  const real = await original<typeof import('@metaverse/hub-sdk')>();
  return {
    ...real,
    SESSION_ENDED_TEXT: { saved: 'ENDED, SAVED', device: 'ENDED, ON THIS DEVICE' },
    get socialFromSdk() {
      return social.from;
    },
  };
});

const refusal = (code: string, details?: Record<string, unknown>) =>
  new HubSdkError(code, code, 400, undefined, undefined, undefined, details);

describe('the hub side', () => {
  type Status = 'none' | 'live' | 'ended';
  let status: Status;
  let features: string[];
  let changed: () => void;
  const client = {
    start: vi.fn(),
    stop: vi.fn(),
    report: vi.fn(async () => {}),
    friends: { block: vi.fn(async () => {}) },
  };

  const page = () => {
    const hub = new HubSocial({
      sessionState: () => ({ status }) as never,
      sdk: {
        supports: (feature: string) => features.includes(feature),
        onSessionState: (listener: () => void) => {
          changed = listener;
          return () => {};
        },
      } as never,
    });
    hub.follow();
    return hub;
  };
  const session = (next: Status) => {
    status = next;
    changed();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    status = 'none';
    features = ['friends.v1'];
    social.from = () => client;
  });
  afterEach(() => (social.from = undefined));

  it('starts the heartbeat with the session, once, and stops it when the session ends', () => {
    const hub = page();
    expect(hub.on).toBe(false);
    session('live');
    session('live'); // the time left was corrected
    expect(hub.on).toBe(true);
    expect(client.start).toHaveBeenCalledTimes(1);
    session('ended');
    session('none');
    expect(client.stop).toHaveBeenCalledTimes(1);
    session('live');
    expect(client.start).toHaveBeenCalledTimes(2);
  });

  it('stays on for the page after the session has ended, as the world goes by the hub too', () => {
    const hub = page();
    session('live');
    session('ended');
    expect(hub.on).toBe(true);
  });

  it.each([
    ['a hub without friends, or with the switch off', () => (features = ['identity.v1'])],
    ['an SDK without them (0.16.1)', () => (social.from = undefined)],
    ['a page without a session', () => (social.from = () => null)],
  ])('is off with %s', async (_name, prepare) => {
    prepare();
    const hub = page();
    session('live');
    expect(hub.on).toBe(false);
    expect(client.start).not.toHaveBeenCalled();
    await expect(hub.block('a')).rejects.toMatchObject({ code: 'unsupported' });
    await expect(
      hub.report({ userId: 'a', reason: 'spam', channelId: 'world:1' }),
    ).rejects.toMatchObject({ code: 'unsupported' });
  });

  it('finds the account behind an id of the world and of a private message', () => {
    expect(accountOf('p:0a-1b')).toBe('0a-1b');
    expect(accountOf('0a-1b')).toBe('0a-1b');
    for (const none of [undefined, null, 7, '', 'p:']) expect(accountOf(none)).toBeNull();
  });

  it('has the reasons of the hub', () => {
    expect(REPORT_REASONS.map(([reason]) => reason)).toEqual(
      'harassment hate sexual spam cheating name other'.split(' '),
    );
  });

  it('puts every refusal in plain words, never a code', () => {
    const now = 1_800_000_000_000;
    const at = (ms: number) => ({ retryAt: now + ms });
    // 0.16.1 has the same class, so the words of a wait can be tested on it.
    const said = (code: string, details?: Record<string, unknown>) =>
      refusalText(refusal(code, details), now);
    expect(said('rate_limited', at(20_000))).toBe('Not so fast. Try again in 20 seconds.');
    expect(said('rate_limited', at(30 * 60_000))).toBe('Not so fast. Try again in 30 minutes.');
    expect(said('rate_limited')).toBe('Not so fast. Try again in a moment.');
    expect(said('maintenance')).toBe('The hub is being updated. Try again soon.');
    expect(said('unsupported')).toBe('This is switched off right now.');
    expect(said('sign_in_required')).toBe('Create an account to do that.');
    expect(said('bad_target')).toBe('You cannot report this player.');
    expect(said('not_found')).toBe('That player is not there any more.');
    expect(said('blocks_full')).toBe(
      'Your block list is full. Unblock someone in the plaza first.',
    );
    for (const over of ['session_closed', 'no_session', 'unauthorized'])
      expect(said(over)).toBe(sessionEndedText('world'));
    for (const unknown of ['toString', 'bad_reason', 'whatever_else'])
      expect(said(unknown)).toBe('That did not work. Try again in a moment.');
  });

  it('knows when nobody can say whether the hub did it', () => {
    expect(unanswered(new TypeError('Failed to fetch'))).toBe(true);
    expect(unanswered(refusal('timeout'))).toBe(true);
    expect(unanswered(new HubSdkError('rpc_failed', '', 500))).toBe(true);
    expect(unanswered(new HubSdkError('odd', '', 502))).toBe(true);
    expect(unanswered(new HubSdkError('maintenance', '', 503))).toBe(false);
    expect(unanswered(refusal('rate_limited'))).toBe(false);
  });
});

/** Answers every question with yes, and keeps what was sent, said and opened. */
function setup(over: Partial<BlockReportDeps> = {}) {
  const sent: SocialIn[] = [];
  const said: string[] = [];
  const asked: string[] = [];
  const opened: {
    who: Person;
    line: Line | null;
    send: (r: ReportReason) => Promise<Sent>;
  }[] = [];
  const hub = { on: true, block: vi.fn(async () => {}), report: vi.fn(async () => {}) };
  const deps: BlockReportDeps = {
    social: hub,
    world: 3,
    selfId: () => 'p:me',
    send: (m) => sent.push(m),
    say: (text, kind) => said.push(kind === 'game' ? text : `! ${text}`),
    ask: (name, yes) => {
      asked.push(name);
      yes();
    },
    openReport: (who, line, send) => opened.push({ who, line, send }),
    ...over,
  };
  return { sent, said, asked, opened, hub, block: new BlockReport(deps) };
}
const BOB: Person = { userId: 'b0b', name: 'Bob' };
const CEM: Person = { userId: 'cem', name: 'Cem' };
const system = (text: string): ChatOut => ({ ch: 'system', text });
const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('which chat lines have Block and Report', () => {
  const publicLine: ChatOut = { ch: 'public', from: 'Bob', text: 'hi', id: 'p:b0b' };
  const privateLine = { ch: 'pm_in', from: 'Bob', text: 'psst', id: 'b0b' } as ChatOut;

  it("another player's public line, and a private one that names its account", () => {
    const t = setup();
    for (const line of [publicLine, privateLine]) {
      const rows = t.block.menuFor(line);
      expect(rows?.map((r) => [r.action, r.target])).toEqual([
        ['Block', 'Bob'],
        ['Report', 'Bob'],
      ]);
      rows![1].run!();
    }
    expect(t.opened.map(({ who, line }) => ({ who, line }))).toEqual([
      { who: BOB, line: { text: 'hi', private: false } },
      { who: BOB, line: { text: 'psst', private: true } },
    ]);
  });

  it('nothing else, and none at all without friends.v1', () => {
    const t = setup();
    const others: ChatOut[] = [
      { ...publicLine, id: 'p:me' }, // the player's own
      { ch: 'pm_in', from: 'Bob', text: 'psst' }, // a world that names no account
      { ch: 'pm_out', to: 'Bob', text: 'hey' },
      { ch: 'trade', from: 'Bob', text: 'Bob wishes to trade with you.' },
      system('Bob has logged in.'),
    ];
    for (const line of others) expect(t.block.menuFor(line)).toBeNull();
    t.hub.on = false;
    expect(t.block.on).toBe(false);
    expect(t.block.menuFor(publicLine)).toBeNull();
  });
});

describe('a block', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('asks once and sends the message of an ignore, only after a yes', () => {
    let yes = () => {};
    const t = setup({ ask: (_name, run) => (yes = run) });
    t.block.block(BOB);
    expect(t.sent).toEqual([]);
    yes();
    expect(t.sent).toEqual([{ op: 'addIgnore', name: 'Bob', id: 'p:b0b' }]);
  });

  it('says that it is done when the list has grown, and not before', async () => {
    const t = setup();
    t.block.listed(['Eve']);
    t.block.block(BOB);
    t.block.listed(['Eve']); // a friend came or went
    expect(t.said).toEqual([]);
    t.block.listed(['Eve', 'bob_1984']); // the list has usernames
    t.block.listed(['Eve', 'bob_1984', 'Cem']); // blocked in the plaza
    await flush();
    vi.advanceTimersByTime(ASK.answerMs * 2);
    expect(t.hub.block.mock.calls).toEqual([['b0b']]);
    expect(t.said).toEqual(['Bob is blocked in every game.']);
  });

  it('does not take the first list of the world for an answer', async () => {
    const t = setup();
    t.block.block(BOB);
    t.block.listed(['Eve', 'Cem']);
    await flush();
    expect(t.said).toEqual([]);
    t.block.listed(['Eve', 'Cem', 'Bob']);
    await flush();
    expect(t.said).toEqual(['Bob is blocked in every game.']);
  });

  it('does not say "in every game" when the switch went off and the world only ignores', async () => {
    const t = setup();
    t.block.listed([]);
    t.hub.block.mockRejectedValue(refusal('unsupported'));
    t.block.block(BOB);
    t.block.listed(['Bob']);
    await flush();
    expect(t.said).toEqual([
      '! You ignore Bob in this game. Bob may not be blocked in the others. This is switched off right now.',
    ]);
  });

  it.each([refusal('session_closed'), refusal('rate_limited'), new TypeError('no network')])(
    "keeps to the world's answer when the hub cannot add to it (%s)",
    async (err) => {
      const t = setup();
      t.block.listed([]);
      t.hub.block.mockRejectedValue(err);
      t.block.block(BOB);
      t.block.listed(['Bob']);
      await flush();
      expect(t.said).toEqual(['Bob is blocked.']);
    },
  );

  it.each([
    'Bob could not be blocked in the hub. They are ignored in this game only.',
    'Bob is now blocked in every game, and no longer your friend.',
  ])('leaves it to the world when it says more: %s', async (text) => {
    const t = setup();
    t.block.listed([]);
    t.block.block(BOB);
    t.block.block(CEM);
    expect(t.block.heard(system(text))).toBe(false); // so it is shown
    t.block.listed(['Bob']);
    await flush();
    expect(t.said).toEqual([]);
    // The list with Bob on it was not the answer for Cem.
    expect(t.sent).toHaveLength(2);
    t.block.listed(['Bob', 'Cem']);
    await flush();
    expect(t.said).toEqual(['Cem is blocked in every game.']);
    expect(t.hub.block.mock.calls).toEqual([['cem']]);
  });

  it.each([
    'Your ignore list is full.',
    "You're doing that too quickly.",
    "You can't add yourself.",
    'Unable to add Bob - unknown player.',
  ])("shows the world's own refusal, and that is the end of it: %s", (text) => {
    const t = setup();
    t.block.block(BOB);
    t.block.block(CEM);
    expect(t.block.heard(system(text))).toBe(false);
    expect(t.sent.map((m) => 'name' in m && m.name)).toEqual(['Bob', 'Cem']);
    vi.advanceTimersByTime(ASK.answerMs);
    expect(t.said).toEqual([
      '! The world did not answer, so Cem may not be blocked. Try again in a moment.',
    ]);
    expect(t.hub.block).not.toHaveBeenCalled();
  });

  it('asks the hub, by account, for somebody the world does not have', async () => {
    const t = setup();
    t.block.block(BOB);
    expect(t.block.heard(system('Unable to add Bob - they have left this world.'))).toBe(true);
    await flush();
    expect(t.hub.block).toHaveBeenCalledWith('b0b');
    expect(t.said).toEqual([
      'Bob is blocked in every game. It can take half a minute to count in this world.',
    ]);
  });

  it('asks the hub for somebody who is ignored already, maybe in this game alone', async () => {
    const t = setup();
    t.block.block(BOB);
    expect(t.block.heard(system('Bob is already on your list.'))).toBe(true);
    await flush();
    expect(t.said).toEqual(['Bob is blocked in every game.']);
  });

  it.each([
    [refusal('blocks_full'), 'Bob is not blocked. Your block list is full.'],
    [refusal('session_closed'), `Bob is not blocked. ${sessionEndedText('world')}`],
    [new TypeError('no network'), 'The hub did not answer, so Bob may not be blocked.'],
  ])('says so when the hub does not do it (%s)', async (err, words) => {
    const t = setup();
    t.hub.block.mockRejectedValue(err);
    t.block.block(BOB);
    t.block.heard(system('Unable to add Bob - they have left this world.'));
    await flush();
    expect(t.said).toHaveLength(1);
    expect(t.said[0].startsWith(`! ${words}`)).toBe(true);
  });

  it('never says less than is true of somebody who is ignored already', async () => {
    const t = setup();
    t.hub.block.mockRejectedValue(refusal('rate_limited'));
    t.block.block(BOB);
    t.block.heard(system('Bob is already on your list.'));
    await flush();
    expect(t.said).toEqual([
      '! You ignore Bob in this game. Bob may not be blocked in the others. Not so fast. Try again in a moment.',
    ]);
  });

  it('says that nobody answered when the world is silent, and takes the next one', () => {
    const t = setup();
    t.block.block(BOB);
    t.block.block(CEM);
    expect(t.sent).toHaveLength(1);
    vi.advanceTimersByTime(ASK.answerMs);
    expect(t.said).toEqual([
      '! The world did not answer, so Bob may not be blocked. Try again in a moment.',
    ]);
    expect(t.sent).toHaveLength(2);
  });

  it('does not take an answer that comes late for the one of the next', async () => {
    const t = setup();
    t.block.listed(['Eve']);
    t.block.block(BOB);
    t.block.block(CEM);
    vi.advanceTimersByTime(ASK.answerMs);
    t.block.listed(['Eve', 'bob_1984']);
    await flush();
    expect(t.said).toEqual([
      '! The world did not answer, so Bob may not be blocked. Try again in a moment.',
    ]);
    t.block.listed(['Eve', 'bob_1984', 'Cem']);
    await flush();
    expect(t.said.slice(1)).toEqual(['Cem is blocked in every game.']);
  });

  it('goes out again after a lost connection, once the world has sent its list', async () => {
    const t = setup();
    t.block.listed(['Eve']);
    t.block.block(BOB);
    t.block.rejoined();
    expect(t.sent).toHaveLength(1);
    t.block.listed(['Eve', 'Dan']); // Dan was blocked in the plaza meanwhile
    expect(t.sent.map((m) => 'name' in m && m.name)).toEqual(['Bob', 'Bob']);
    await flush();
    expect(t.said).toEqual([]);
    t.block.listed(['Eve', 'Dan', 'bob_1984']);
    await flush();
    expect(t.said).toEqual(['Bob is blocked in every game.']);
  });

  it('is not sent before the list when it was asked for right after a lost connection', () => {
    const t = setup();
    t.block.listed(['Eve']);
    t.block.rejoined();
    t.block.block(BOB);
    expect(t.sent).toEqual([]);
    t.block.listed(['Eve']);
    expect(t.sent).toHaveLength(1);
  });

  it('asks the hub, and sends nothing again, when the list after a lost connection has them', async () => {
    const t = setup();
    t.block.listed([]);
    t.hub.block.mockRejectedValue(refusal('session_closed'));
    t.block.block(BOB);
    t.block.rejoined();
    t.block.listed(['Bob']);
    await flush();
    expect(t.sent).toHaveLength(1);
    // They may have been on it before, in this game alone.
    expect(t.said).toEqual([
      `! You ignore Bob in this game. Bob may not be blocked in the others. ${sessionEndedText('world')}`,
    ]);
  });

  it('says that nobody answered when no list comes after a lost connection', () => {
    const t = setup();
    t.block.block(BOB);
    vi.advanceTimersByTime(ASK.answerMs - 1);
    t.block.rejoined();
    vi.advanceTimersByTime(ASK.answerMs - 1);
    expect(t.said).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(t.said).toEqual([
      '! The world did not answer, so Bob may not be blocked. Try again in a moment.',
    ]);
  });

  it('is over when the world is gone', () => {
    const t = setup();
    t.block.block(BOB);
    t.block.stop();
    vi.advanceTimersByTime(ASK.answerMs * 2);
    expect(t.said).toEqual([]);
  });

  it('leaves every other line of the world alone', async () => {
    const t = setup();
    expect(t.block.heard(system('Bob is already on your list.'))).toBe(false); // nobody was blocked
    t.block.block(BOB);
    expect(t.block.heard(system('Cem has logged in.'))).toBe(false);
    expect(t.block.heard({ ch: 'public', from: 'Bob', text: 'x', id: 'p:b0b' })).toBe(false);
    t.block.listed(['Bob']);
    await flush();
    expect(t.said).toEqual(['Bob is blocked in every game.']);
  });
});

describe("against the game's own world", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** `late`: the page still loads its models while the world sends the first messages. */
  async function world(late = false) {
    const transport = new LoopbackTransport({
      content: content(),
      bots: 3,
      chat: false,
      autoLoop: false,
    });
    // While the connection is gone, what either side sends is dropped.
    let up = true;
    const { messages, rejoins } = transport as unknown as {
      messages: Listeners<[number, string]>;
      rejoins: Listeners<[]>;
    };
    const [send, emit] = [transport.send.bind(transport), messages.emit.bind(messages)];
    transport.send = (op, body) => void (up && send(op, body));
    messages.emit = (op, text) => void (up && emit(op, text));

    const online = new OnlineDriver(content(), START_ZONE_ID, transport, () => 0);
    const t = setup({ send: (m) => online.sendSocial(m) });
    const shown: string[] = [];
    const listen = () => {
      online.chat.add((c) => {
        if (!t.block.heard(c) && c.ch === 'system') shown.push(c.text);
      });
      online.social.add((s) => t.block.listed(s.ignores));
      if (online.lists) t.block.listed(online.lists.ignores);
      transport.onRejoin(() => t.block.rejoined());
    };
    const loops = (n: number) => {
      for (let i = 0; i < n; i++) transport.pump();
    };
    if (!late) listen();
    await transport.join();
    loops(20);
    if (late) listen();
    return {
      ...t,
      online,
      shown,
      loops,
      cut: () => (up = false),
      back: () => {
        up = true;
        rejoins.emit();
      },
      ignored: () => transport.host.viewOf!('me')!.player.social.ignores.map((i) => i.id),
    };
  }
  const bot = (n: number): Person => ({ userId: `bot${n}`, name: `Bot ${n}` });

  it('says only of the right one that they are blocked when the connection is lost', async () => {
    const t = await world();
    t.block.block(bot(2));
    t.cut();
    t.loops(5); // the world has it, and its answer is lost
    expect(t.ignored()).toEqual(['bot2']);
    t.block.block(bot(3));
    vi.advanceTimersByTime(ASK.answerMs); // the one for Bot 3 is lost as well
    expect(t.said).toEqual([
      '! The world did not answer, so Bot 2 may not be blocked. Try again in a moment.',
    ]);
    t.back();
    t.loops(20);
    await flush();
    expect(t.ignored()).toEqual(['bot2', 'bot3']);
    expect(t.said.slice(1)).toEqual(['Bot 3 is blocked in every game.']);
    expect(t.hub.block.mock.calls).toEqual([['bot3']]);
    t.block.stop();
    t.online.dispose();
  });

  it('knows the list that came while the page was still loading', async () => {
    const t = await world(true);
    t.block.block({ userId: 'bot1', name: 'Bot' }); // a nameplate cut from a longer username
    t.loops(20);
    await flush();
    expect(t.ignored()).toEqual(['bot1']);
    vi.advanceTimersByTime(ASK.answerMs);
    expect(t.said).toEqual(['Bot is blocked in every game.']);
    t.block.stop();
    t.online.dispose();
  });

  it('knows its answers: added, already there, left', async () => {
    const t = await world();
    const { online, shown, loops } = t;
    t.block.block(bot(1));
    loops(20);
    await flush();
    expect(t.said).toEqual(['Bot 1 is blocked in every game.']);

    t.block.block(bot(1));
    loops(5);
    await flush();
    expect(t.hub.block).toHaveBeenCalledTimes(2);
    expect(t.hub.block).toHaveBeenLastCalledWith('bot1');

    t.block.block(BOB);
    loops(5);
    await flush();
    expect(t.hub.block).toHaveBeenLastCalledWith('b0b');
    expect(shown.filter((text) => /list|Unable/.test(text))).toEqual([]);
    t.block.stop();
    online.dispose();
  });
});

describe('a report', () => {
  const send = async (line: Line | null, prepare?: (t: ReturnType<typeof setup>) => void) => {
    const t = setup();
    prepare?.(t);
    t.block.report(BOB, line);
    const answer = await t.opened[0].send('hate');
    return { t, answer };
  };

  it('sends the account, the reason, the world and the one line as it was written', async () => {
    const { t, answer } = await send({ text: 'a bad word', private: true });
    expect(answer).toEqual({ ok: true });
    expect(t.hub.report.mock.calls).toEqual([
      [{ userId: 'b0b', reason: 'hate', channelId: 'world:3', text: 'a bad word' }],
    ]);
  });

  it('sends no text for a player without a line', async () => {
    const { t } = await send(null);
    expect(t.hub.report.mock.calls).toEqual([
      [{ userId: 'b0b', reason: 'hate', channelId: 'world:3' }],
    ]);
  });

  it('says why it was refused, and never that it was not sent when nobody knows', async () => {
    const refused = await send(null, (t) => t.hub.report.mockRejectedValue(refusal('bad_target')));
    expect(refused.answer).toEqual({
      ok: false,
      why: 'The report was not sent. You cannot report this player.',
    });
    const silent = await send(null, (t) => t.hub.report.mockRejectedValue(new TypeError('gone')));
    expect(silent.answer).toEqual({ ok: false, why: REPORT_UNANSWERED });
  });
});
