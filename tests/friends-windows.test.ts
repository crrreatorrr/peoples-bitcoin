/**
 * The windows of the one friends list on the fake DOM: "Bring your friends", the requests that wait,
 * and the rows above the game's settings. Layout, keys and the controller are looked at in a browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubSdkError } from '@metaverse/hub-sdk';
import { sessionEndedText } from '../src/hub/account';
import type { Answered, Asked, FriendRequest, OldName } from '../src/hub/friends';
import { ASK, FRIENDS } from '../src/input/config';
import {
  ALL_USED,
  BringFriends,
  CAN_SAY_NO,
  FriendRequests,
  FriendsRows,
  GUEST_TEXT,
  EVERY_GAME,
  IN_THE_PLAZA,
  NO_NAMES,
  NO_REQUESTS,
  PICK_SOMEBODY,
  TEN_AT_A_TIME,
} from '../src/ui/bringFriends';
import { FriendsPanel } from '../src/ui/friends';
import type { AccountButton } from '../src/ui/menuOptions';
import { OverlayStack } from '../src/ui/overlay';
import { fake, fakeDom, FakeEl } from './domFakes';

beforeEach(() => {
  vi.useFakeTimers();
  fakeDom();
  vi.stubGlobal('HTMLElement', FakeEl);
  vi.stubGlobal('HTMLInputElement', class {});
  vi.stubGlobal('HTMLTextAreaElement', class {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const body = () => fake(document.body);
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
const settle = async () => {
  await flush();
  vi.advanceTimersByTime(ASK.freshMs);
};
const buttons = () =>
  body()
    .all()
    .filter((e) => e.tag === 'button' && !e.hidden);
const button = (start: string) => buttons().find((e) => e.textContent.startsWith(start));
const press = (start: string) => button(start)!.dispatchEvent({ type: 'click' });
const status = () => body().querySelector('.status')!.textContent;
const refusal = (code: string, details?: Record<string, unknown>) =>
  new HubSdkError(code, code, undefined, undefined, undefined, undefined, details);
const account = (label: string | null) => {
  const run = vi.fn();
  return { run, button: { label: () => label, onChange: () => {}, run } satisfies AccountButton };
};

const people = (count: number, state: OldName['state'] = 'ask', from = 0): OldName[] =>
  Array.from({ length: count }, (_, i) => ({
    userId: `u${from + i}`,
    name: `Name${from + i}`,
    state,
  }));

describe('Bring your friends', () => {
  interface Setup {
    names?: OldName[];
    left?: number;
    guest?: boolean;
    requests?: FriendRequest[];
    answer?: (ids: string[]) => Asked[];
    label?: string | null;
  }
  async function open(setup: Setup = {}) {
    const { names = people(3), left = 50, guest = false, requests = [], label = null } = setup;
    const state = { names, left };
    const asked: string[][] = [];
    const said: string[] = [];
    let fails: unknown = null;
    const acct = account(label);
    const friends = {
      guest,
      requests,
      oldNames: vi.fn(async () => {
        if (fails) throw fails;
        return { names: state.names.map((one) => ({ ...one })), left: state.left };
      }),
      ask: vi.fn(async (ids: string[]) => {
        if (fails) throw fails;
        asked.push(ids);
        const answers =
          setup.answer?.(ids) ?? ids.map((userId): Asked => ({ userId, state: 'waits' }));
        state.left -= answers.filter((one) => one.state === 'waits').length;
        for (const one of answers) {
          const name = state.names.find((n) => n.userId === one.userId);
          if (name && one.state) name.state = one.state;
        }
        return { asked: answers, left: state.left };
      }),
    };
    const overlays = new OverlayStack();
    const refused = vi.fn();
    const window = new BringFriends({
      overlays,
      friends,
      account: acct.button,
      refused,
      say: (text, ok) => said.push(ok ? text : `! ${text}`),
    });
    window.open();
    await settle();
    return {
      ...{ asked, said, friends, overlays, window, refused, state, signIn: acct.run },
      fail: (err: unknown) => (fails = err),
    };
  }
  const chosen = () => buttons().filter((e) => e.ariaPressed === 'true').length;
  const note = (name: string) => button(name)!.querySelector('.friend-note')!.textContent;

  it('chooses nobody beforehand and says that each person can say no', async () => {
    const { asked } = await open();
    expect(body().textContent).toContain('Each person gets a request and can say no.');
    expect(CAN_SAY_NO).toBe('Each person gets a request and can say no.');
    expect(chosen()).toBe(0);
    press('Ask');
    await settle();
    expect([asked, status()]).toEqual([[], PICK_SOMEBODY]);
  });

  it('asks those who are chosen, and nobody else', async () => {
    const { asked } = await open();
    press('Name0');
    press('Name1');
    press('Name1');
    press('Name2');
    expect(button('Ask')!.textContent).toBe('Ask 2');
    press('Ask');
    await settle();
    expect(asked).toEqual([['u0', 'u2']]);
    expect(chosen()).toBe(0);
    expect(status()).toBe('2 requests wait for an answer. You can ask 48 more.');
    expect([note('Name0'), note('Name1')]).toEqual(['Waits for an answer', 'Gets a request']);
  });

  it('says of everybody what a request would do', async () => {
    const retryAt = Date.now() + 5 * 3_600_000;
    const names: OldName[] = [
      { userId: 'a', name: 'Ann', state: 'ask' },
      { userId: 'b', name: 'Bob', state: 'ask' },
      { userId: 'c', name: 'Cem', state: 'waits' },
      { userId: 'd', name: 'Dee', state: 'friends' },
      { userId: 'e', name: 'Eve', state: 'no' },
      { userId: 'f', name: 'Fox', state: 'no', retryAt },
    ];
    const { asked } = await open({ names, requests: [{ userId: 'b', name: 'Bob' }] });
    expect(['Ann', 'Bob', 'Cem', 'Dee', 'Eve', 'Fox'].map(note)).toEqual([
      'Gets a request',
      'Has asked you: you become friends at once',
      'Waits for an answer',
      'You are friends already',
      'Cannot be asked: they play without an account, are gone, or you have blocked them',
      'Can be asked again in 5 hours',
    ]);
    for (const name of ['Cem', 'Dee', 'Eve', 'Fox']) press(name);
    expect(chosen()).toBe(0);
    press('Ask');
    expect(asked).toEqual([]);
  });

  it('puts those who can be asked first', async () => {
    const names = [...people(1, 'friends'), ...people(1, 'no', 1), ...people(1, 'ask', 2)];
    await open({ names });
    const order = buttons().map((e) => e.textContent.slice(0, 5));
    expect(order.filter((text) => text.startsWith('Name'))).toEqual(['Name2', 'Name0', 'Name1']);
  });

  it('takes ten at a time', async () => {
    const { asked } = await open({ names: people(12) });
    for (let i = 0; i < 12; i++) press(`Name${i}`);
    expect([chosen(), status()]).toEqual([FRIENDS.perCall, TEN_AT_A_TIME]);
    press('Ask');
    await settle();
    expect(asked[0]).toHaveLength(10);
  });

  it('sends to the rest of the plaza once the 50 are used', async () => {
    const { asked, state } = await open({ names: people(60), left: 50 });
    for (let round = 0; round < 5; round++) {
      for (let i = 0; i < 10; i++) press(`Name${round * 10 + i}`);
      press('Ask 10');
      await settle();
    }
    expect([asked.length, state.left]).toEqual([5, 0]);
    expect(status()).toBe(`10 requests wait for an answer. ${ALL_USED}`);
    expect(ALL_USED).toContain('plaza');
    expect(note('Name55')).toBe('Ask them in the plaza');
    press('Name55');
    expect([chosen(), status()]).toEqual([0, ALL_USED]);
  });

  it('never lets more be chosen than there are requests left, but those who have asked cost none', async () => {
    const { asked } = await open({
      names: people(4),
      left: 1,
      requests: [{ userId: 'u3', name: 'Name3' }],
    });
    press('Name0');
    press('Name1');
    press('Name3');
    expect(chosen()).toBe(2);
    press('Ask');
    await settle();
    expect(asked).toEqual([['u0', 'u3']]);
  });

  it('says of each who was refused why, and keeps the others', async () => {
    const answer = (ids: string[]): Asked[] => [
      { userId: ids[0], state: 'friends' },
      { userId: ids[1], error: 'not_found' },
      { userId: ids[2], state: 'waits' },
    ];
    const { said } = await open({ answer });
    for (let i = 0; i < 3; i++) press(`Name${i}`);
    press('Ask');
    await settle();
    expect(status()).toBe(
      '1 request waits for an answer. You and Name0 are friends now. Name1 was not asked. They play without an account, or are gone. You can ask 49 more.',
    );
    expect(note('Name1')).toBe('They play without an account, or are gone.');
    expect(said).toEqual([]);
  });

  it('says it in one sentence when nobody could be asked for the same reason', async () => {
    const answer = (ids: string[]): Asked[] => ids.map((userId) => ({ userId, error: 'muted' }));
    await open({ answer });
    press('Name0');
    press('Name1');
    press('Ask');
    await settle();
    expect(status()).toBe(
      '2 people were not asked. You cannot send friend requests right now. You can ask 50 more.',
    );
    // They can be tried again.
    press('Name0');
    expect(chosen()).toBe(1);
  });

  it('reads "used up" from a refusal without a time', async () => {
    const answer = (ids: string[]): Asked[] =>
      ids.map((userId) => ({ userId, error: 'rate_limited' }));
    const { state } = await open({ left: 1, answer });
    press('Name0');
    state.left = 0; // used up in another tab
    press('Ask');
    await settle();
    expect(status()).toBe(`Name0 was not asked. ${ALL_USED}`);
  });

  it('without an answer it says that some may have been asked, and shows how it is', async () => {
    const page = await open();
    press('Name0');
    press('Name1');
    page.fail(new HubSdkError('rpc_failed', 'x', 500));
    page.state.names[0].state = 'waits';
    page.state.left = 49;
    press('Ask');
    await flush();
    page.fail(null);
    expect(status()).toContain('some of them may have been asked');
    press('Try again');
    await settle();
    press('Try again');
    await settle();
    expect(note('Name0')).toBe('Waits for an answer');
    // Whoever was not asked is still chosen, so that the same press asks them.
    expect(button('Ask')!.textContent).toBe('Ask 1');
  });

  it('sends one call however often it is pressed', async () => {
    const { friends } = await open();
    press('Name0');
    press('Ask');
    press('Ask');
    vi.advanceTimersByTime(ASK.freshMs);
    press('Ask');
    await settle();
    expect(friends.ask).toHaveBeenCalledTimes(1);
  });

  it('takes no press from the tap that opened it', async () => {
    const { friends, window } = await open();
    window.back();
    window.open();
    await flush();
    press('Name0');
    expect(chosen()).toBe(0);
    vi.advanceTimersByTime(ASK.freshMs);
    press('Name0');
    expect(chosen()).toBe(1);
    expect(friends.ask).not.toHaveBeenCalled();
  });

  it('forgets who was chosen when it is closed, and tells in the chat what came of a call', async () => {
    const { said, window } = await open();
    press('Name0');
    press('Ask');
    window.back();
    await settle();
    expect(said).toEqual(['1 request waits for an answer.']);
    window.open();
    await settle();
    press('Name1');
    window.back();
    window.open();
    await settle();
    expect(chosen()).toBe(0);
  });

  it('shows what came of a call that was sent before the window was opened again', async () => {
    const { friends, window, state } = await open();
    let late: (asked: { asked: Asked[]; left: number }) => void = () => {};
    friends.ask.mockReturnValueOnce(new Promise((done) => (late = done)));
    press('Name0');
    press('Ask');
    window.back();
    window.open();
    await settle();
    expect(note('Name0')).toBe('Gets a request');
    press('Name0');
    press('Name1');
    late({ asked: [{ userId: 'u0', state: 'waits' }], left: state.left - 1 });
    await settle();
    expect(note('Name0')).toBe('Waits for an answer');
    expect(button('Ask')!.textContent).toBe('Ask 1');
  });

  it('tells a guest about the account, with the page’s own button, and asks the hub nothing', async () => {
    const { friends, signIn } = await open({ guest: true, label: 'Create account' });
    expect(status()).toBe(GUEST_TEXT);
    expect(button('Ask')).toBeUndefined();
    expect(friends.oldNames).not.toHaveBeenCalled();
    press('Create account');
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('takes no focus from a window on top of it', async () => {
    const { friends, window, overlays } = await open();
    window.back();
    let answer: (names: { names: OldName[]; left: number }) => void = () => {};
    friends.oldNames.mockReturnValueOnce(new Promise((done) => (answer = done)));
    window.open();
    const other = document.createElement('div');
    const field = document.createElement('button');
    other.append(field);
    overlays.open({ root: other, back: () => {} });
    const focused = () =>
      body()
        .all()
        .filter((e) => e.focused);
    const row = () => button('Name0')!;
    for (const e of focused()) e.focused = false;
    fake(field).focus();
    (document as unknown as { activeElement: unknown }).activeElement = field;
    answer({ names: people(2), left: 50 });
    await settle();
    expect(row().focused).toBe(false);
    // Nor when a click on that window has left the focus nowhere.
    window.back();
    window.open();
    overlays.open({ root: document.createElement('div'), back: () => {} });
    (document as unknown as { activeElement: unknown }).activeElement = document.body;
    await settle();
    expect(row().focused).toBe(false);
  });

  it('a waiting time that has passed is not taken for somebody who cannot be asked', async () => {
    const retryAt = Date.now() + 5000;
    const names: OldName[] = [...people(1), { userId: 'x', name: 'Fox', state: 'no', retryAt }];
    await open({ names });
    vi.advanceTimersByTime(60_000);
    press('Name0');
    expect(note('Fox')).toBe('Can be asked again soon');
  });

  it('says so when there is nobody', async () => {
    await open({ names: [] });
    expect(status()).toBe(NO_NAMES);
    expect(button('Ask')).toBeUndefined();
  });

  it('says why there is no list, offers to try again, and tells the page of an ended session', async () => {
    const page = await open();
    page.fail(new HubSdkError('timeout', 'x'));
    page.window.back();
    page.window.open();
    await settle();
    expect(status()).toBe('The hub did not answer. Try again in a moment.');
    page.fail(refusal('session_closed'));
    press('Try again');
    await settle();
    expect(status()).toBe(sessionEndedText('world'));
    expect(page.refused).toHaveBeenCalledTimes(1);
    page.fail(null);
  });
});

describe('friend requests that wait', () => {
  let current: FriendRequests;
  const shown = () => current;
  const REQUESTS = ['Bob', 'Cem', 'Dee'].map((name) => ({ userId: name.toLowerCase(), name }));
  async function open(requests: FriendRequest[] = REQUESTS) {
    const changes = new Set<() => void>();
    const answers: [string, boolean][] = [];
    let answer: () => Promise<Answered> = async () => 'friends';
    const friends = {
      guest: false,
      requests: requests as readonly FriendRequest[],
      onChange: (run: () => void) => void changes.add(run),
      watch: vi.fn(),
      read: vi.fn(async () => {}),
      answer: vi.fn(async (userId: string, yes: boolean) => {
        answers.push([userId, yes]);
        const done = await answer();
        now(friends.requests.filter((one) => one.userId !== userId));
        return done;
      }),
    };
    const now = (next: readonly FriendRequest[]) => {
      friends.requests = next;
      for (const run of changes) run();
    };
    const overlays = new OverlayStack();
    let over = false;
    const window = new FriendRequests({
      overlays,
      friends,
      account: { ...account(null).button, label: () => (over ? 'Sign in' : null) },
      refused: () => (over = true),
    });
    current = window;
    window.open();
    await settle();
    return { answers, friends, now, window, will: (run: typeof answer) => (answer = run) };
  }
  const row = (name: string) =>
    body()
      .all()
      .find((e) => e.classList.contains('request-row') && e.textContent.startsWith(name))!;
  const pressIn = (name: string, label: string) =>
    row(name)
      .all()
      .find((e) => e.tag === 'button' && e.textContent === label)!
      .dispatchEvent({ type: 'click' });

  it('shows each with Accept and Decline, and answers nobody by itself', async () => {
    const { answers, friends } = await open();
    expect(row('Bob').textContent).toBe('BobAcceptDecline');
    expect(
      body()
        .all()
        .filter((e) => e.classList.contains('request-row')),
    ).toHaveLength(3);
    expect(answers).toEqual([]);
    expect(friends.watch).toHaveBeenLastCalledWith(true);
  });

  it('Accept and Decline answer that one person, whose row stays where it was', async () => {
    const { answers, will } = await open();
    pressIn('Bob', 'Accept');
    await settle();
    will(async () => 'declined');
    pressIn('Dee', 'Decline');
    await settle();
    expect(answers).toEqual([
      ['bob', true],
      ['dee', false],
    ]);
    expect(['Bob', 'Cem', 'Dee'].map((name) => row(name).textContent)).toEqual([
      'BobYou are friends now.',
      'CemAcceptDecline',
      'DeeDeclined.',
    ]);
  });

  it('a request that is not open any more says no more than that', async () => {
    const { now, will } = await open();
    now(REQUESTS.slice(0, 2)); // Dee took theirs back, or has blocked the player
    expect(row('Dee').textContent).toBe('DeeNot open any more.');
    await settle();
    will(async () => 'gone');
    pressIn('Bob', 'Accept');
    await settle();
    expect(row('Bob').textContent).toBe('BobNot open any more.');
    expect(status()).toBe(
      'That request was not open any more. Now Bob may have to say yes to you.',
    );
  });

  it('a new one comes at the end, so nothing moves under a finger', async () => {
    const { now } = await open();
    now([{ userId: 'eve', name: 'Eve' }, ...REQUESTS]);
    const names = body()
      .all()
      .filter((e) => e.classList.contains('request-row'))
      .map((e) => e.textContent.slice(0, 3));
    expect(names).toEqual(['Bob', 'Cem', 'Dee', 'Eve']);
  });

  it('keeps the buttons when the hub refuses or is silent, and says why', async () => {
    const { will } = await open();
    will(async () => Promise.reject(refusal('friends_full')));
    pressIn('Bob', 'Accept');
    await settle();
    expect(status()).toBe(
      'Your friends list in the hub is full. Remove someone in the plaza first.',
    );
    expect(row('Bob').textContent).toBe('BobAcceptDecline');
    will(async () => Promise.reject(new HubSdkError('timeout', 'x')));
    pressIn('Bob', 'Accept');
    await settle();
    expect(status()).toBe('The hub did not answer. Try again in a moment.');
  });

  it('sends one answer for a double press, and none for the second half of a tap', async () => {
    const { answers, will } = await open();
    will(() => new Promise(() => {}));
    pressIn('Bob', 'Accept');
    pressIn('Bob', 'Decline');
    vi.advanceTimersByTime(ASK.freshMs);
    pressIn('Bob', 'Decline');
    expect(answers).toEqual([['bob', true]]);
    pressIn('Cem', 'Accept');
    expect(answers).toHaveLength(2);
  });

  it('keeps a refusal in sight while the list is read and other answers come', async () => {
    const { friends, will } = await open();
    shown().back();
    let read: () => void = () => {};
    friends.read.mockReturnValueOnce(new Promise((done) => (read = done)));
    shown().open();
    await settle();
    will(async () => Promise.reject(refusal('friends_full')));
    pressIn('Bob', 'Accept');
    await settle();
    const full = 'Your friends list in the hub is full. Remove someone in the plaza first.';
    expect(status()).toBe(full);
    read();
    await settle();
    expect(status()).toBe(full);
    // Two at once: the good news of one does not cover the refusal of the other.
    let refuse: (err: unknown) => void = () => {};
    let yes: (done: Answered) => void = () => {};
    will(() => new Promise((_, no) => (refuse = no)));
    pressIn('Bob', 'Accept');
    will(() => new Promise((done) => (yes = done)));
    pressIn('Cem', 'Accept');
    expect(status()).toBe(EVERY_GAME);
    refuse(refusal('friends_full'));
    await settle();
    yes('friends');
    await settle();
    expect(status()).toBe(full);
    // The next press is about something else.
    will(async () => 'declined');
    pressIn('Dee', 'Decline');
    await settle();
    expect(status()).toBe(EVERY_GAME);
  });

  it('a read that fails does not cover a refusal, and Try again starts over', async () => {
    const { friends, will } = await open();
    shown().back();
    let fail: (err: unknown) => void = () => {};
    friends.read.mockReturnValueOnce(new Promise((_, no) => (fail = no)));
    shown().open();
    await settle();
    will(async () => Promise.reject(refusal('muted')));
    pressIn('Bob', 'Accept');
    await settle();
    fail(new HubSdkError('timeout', 'x'));
    await settle();
    expect(status()).toBe('You cannot send friend requests right now.');
    press('Try again');
    await settle();
    expect([status(), button('Try again')]).toEqual([EVERY_GAME, undefined]);
  });

  it('offers to sign in when the hub does not know the player any more', async () => {
    const page = await open();
    page.will(async () => Promise.reject(refusal('unauthorized')));
    pressIn('Bob', 'Accept');
    await settle();
    expect(status()).toBe(sessionEndedText('world'));
    expect(button('Sign in')).toBeDefined();
  });

  it('says when nobody asks, and stops watching when it closes', async () => {
    const { friends, window } = await open([]);
    expect(status()).toBe(NO_REQUESTS);
    window.back();
    expect(friends.watch).toHaveBeenLastCalledWith(false);
  });
});

describe('the rows in Friends & Settings', () => {
  function rows(on: boolean, guest = false, count = 2) {
    const changes = new Set<() => void>();
    const friends = {
      on,
      guest,
      requests: people(count).map(({ userId, name }) => ({ userId, name })),
      onChange: (run: () => void) => void changes.add(run),
    };
    const requests = vi.fn();
    const bring = vi.fn();
    const made = new FriendsRows(friends, { requests, bring });
    const panel = new FriendsPanel(vi.fn(), vi.fn(), made);
    document.body.append(panel.el);
    return {
      friends,
      requests,
      bring,
      el: fake(made.el),
      change: () => changes.forEach((c) => c()),
    };
  }

  it('are not there until the hub has it, and go again with it', () => {
    const { friends, el: row, change } = rows(false);
    expect(row.hidden).toBe(true);
    friends.on = true;
    change();
    expect(row.hidden).toBe(false);
    friends.on = false;
    change();
    expect(row.hidden).toBe(true);
  });

  it('open the two windows, count the requests, and say where hub friends are removed', () => {
    const { requests, bring, el: row } = rows(true);
    expect(row.textContent).toContain(IN_THE_PLAZA);
    expect(IN_THE_PLAZA).toContain('plaza');
    press('Friend requests (2)');
    press('Bring your friends');
    expect([requests.mock.calls.length, bring.mock.calls.length]).toEqual([1, 1]);
  });

  it('show a guest only the way to an account', () => {
    rows(true, true);
    expect(button('Friend requests')).toBeUndefined();
    expect(button('Bring your friends')).toBeDefined();
  });

  it('the name that is typed says that it is for this game', () => {
    const prompt = vi.fn<(text: string) => null>(() => null);
    (window as unknown as { prompt: unknown }).prompt = prompt;
    for (const on of [false, true]) {
      document.body.replaceChildren();
      rows(on);
      press('Add friend');
      press('Del friend');
    }
    expect(prompt.mock.calls.map(([text]) => text)).toEqual([
      'Enter name of friend to add',
      'Enter name of friend to remove',
      'Enter name of friend to add, in this game only',
      'Enter name of friend to remove, in this game only',
    ]);
  });
});
