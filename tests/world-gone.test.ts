/** The screen that says why the world is gone: one of it, and no way back into the world. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionEndedText } from '../src/hub/account';
import { ASK } from '../src/input/config';
import { OverlayStack } from '../src/ui/overlay';
import { WorldGone } from '../src/ui/worldGone';
import { fake, fakeDom, FakeEl } from './domFakes';

beforeEach(() => {
  vi.useFakeTimers();
  fakeDom();
  vi.stubGlobal('HTMLElement', FakeEl);
  vi.stubGlobal('CustomEvent', class {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const RESTART = 'The world is restarting.';
const LOGIN = 'Your hub session has ended. Sign in again to play online.';

function setup() {
  const overlays = new OverlayStack();
  const gone = new WorldGone(overlays);
  const pressed: string[] = [];
  const show = (reason: string, party = false) =>
    gone.show(reason, {
      mainMenu: () => pressed.push('main'),
      hub: () => pressed.push('hub'),
      controls: () => pressed.push('controls'),
      back: party ? () => pressed.push('party') : undefined,
    });
  const dialogs = () => fake(document.body).querySelectorAll('.kicked');
  const text = () => dialogs().map((d) => d.all().find((e) => e.tag === 'p')!.textContent);
  const option = (name: string) =>
    dialogs()[0]
      .all()
      .find((e) => e.dataset.option === name);
  const key = (name: string) => {
    let reachedGame = false;
    window.addEventListener('keydown', () => (reachedGame = true), { once: true });
    fake(window).dispatchEvent({ type: 'keydown', key: name });
    return reachedGame;
  };
  return { overlays, gone, show, dialogs, text, option, pressed, key };
}

describe('the world is gone', () => {
  it('keeps the first reason in one dialog, however many follow', () => {
    const t = setup();
    t.show('shutdown');
    t.show('kicked');
    t.show('connection_lost');
    expect(t.text()).toEqual([RESTART]);
  });

  it('adds the end of the login to the first reason, once, and takes the way to the party away', () => {
    const t = setup();
    t.show('shutdown', true);
    expect(t.option('back-to-party')).toBeTruthy();
    t.show('session_closed');
    expect(t.text()).toEqual([`${RESTART} ${LOGIN}`]);
    t.show('session_closed');
    t.gone.loginEnded({ status: 'ended', reason: 'signed_out', savesContinue: false });
    expect(t.text()).toEqual([`${RESTART} ${LOGIN}`]);
    expect(t.dialogs()[0].ariaLabel).toBe(`${RESTART} ${LOGIN}`);
    expect(t.option('back-to-party')).toBeUndefined();
  });

  it('says nothing more of a login that only ran out: the character is safe', () => {
    const t = setup();
    t.show('shutdown', true);
    t.gone.loginEnded({ status: 'ended', reason: 'expired', savesContinue: true });
    expect(t.text()).toEqual([RESTART]);
  });

  it('keeps the words about the login when they were the first', () => {
    for (const [reason, playing] of [
      ['session_closed', 'unsaved'],
      ['session_expired', 'world'],
    ] as const) {
      fakeDom();
      const t = setup();
      t.show(reason, true);
      t.show('session_closed');
      t.show('connection_lost');
      expect(t.text()).toEqual([sessionEndedText(playing)]);
      expect(t.option('back-to-party')).toBeUndefined();
    }
  });

  it('is nowhere before the world is gone, whatever becomes of the login', () => {
    const t = setup();
    t.gone.loginEnded({ status: 'ended', reason: 'signed_out', savesContinue: false });
    expect(t.dialogs()).toEqual([]);
    expect(t.gone.isOpen).toBe(false);
  });

  it('keeps Esc from the game, where it would open the menu of a live world, and stays', () => {
    const t = setup();
    expect(t.key('Escape')).toBe(true);
    t.show('session_closed');
    expect(t.overlays.isOpen).toBe(true);
    expect(t.key('Escape')).toBe(false);
    expect(t.gone.isOpen).toBe(true);
    expect(t.dialogs()).toHaveLength(1);
    // The other keys and the controller ask the stack, and the game menu opens nowhere else.
    const main = new TextDecoder().decode(readFileSync('src/main.ts'));
    expect(main).toContain('if (overlays.isOpen) return; // the game menu');
    expect(main).toContain('const worldGone = new WorldGone(overlays);');
  });

  it('takes no press that was meant for the game under it', () => {
    const t = setup();
    t.show('shutdown');
    const press = () => t.option('mainMenu')!.dispatchEvent({ type: 'click' });
    press();
    expect(t.pressed).toEqual([]);
    vi.advanceTimersByTime(ASK.freshMs);
    press();
    expect(t.pressed).toEqual(['main']);
  });
});
