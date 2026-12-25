/** Words over other players' heads: only when their public line came too (src/ui/heardSpeech.ts). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHAT, CHAT_NET, NET, START_ZONE_ID } from '../../src/config/balance';
import { OnlineDriver } from '../../src/game/onlineDriver';
import { OP } from '../../src/net/protocol';
import { Listeners, type Transport } from '../../src/net/transport';
import { HeardSpeech } from '../../src/ui/heardSpeech';
import { content } from '../helpers';
import { testWorld } from './helpers';

/** The words hang in this many pictures (the server clears them in the sim tick after). */
const AIR = CHAT.overheadTicks - 1;

/** Ann, Bob and me in a real world; my side is the page's own driver, wired as in main.ts. */
function world(join = true) {
  const w = testWorld();
  w.join('ann', 'Ann');
  w.join('bob', 'Bob');
  const messages = new Listeners<[number, string]>();
  const rejoins = new Listeners<[]>();
  /** What my slow connection has not brought to the world yet; null: it brings all at once. */
  let late: [number, unknown][] | null = null;
  const transport: Transport = {
    kind: 'loopback',
    listWorlds: () => Promise.resolve([]),
    join: () => Promise.resolve(),
    send: (op, body) => {
      if (late) late.push([op, body]);
      else w.send('me', op, body);
      return true;
    },
    onMessage: (cb) => messages.add(cb),
    onClose: () => () => undefined,
    onRejoin: (cb) => rejoins.add(cb),
    leave: () => Promise.resolve(),
  };
  let now = 0;
  const driver = new OnlineDriver(content(), START_ZONE_ID, transport, () => now);
  const heard = new HeardSpeech();
  driver.chat.add((c) => heard.hear(c));
  driver.pictured.add((tick) => heard.picture(tick));

  /** One entry per picture drawn: what the world put over a head, and what the page shows. */
  const run = (ticks: number, draw = true) => {
    const seen = { ann: [] as (string | null)[], bob: [] as (string | null)[] };
    const shown = { ann: [] as (string | null)[], bob: [] as (string | null)[] };
    for (let i = 0; i < ticks * NET.loopsPerTick; i++) {
      w.flush();
      for (const m of w.take('me')) messages.emit(m.op, JSON.stringify(m.body));
      // Drawn too early for a picture that just came, so the next chat line overtakes it.
      now += NET.interpDelayMs / 2;
      const pictures = draw ? driver.advance(now).length : 0;
      now += 1000 / NET.loopHz - NET.interpDelayMs / 2;
      if (pictures === 0) continue;
      for (const uid of ['ann', 'bob'] as const) {
        const words = driver.replica.others.get(`p:${uid}`)?.overhead ?? null;
        seen[uid].push(words);
        shown[uid].push(heard.above(`p:${uid}`, words, driver.replica.tick));
      }
    }
    return { seen, shown };
  };
  const api = {
    w,
    heard,
    driver,
    run,
    /** What was said, and for how many pictures: ['hi', 4] or [] for silence. */
    count: (list: (string | null)[]) => {
      const out: [string, number][] = [];
      let last: string | null = null;
      for (const words of list) {
        if (words !== null && words === last) out[out.length - 1][1]++;
        else if (words !== null) out.push([words, 1]);
        last = words;
      }
      return out;
    },
    say: (uid: string, text: string) => w.send(uid, OP.CHAT, { ch: 'public', text }),
    quick: (uid: string) => w.send(uid, OP.CHAT, { ch: 'quick', phrase: 'hi' }),
    ignore: (name: string) => w.send('me', OP.SOCIAL, { op: 'addIgnore', name }),
    filter: (value: string) =>
      w.send('me', OP.SOCIAL, { op: 'filters', public: value, private: 'on', trade: 'on' }),
    enter: () => {
      w.join('me', 'Mia', false);
      run(2);
    },
    comeBack: () => {
      w.join('me', 'Mia', false);
      rejoins.emit();
    },
    /** My HELLO takes this many ticks to arrive, and `meanwhile` happens one tick before it does. */
    slowly: (ticks: number, connect: () => void, meanwhile: () => void) => {
      late = [];
      connect();
      run(ticks - 1);
      meanwhile();
      run(1);
      const sent = late;
      late = null;
      for (const [op, body] of sent) w.send('me', op, body);
    },
  };
  if (join) api.enter();
  return api;
}

