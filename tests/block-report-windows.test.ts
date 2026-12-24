/**
 * The windows of Block and Report on the fake DOM: what they show before anything is sent, and
 * that the second half of a double tap answers nothing. Layout and the controller are looked at in
 * a browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sent } from '../src/game/blockReport';
import type { ReportReason } from '../src/hub/social';
import { ASK } from '../src/input/config';
import { createFresh } from '../src/input/fresh';
import {
  AS_WRITTEN,
  BlockQuestion,
  NO_LINE,
  PICK_REASON,
  PRIVATE_LINE,
  PUBLIC_LINE,
  ReportWindow,
  SENDING,
  SENT,
  type ShownLine,
} from '../src/ui/blockReport';
import { Chat } from '../src/ui/chat';
import { OverlayStack } from '../src/ui/overlay';
import { el, fake, fakeDom, FakeEl } from './domFakes';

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

const wait = (ms: number) => vi.advanceTimersByTime(ms);
const body = () => fake(document.body);
const button = (label: string) =>
  body()
    .all()
    .find((e) => e.tag === 'button' && e.textContent === label);
/** As a finger, a mouse, Enter or the controller's A ends: in a click that starts at the page. */
const press = (label: string) => button(label)!.dispatchEvent({ type: 'click' });
const shield = () => body().children.find((e) => e.classList.contains('tap-shield'));

describe('the question before a block', () => {
  const ask = () => {
    const yes = vi.fn();
    const overlays = new OverlayStack();
    new BlockQuestion(overlays, 'Bob', yes).open();
    return { yes, overlays };
  };

  it('asks in these words, with Cancel first', () => {
    ask();
    const text = body().textContent;
    expect(text).toContain('Block Bob in every game?You can undo it in the plaza.');
    const labels = body()
      .all()
      .filter((e) => e.tag === 'button')
      .map((e) => e.textContent);
    expect(labels).toEqual(['Cancel', 'Block']);
  });

  it('takes no yes from the tap that opened it', () => {
    const { yes, overlays } = ask();
    wait(ASK.freshMs - 1);
    press('Block');
    expect([yes.mock.calls.length, overlays.isOpen]).toEqual([0, true]);
    wait(1);
    press('Block');
    expect([yes.mock.calls.length, overlays.isOpen]).toEqual([1, false]);
  });

  it('covers the game for the second half of the tap that closed it', () => {
    for (const label of ['Block', 'Cancel']) {
      ask();
      wait(ASK.freshMs);
      press(label);
      // What the controller and the menu keys take for a menu, with nothing in it to press.
      expect(shield()?.classList.contains('world-select')).toBe(true);
      expect(shield()?.childElementCount).toBe(0);
      wait(ASK.freshMs);
      expect(shield()).toBeUndefined();
    }
  });

  it('Cancel, Esc and B say no', () => {
    const { yes, overlays } = ask();
    wait(ASK.freshMs);
    press('Cancel');
    const again = ask();
    body()
      .children.at(-1)!
      .fire('pad-back', { currentTarget: body().children.at(-1) });
    expect([overlays.isOpen, again.overlays.isOpen]).toEqual([false, false]);
    expect([yes.mock.calls.length, again.yes.mock.calls.length]).toEqual([0, 0]);
  });
});

