/**
 * The world is gone: say why, and offer the way back (to who came with their party), signing in
 * (when that helps), the main menu (world select), the hub, Controller settings and Full screen.
 *
 * There is one of it, however many reasons come. The first says what happened. What follows is mostly
 * its echo: a world that restarts is soon a lost connection too. Only the end of the login is news,
 * as every way back leads through signing in then, so that is said after the first reason.
 *
 * It is a menu of the overlay stack, so the keys of the game do nothing behind it, and there is no way
 * back into the game: Esc and B leave it open.
 */
import type { HubSessionState } from '@metaverse/hub-sdk';
import { sessionEndedText } from '../hub/account';
import { createFresh, guardPresses } from '../input/fresh';
import { standardButtons, type StandardActions } from './menuOptions';
import type { Overlay, OverlayStack } from './overlay';

const KICK_TEXT: Record<string, string> = {
  sim_mismatch: 'This world runs a newer version of the game. Reload to update.',
  flood: 'You were disconnected for sending too much, too fast.',
  superseded: 'You logged in somewhere else.',
  already_online: 'You logged in on another world.',
  world_full: 'That world is full.',
  shutdown: 'The world is restarting.',
  connection_lost: 'The connection to the world was lost.',
  load_failed: 'Your character could not be loaded, so it was left as it is. Try again later.',
};

/**
 * The world can notice the end of the session before the SDK does, and it keeps the character then.
 * 'session_closed' is this page's own (HubTransport): the hub refused the login for good.
 */
const LOGIN_OVER: Readonly<Record<string, 'world' | 'unsaved'>> = {
  session_expired: 'world',
  session_closed: 'unsaved',
};

export type WorldGoneActions = StandardActions & { back?(): void };

export class WorldGone implements Overlay {
  readonly root = document.createElement('div');
  private readonly text = document.createElement('p');
  private readonly options = document.createElement('div');
  private readonly fresh = createFresh();
  private party: HTMLButtonElement | null = null;
  /** The player has read that the login is over. */
  private loginTold = false;

  constructor(private readonly overlays: OverlayStack) {
    this.root.className = 'world-select menu-screen kicked';
    this.root.role = 'alertdialog';
    this.root.ariaModal = 'true';
    const panel = document.createElement('div');
    panel.className = 'panel';
    this.text.ariaLive = 'polite';
    this.options.className = 'menu-options';
    panel.append(this.text, this.options);
    this.root.append(panel);
    // It comes up under a finger, or under a key that was typing.
    guardPresses(this.root, this.fresh);
  }

  /** The world is gone for this page. */
  get isOpen(): boolean {
    return this.overlays.has(this);
  }

  show(reason: string, menu: WorldGoneActions): void {
    const login = Object.hasOwn(LOGIN_OVER, reason) ? LOGIN_OVER[reason] : null;
    if (this.isOpen) {
      if (login) this.loginEnded();
      return;
    }
    this.loginTold = login !== null;
    const known = Object.hasOwn(KICK_TEXT, reason) ? KICK_TEXT[reason] : null;
    this.say(login ? sessionEndedText(login) : (known ?? `Disconnected (${reason}).`));
    if (menu.back && !login) {
      this.party = document.createElement('button');
      this.party.dataset.option = 'back-to-party';
      this.party.textContent = "Back to your party's world";
      this.party.addEventListener('click', menu.back);
      this.options.append(this.party);
    }
    this.options.append(...standardButtons('disconnected', menu));
    this.fresh.start();
    this.overlays.open(this);
  }

  /**
   * The hub login has ended after the world was gone. While a login only ran out, or was used
   * elsewhere, the character is as safe as before, and Sign in is there without another word.
   */
  loginEnded(state?: HubSessionState): void {
    if (!this.isOpen || this.loginTold) return;
    if (state?.status === 'ended' && state.savesContinue) return;
    this.loginTold = true;
    const hadFocus = this.party !== null && document.activeElement === this.party;
    this.party?.remove();
    this.party = null;
    this.say(`${this.text.textContent} ${sessionEndedText('menu', state)}`);
    this.fresh.start(); // the buttons have moved
    if (hadFocus) this.back();
  }

  /** Esc and B: the game behind it is over. The keys go on from the first button. */
  back(): void {
    this.options.querySelector<HTMLElement>('button:not([disabled]):not([hidden])')?.focus();
  }

  private say(text: string): void {
    this.text.textContent = text;
    this.root.ariaLabel = text;
  }
}