describe("words over other players' heads", () => {
  it('show in every picture that has them when the line came', () => {
    const p = world();
    p.say('ann', 'hello there');
    const { seen, shown } = p.run(AIR + 3);
    expect(p.count(shown.ann)).toEqual([['hello there', AIR]]);
    expect(shown).toEqual(seen);
    // Right after a full snapshot too.
    p.run(NET.keyframeEveryTicks - p.driver.replica.tick);
    p.say('ann', 'still here');
    expect(p.count(p.run(AIR + 3).shown.ann)).toEqual([['still here', AIR]]);
  });

  it('do not show for a player I ignore', () => {
    const p = world();
    p.ignore('Ann');
    p.say('ann', 'spam');
    p.quick('ann');
    const { seen, shown } = p.run(AIR + 3);
    expect(p.count(seen.ann)).toEqual([['Hello!', AIR]]);
    expect(p.count(shown.ann)).toEqual([]);
  });

  it('do not show with the Public filter Off, typed or quick-chat', () => {
    const p = world();
    p.filter('off');
    p.say('ann', 'anyone?');
    p.quick('bob');
    const { seen, shown } = p.run(AIR + 3);
    expect(p.count(seen.ann)).toEqual([['anyone?', AIR]]);
    expect(p.count(seen.bob)).toEqual([['Hello!', AIR]]);
    expect(p.count([...shown.ann, ...shown.bob])).toEqual([]);
  });

  it('with the filter on Friends show for friends only', () => {
    const p = world();
    p.w.send('me', OP.SOCIAL, { op: 'addFriend', name: 'Bob' });
    p.filter('friends');
    p.say('ann', 'hi');
    p.say('bob', 'hi');
    const { seen, shown } = p.run(AIR + 3);
    expect(p.count(seen.ann)).toEqual([['hi', AIR]]);
    expect(p.count(shown.ann)).toEqual([]);
    expect(p.count(shown.bob)).toEqual([['hi', AIR]]);
  });

  it('belong to their speaker when two talk at once', () => {
    const p = world();
    p.say('ann', 'buy');
    p.say('bob', 'sell');
    const both = p.run(AIR + 3);
    expect(p.count(both.shown.ann)).toEqual([['buy', AIR]]);
    expect(p.count(both.shown.bob)).toEqual([['sell', AIR]]);
    // The same words from an ignored player beside one who is heard.
    p.ignore('Bob');
    p.say('ann', 'gm');
    p.say('bob', 'gm');
    const one = p.run(AIR + 3);
    expect(p.count(one.seen.bob)).toEqual([['gm', AIR]]);
    expect(p.count(one.shown.bob)).toEqual([]);
    expect(p.count(one.shown.ann)).toEqual([['gm', AIR]]);
  });

  it('follow a speaker who says one thing after another', () => {
    const p = world();
    p.say('ann', 'one');
    const first = p.run(2);
    p.say('ann', 'two');
    const second = p.run(AIR + 3);
    expect(p.count([...first.shown.ann, ...second.shown.ann])).toEqual([
      ['one', 2],
      ['two', AIR],
    ]);
  });

  it('stop at the next thing said by somebody I ignored a moment ago', () => {
    const p = world();
    p.say('ann', 'one');
    const first = p.run(2);
    p.ignore('Ann');
    p.say('ann', 'two');
    const second = p.run(AIR + 3);
    expect(p.count(second.seen.ann).at(-1)).toEqual(['two', AIR]);
    expect(p.count([...first.shown.ann, ...second.shown.ann])).toEqual([['one', 2]]);
  });
});

describe('the same words twice', () => {
  it('show both times when both lines came, as fast as the world lets them be repeated', () => {
    const p = world();
    p.say('ann', 'gm');
    const first = p.run(CHAT_NET.repeatBlockTicks);
    p.say('ann', 'gm');
    const second = p.run(AIR + 3);
    expect(p.count([...first.shown.ann, ...second.shown.ann])).toEqual([
      ['gm', AIR],
      ['gm', AIR],
    ]);
  });

  it('need a line of their own: heard once, then ignored', () => {
    const p = world();
    p.say('ann', 'gm');
    const first = p.run(CHAT_NET.repeatBlockTicks);
    p.ignore('Ann');
    p.say('ann', 'gm');
    const second = p.run(AIR + 3);
    expect(p.count([...first.seen.ann, ...second.seen.ann])).toEqual([
      ['gm', AIR],
      ['gm', AIR],
    ]);
    expect(p.count([...first.shown.ann, ...second.shown.ann])).toEqual([['gm', AIR]]);
  });

  it('quick-chat repeated before the first is gone stays only as long as its own lines', () => {
    const p = world();
    p.quick('ann');
    const first = p.run(2);
    p.quick('ann');
    const second = p.run(AIR + 3);
    expect(p.count([...first.shown.ann, ...second.shown.ann])).toEqual([['Hello!', AIR + 2]]);

    p.quick('ann');
    const third = p.run(2);
    p.ignore('Ann');
    p.quick('ann');
    const fourth = p.run(AIR + 3);
    expect(p.count([...third.seen.ann, ...fourth.seen.ann])).toEqual([['Hello!', AIR + 2]]);
    expect(p.count([...third.shown.ann, ...fourth.shown.ann])).toEqual([['Hello!', AIR]]);
  });

  it('a line counts from its own picture on, not for the same words before it', () => {
    const p = world();
    p.ignore('Ann');
    p.quick('ann');
    const first = p.run(2);
    p.w.send('me', OP.SOCIAL, { op: 'delIgnore', name: 'Ann' });
    p.quick('ann');
    const second = p.run(AIR + 3);
    expect(p.count([...first.seen.ann, ...second.seen.ann])).toEqual([['Hello!', AIR + 2]]);
    expect(p.count([...first.shown.ann, ...second.shown.ann])).toEqual([['Hello!', AIR]]);
  });
});