describe('the report window', () => {
  const LINE: ShownLine = { speaker: 'Bob', text: 'you ****', private: false, masked: true };
  const open = (line: ShownLine | null = LINE) => {
    const sent: ReportReason[] = [];
    const said: string[] = [];
    let answer: (sent: Sent) => void = () => {};
    const overlays = new OverlayStack();
    const send = (reason: ReportReason) => {
      sent.push(reason);
      return new Promise<Sent>((done) => (answer = done));
    };
    const say = (text: string, ok: boolean) => said.push(ok ? text : `! ${text}`);
    new ReportWindow({ overlays, send, say }, 'Bob', line).open();
    const answered = async (sent: Sent) => {
      answer(sent);
      for (let i = 0; i < 5; i++) await Promise.resolve();
    };
    const status = () =>
      body()
        .all()
        .find((e) => e.classList.contains('status'))!.textContent;
    return { sent, said, overlays, answered, status };
  };

  it('shows the line first, and says that it goes along', () => {
    open();
    const text = body().textContent;
    for (const part of ['Report Bob', PUBLIC_LINE, 'Bob: you ****', AS_WRITTEN])
      expect(text).toContain(part);
    expect(text).not.toContain(PRIVATE_LINE);
  });

  it('says of a private message that this one is sent, and no other', () => {
    open({ speaker: 'Bob', text: 'psst', private: true, masked: false });
    const text = body().textContent;
    expect(text).toContain(PRIVATE_LINE);
    expect(text).toContain('Bob: psst');
    expect(text).not.toContain(AS_WRITTEN);
  });

  it('says that nothing said goes along with a report of the player', () => {
    open(null);
    expect(body().textContent).toContain(NO_LINE);
  });

  it('needs a reason, sends once, and says "Report sent." and nothing more', async () => {
    const t = open();
    wait(ASK.freshMs);
    press('Send');
    expect([t.sent, t.status()]).toEqual([[], PICK_REASON]);
    wait(ASK.freshMs);
    press('Spam');
    press('Hate');
    expect(
      body()
        .all()
        .filter((e) => e.ariaPressed === 'true')
        .map((e) => e.textContent),
    ).toEqual(['Spam']); // the text above the buttons has changed: a double tap picks nothing
    wait(ASK.freshMs);
    press('Hate');
    press('Send');
    wait(ASK.freshMs);
    press('Send');
    expect([t.sent, t.status()]).toEqual([['hate'], SENDING]);
    await t.answered({ ok: true });
    expect(body().textContent).toBe(`${SENT}Close`);
    press('Close'); // the second half of a double tap on Send
    expect(t.overlays.isOpen).toBe(true);
    wait(ASK.freshMs);
    press('Close');
    expect([t.overlays.isOpen, t.said]).toEqual([false, []]);
  });

  it('sends nothing on the tap that opened it', () => {
    const t = open();
    press('Spam');
    press('Send');
    expect([t.sent, t.status()]).toEqual([[], '']);
  });

  it('stays open after a refusal, says why, and sends again', async () => {
    const t = open();
    wait(ASK.freshMs);
    press('Spam');
    press('Send');
    await t.answered({ ok: false, why: 'The report was not sent. Not so fast.' });
    expect(t.status()).toBe('The report was not sent. Not so fast.');
    press('Send');
    expect(t.sent).toHaveLength(1);
    wait(ASK.freshMs);
    press('Send');
    expect(t.sent).toEqual(['spam', 'spam']);
  });

  it('tells it in the chat when the window was closed before the answer', async () => {
    for (const [answer, told] of [
      [{ ok: true }, SENT],
      [{ ok: false, why: 'The hub did not answer.' }, '! The hub did not answer.'],
    ] as const) {
      const t = open();
      wait(ASK.freshMs);
      press('Spam');
      press('Send');
      wait(ASK.freshMs);
      press('Cancel');
      await t.answered(answer);
      expect(t.said).toEqual([told]);
      wait(ASK.freshMs);
    }
  });
});

describe('a press on what has just come up', () => {
  it('counts again when the clock was set back', () => {
    let now = 1000;
    const fresh = createFresh(() => now);
    expect(fresh.on).toBe(false);
    fresh.start();
    expect(fresh.on).toBe(true);
    now = 999;
    expect(fresh.on).toBe(false);
    now = 1000 + ASK.freshMs;
    expect(fresh.on).toBe(false);
  });
});

describe('the menu of a chat line', () => {
  const setup = () => {
    const root = el();
    const chat = new Chat(root, 'Me', () => undefined);
    const menu = vi.fn();
    const line = () => fake(root).querySelectorAll('.chat-line').at(-1)!;
    return { chat, menu, line, input: fake(chat.input) };
  };

  it('opens on a right click, a long press (panelTouch.ts), and on Act and Enter', () => {
    const t = setup();
    t.chat.add('hi', 'public', 'Bob', false, undefined, t.menu);
    // Prevented: that is how a long press learns that the line has a menu.
    expect(t.line().dispatchEvent({ type: 'contextmenu', clientX: 5, clientY: 6 })).toBe(false);
    t.line().dispatchEvent({ type: 'click', isTrusted: false, clientX: 7, clientY: 8 });
    expect(t.menu.mock.calls).toEqual([
      [5, 6],
      [7, 8],
    ]);
  });

  it('leaves a tap on a private message to the answer', () => {
    const t = setup();
    t.chat.setCompact(true);
    t.chat.add('psst', 'private', 'From Bob', false, 'Bob', t.menu);
    t.line().dispatchEvent({ type: 'click', isTrusted: true });
    expect([t.menu.mock.calls.length, t.input.value]).toEqual([0, '/m Bob ']);
    t.input.value = '';
    t.line().dispatchEvent({ type: 'click', isTrusted: false });
    expect([t.menu.mock.calls.length, t.input.value]).toEqual([1, '']);
  });

  it('is not there without one: the line is as before', () => {
    const t = setup();
    t.chat.add('hi', 'public', 'Bob');
    expect(t.line().className).toBe('chat-line chat-public');
    expect(t.line().dispatchEvent({ type: 'contextmenu' })).toBe(true);
  });
});
