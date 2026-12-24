/**
 * The short wait while the hub brings the player into their party's world (src/game/partyArrival.ts):
 * one line, and a way out of it. It is a menu screen, so a controller and the menu keys reach its
 * button as everywhere (src/input/gamepad.ts).
 */
import { brassButton } from './exchangeDesk';
import { containTab } from './overlay';
import { PRESS_GUARD_MS } from './partyCard';

const LINE = "Joining your party's world...";

export class PartyWait {
  private readonly root = document.createElement('div');
  private readonly status = document.createElement('p');
  private readonly alone = brassButton('Play alone', () => this.press(), 'alone', 'ui.back');
  private leave: (() => void) | null = null;
  private openedAt = 0;

  constructor(private readonly now: () => number = () => performance.now()) {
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
  }

  /** `alone` runs at the press. Resolves (with null) once the player has pressed it. */
  open(alone: () => void): Promise<null> {
    this.openedAt = this.now();
    document.body.append(this.root);
    this.say(LINE);
    this.root.focus({ preventScroll: true });
    return new Promise((resolve) => {
      this.leave = () => {
        this.leave = null;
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

  private press(): void {
    // A press that was meant for the screen before this one.
    if (this.now() - this.openedAt >= PRESS_GUARD_MS) this.leave?.();
  }
}
