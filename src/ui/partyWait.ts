/**
 * The short wait while the hub brings the player into their party's world (src/game/partyArrival.ts):
 * one line, and a way out of it. It is a menu screen, so a controller and the menu keys reach its
 * button as everywhere (src/input/gamepad.ts).
 */
import { createFresh, guardPresses, shieldGame } from '../input/fresh';
import { brassButton } from './exchangeDesk';
import { containTab } from './overlay';

const LINE = "Joining your party's world...";

export class PartyWait {
  private readonly root = document.createElement('div');
  private readonly status = document.createElement('p');
  private readonly alone = brassButton('Play alone', () => this.leave?.(), 'alone', 'ui.back');
  private readonly fresh = createFresh();
  private leave: (() => void) | null = null;

  constructor() {
    this.root.className = 'world-select menu-screen party-wait';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Your party');
    this.root.tabIndex = -1;
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') containTab(this.root, e);
    });
    this.status.className = 'status';
    this.status.setAttribute('role', 'status');
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(this.alone);
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.append(this.status, actions);
    this.root.append(panel);
    guardPresses(this.root, this.fresh);
  }

  /** `alone` runs at the press. Resolves (with null) once the player has pressed it. */
  open(alone: () => void): Promise<null> {
    this.fresh.start();
    document.body.append(this.root);
    this.say(LINE);
    this.root.focus({ preventScroll: true });
    return new Promise((resolve) => {
      this.leave = () => {
        this.leave = null;
        shieldGame();
        alone();
        resolve(null);
      };
    });
  }

  say(text: string): void {
    this.status.textContent = text;
  }

  close(): void {
    this.leave = null;
    this.root.remove();
  }
}
