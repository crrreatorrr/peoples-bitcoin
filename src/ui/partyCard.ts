/**
 * The card for a party that goes somewhere else (src/hub/party.ts): Go, or Stay here.
 *
 * It never takes the focus, a key or a button from the game. Over the world it is there for a mouse
 * or a finger. In the game menu and the main menu it is one row more, so keys and a controller
 * reach it there as they reach every other button. While the player is busy it waits, and only
 * those menus show it.
 */
import type { Trip } from '../hub/party';
import { createFresh, guardPresses, shieldGame } from '../input/fresh';
import { brassButton } from './exchangeDesk';

/** The menus that have room for the card. Any other full screen covers it. */
const MENUS = ['exchange-floor', 'pause-menu', 'kicked'];

export interface PartyCardDeps {
  party: {
    readonly trip: Trip | null;
    readonly problem: string;
    go(): void;
    stay(): Promise<void>;
  };
  /** The game's one way to the plaza: it saves first. */
  leave(): void;
  /** What opens the game menu, or null for a finger, which has the card itself. */
  menuKey(): string | null;
}

export class PartyCard {
  readonly root = document.createElement('div');
  private readonly line = document.createElement('p');
  private readonly note = document.createElement('p');
  private readonly fresh = createFresh();
  /** The trip on the card, or none while it is away. */
  private shown: string | null = null;

  constructor(private readonly deps: PartyCardDeps) {
    this.root.className = 'party-card';
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Your party');
    this.line.setAttribute('role', 'status');
    this.note.className = 'party-note';
    const buttons = document.createElement('div');
    buttons.className = 'party-buttons';
    buttons.append(
      brassButton('Go', () => this.go(), 'party-go', 'ui.confirm'),
      brassButton('Stay here', () => this.stay(), 'party-stay'),
    );
    this.root.append(this.line, buttons, this.note);
    guardPresses(this.root, this.fresh);
    // A click must not take the focus either: the next Space or Enter belongs to the game.
    this.root.addEventListener('mousedown', (e) => e.preventDefault());
  }

  /**
   * Call it with every frame of the game, and in the main menu whenever something changed.
   * `fighting` is a value and no question, so that the caller has watched the fight before there was
   * a trip: the card would else come up between two blows.
   */
  update(busy: () => boolean, fighting = false): void {
    const { trip, problem } = this.deps.party;
    const menu = trip && topMenu();
    if (!trip || (!menu && (fighting || busy()))) {
      if (this.shown !== null) this.hide();
      return;
    }
    const host = menu ?? document.body;
    if (this.shown !== trip.id || this.root.parentElement !== host) {
      // Last in the menu, so its own first button keeps the ring and the focus (party.css shows
      // the card on top).
      host.append(this.root);
      this.shown = trip.id;
      this.fresh.start();
    }
    const key = menu ? null : this.deps.menuKey();
    write(this.line, trip.text);
    write(this.note, problem || (key ? `Also in the menu (${key}).` : ''));
  }

  private hide(): void {
    const menu = this.root.contains(document.activeElement) ? this.root.parentElement : null;
    this.root.remove();
    this.shown = null;
    // Keys and a controller go on in the menu the card was in.
    menu
      ?.querySelector<HTMLElement>('button:not([disabled]):not([hidden])')
      ?.focus({ preventScroll: true });
  }

  private stay(): void {
    shieldGame(); // a double tap must not press what the card lay on
    void this.deps.party.stay();
  }

  private go(): void {
    this.deps.party.go();
    this.deps.leave();
  }
}

function topMenu(): HTMLElement | null {
  const open = [...document.body.querySelectorAll<HTMLElement>('.world-select')];
  return open.reverse().find((el) => MENUS.some((name) => el.classList.contains(name))) ?? null;
}

function write(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
  el.hidden = !text;
}
