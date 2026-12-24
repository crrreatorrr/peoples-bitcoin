/**
 * Friends and party trips on this page (hub-sdk 0.17.0): the heartbeat that shows friends in the
 * plaza where the player is, and the trip their party starts to another game (the card in
 * src/ui/partyCard.ts). How a player comes into the world of their own party is in
 * src/game/partyArrival.ts.
 *
 * None of it is there for a guest, for a page opened on its own, or on a hub without friends.
 */
import {
  socialFromSdk,
  type GameId,
  type HubRealtime,
  type HubSocial,
  type HubVisitStart,
} from '@metaverse/hub-sdk';
import { GAME_TITLE } from '../config/branding';
import { errorCode, HUB_GAME_ID, type HubBridge } from './bridge';

/** The names on the plaza's doors. */
const GAME_NAMES: Readonly<Record<GameId, string>> = {
  hpos10i: 'HPOS10I',
  nobu: 'NOBU: Saviour Dog',
  'peoples-bitcoin': GAME_TITLE,
  sproto: 'Sproto Duel',
  'sproto-fighter': 'Sproto Fighter',
  'sproto-arcade': 'Sproto Arcade',
  'sproto-coop-battle': 'Sproto Coop Battle',
  'sproto-open-world': 'Sproto Open World',
  'sproto-racer': 'Sproto Racer',
};

/** Set in the tab once the player chose their own way in this hub session. */
const OWN_WAY_KEY = 'peoples-bitcoin.ownWay';

const STAY_FAILED = 'That did not work. Try again in a moment.';
const SWITCHED_OFF = 'This is switched off right now.';
/** The seat is gone already, which is what the player wanted. */
const NO_SEAT = ['not_on_travel', 'travel_closed'];

/** A trip of the party that waits for the player's answer. */
export interface Trip {
  id: string;
  text: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export class PartyTrips {
  /** The page's one client for friends and parties, or null as long as there is nothing for it. */
  social: HubSocial | null = null;
  private answered: string | null = null;
  private failed = { id: '', text: '' };
  private beating = false;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly bridge: HubBridge,
    visit: HubVisitStart['kind'],
    private readonly store: Store | null,
  ) {
    // Coming from the plaza or from signing in is a new hub session, and maybe a new trip.
    if (visit === 'portal' || visit === 'signed_in') this.remember(false);
  }

  /** Call it once `init` has answered. With the world's socket, news come at once. */
  begin(realtime: HubRealtime | null): void {
    if (this.social || !this.bridge.accountId() || this.bridge.profile?.account?.guest) return;
    this.social = socialFromSdk(this.bridge.sdk, { realtime });
    this.social?.onParty(() => this.tell());
    this.bridge.sdk.onSessionState?.(() => this.follow());
    this.follow();
  }

  /** Runs when `trip` or `problem` may have changed. */
  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  /** The trip that waits for an answer, or null. */
  get trip(): Trip | null {
    const travel = this.social?.party.current?.travel;
    if (!travel || travel.travelId === this.answered || !this.beating) return null;
    const me = this.bridge.accountId();
    if (!travel.seats.some((seat) => seat.userId === me && seat.state === 'held')) return null;
    const name = Object.hasOwn(GAME_NAMES, travel.game) ? GAME_NAMES[travel.game] : 'another game';
    const verb = travel.game === HUB_GAME_ID ? 'is meeting in' : 'is going to';
    return { id: travel.travelId, text: `Your party ${verb} ${name}.` };
  }

  /** Why the player's answer to this trip did not reach the hub, or ''. */
  get problem(): string {
    return this.trip?.id === this.failed.id ? this.failed.text : '';
  }

  /** The player goes along: the plaza finds the seat, so this page only has to leave. */
  go(): void {
    this.answer(this.trip?.id ?? null);
  }

  async stay(): Promise<void> {
    const id = this.trip?.id;
    if (!id) return;
    this.answer(id);
    try {
      await this.social?.party.stay(id);
    } catch (err) {
      const code = errorCode(err);
      if (this.answered !== id || NO_SEAT.includes(code)) return;
      this.failed = { id, text: code === 'unsupported' ? SWITCHED_OFF : STAY_FAILED };
      this.answer(null);
    }
  }

  /**
   * In this hub session the player asked for the main menu, picked a world by hand or wants to play
   * without the party: the trip leads them nowhere any more.
   */
  get ownWay(): boolean {
    try {
      return this.store?.getItem(OWN_WAY_KEY) === '1';
    } catch {
      return false;
    }
  }

  goOwnWay(): void {
    this.remember(true);
  }

  private remember(own: boolean): void {
    try {
      if (own) this.store?.setItem(OWN_WAY_KEY, '1');
      else this.store?.removeItem(OWN_WAY_KEY);
    } catch {
      // Storage is blocked or full: a reload asks the hub again.
    }
  }

  private answer(id: string | null): void {
    this.answered = id;
    this.tell();
  }

  /** The heartbeat runs while the hub session does. */
  private follow(): void {
    const live = this.bridge.sessionState().status === 'live';
    if (!this.social || live === this.beating) return;
    this.beating = live;
    if (live) this.social.start();
    else this.social.stop();
    this.tell();
  }

  private tell(): void {
    for (const listener of this.listeners) listener();
  }
}