describe('words already in the air', () => {
  it('do not show when I join: their line went out before', () => {
    const p = world(false);
    p.say('ann', 'who is new here?');
    p.enter();
    const { seen, shown } = p.run(AIR + 3);
    expect(p.count(seen.ann)[0][0]).toBe('who is new here?');
    expect(p.count(shown.ann)).toEqual([]);
    p.say('ann', 'welcome');
    expect(p.count(p.run(AIR + 3).shown.ann)).toEqual([['welcome', AIR]]);
  });

  it('after a lost connection show only if their line came before it', () => {
    const p = world();
    p.say('ann', 'brb');
    p.run(1);
    p.w.leave('me');
    p.say('bob', 'you there?');
    p.w.ticks(1);
    p.w.take('me');
    p.comeBack();
    const { seen, shown } = p.run(AIR + 3);
    expect(p.count(seen.ann)[0][0]).toBe('brb');
    expect(shown.ann).toEqual(seen.ann);
    expect(p.count(seen.bob)[0][0]).toBe('you there?');
    expect(p.count(shown.bob)).toEqual([]);
    // A line that comes after WELCOME and before the first picture counts from there.
    p.w.leave('me');
    p.w.ticks(CHAT_NET.windowTicks);
    p.comeBack();
    p.say('ann', 'wb');
    expect(p.count(p.run(AIR + 3).shown.ann)).toEqual([['wb', AIR]]);
  });

  it('show to the end when the line came long after WELCOME, before the first picture', () => {
    const p = world(false);
    const hi = () => p.say('ann', 'hi, new one');
    p.slowly(3, () => p.w.join('me', 'Mia', false), hi);
    const joined = p.run(AIR + 3);
    expect(p.count(joined.seen.ann)).toEqual([['hi, new one', AIR - 1]]);
    expect(joined.shown.ann).toEqual(joined.seen.ann);
    // And after a lost connection.
    p.w.leave('me');
    p.w.ticks(2);
    p.slowly(3, p.comeBack, () => p.say('bob', 'there you are'));
    const back = p.run(AIR + 3);
    expect(p.count(back.seen.bob)).toEqual([['there you are', AIR - 1]]);
    expect(back.shown.bob).toEqual(back.seen.bob);
  });

  it('show when I look at a hidden tab again, and nothing piles up meanwhile', () => {
    const p = world();
    for (let i = 0; i < 40; i++) {
      p.say('ann', `line ${i}`);
      p.say('bob', `line ${i}`);
      p.run(3, false);
      expect(p.heard.size).toBeLessThanOrEqual(2 * 3);
    }
    p.say('ann', 'look up');
    p.run(1, false);
    const { seen, shown } = p.run(AIR + 3);
    expect(p.count(seen.ann)[0][0]).toBe('look up');
    expect(shown.ann).toEqual(seen.ann);
  });

  it('stay while the picture on screen is behind the newest one', () => {
    const heard = new HeardSpeech();
    heard.hear({ ch: 'public', from: 'Ann', id: 'p:ann', text: 'gm' });
    const newest = 100 + AIR + NET.snapAfterTicks;
    for (let tick = 101; tick <= newest; tick++) heard.picture(tick);
    // The same words in the picture before the line are not the ones it was about.
    expect(heard.above('p:ann', 'gm', 100)).toBeNull();
    expect(heard.above('p:ann', 'gm', newest - NET.snapAfterTicks)).toBe('gm');
  });
});

describe('wiring in main.ts', () => {
  const main = new TextDecoder().decode(readFileSync('src/main.ts'));

  it('every line and every picture is noted, and every nameplate asks', () => {
    expect(main).toMatch(/online\.chat\.add\(.*heard\.hear\(c\)\)/);
    expect(main).toMatch(/online\.pictured\.add\(.*heard\.picture\(tick\)\)/);
    expect(main).toMatch(/say: heard\.above\(o\.id, o\.overhead, online\.replica\.tick\)/);
  });
});
