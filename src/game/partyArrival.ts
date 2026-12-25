/**
 * The way into the party's world, for a player who came with their party (hub-sdk 0.17.0,
 * `runPartyArrival`). The hub names the world, so world select is skipped. Whoever plays alone
 * after all, or picks a world by hand, leaves the arrival: what comes later is ignored, and a
 * world entered meanwhile is left again.
 */
import {
  HubSdkError,
  runPartyArrival,
  type HubSocial,
  type PartyArrival as Answer,
} from '@metaverse/hub-sdk';
import { sessionEndedText, sessionIsOver } from '../hub/account';
import { errorCode } from '../hub/bridge';
import { PROTOCOL_VERSION } from '../net/protocol';
import { SIM_VERSION } from '../net/simVersion';
import type { OnlineDriver } from './onlineDriver';

/** `refusal`: why there is no world, in words. Null: there was no trip, or it needs no word. */
export type ArrivalEnd = { driver: OnlineDriver } | { refusal: string; code: string } | null;

/** Joins a world. After `signal` it stops as soon as it can. */
export type EnterWorld = (matchId: string, signal: AbortSignal) => Promise<OnlineDriver>;

/** A world that is over or restarting. The hub knows the next one, so the SDK asks it again. */
const WORLD_GONE = new Set(['ended', 'shutdown', 'match_over', 'match_not_found']);
const LOST = new Set(['connection_lost', 'rejoin_failed']);
/** The hub says these only to somebody who has a seat on a trip. */
const SEATED = new Set(['room_failed', 'version_mismatch', 'game_unavailable']);

const TRIP_OVER = "Your party's trip is over. Pick a world to play.";
const OLD_PAGE = 'Your party plays another version of the game. Reload the page to update.';
const REFUSALS: Readonly<Record<string, string>> = {
  world_full: "Your party's world is full. Pick another one.",
  already_online: 'You are still logged in on another world. Try again in a moment.',
  version_mismatch: OLD_PAGE,
  superseded: 'You logged in somewhere else.',
  load_failed:
    'Your character could not be loaded, so it was left as it is. Try again in a moment.',
  room_ended: TRIP_OVER,
  party_too_small: TRIP_OVER,
  too_late: TRIP_OVER,
};
/** The player is not in that party any more. They know, and it is no error. */
const NO_WORD = 'removed';
const NOT_THERE = "You could not get into your party's world. Pick a world to play.";

function arrivalText(code: string): string {
  if (sessionIsOver(new Error(code))) return sessionEndedText('world');
  return Object.hasOwn(REFUSALS, code) ? REFUSALS[code] : NOT_THERE;
}

/**
 * What `join` threw (src/game/online.ts), as the SDK wants it. An error without a code would be
 * taken for a lost connection and tried again for a minute.
 */
export function joinRefusal(err: unknown): HubSdkError {
  const source = err instanceof Error && err.cause !== undefined ? err.cause : err;
  const message = err instanceof Error ? err.message : String(err);
  const own = errorCode(source);
  // The world's own refusal before its welcome comes without a code: `match_rejected:<reason>`.
  const reason = (own === 'offline' ? message : own).replace(/^match_rejected:/, '');
  const code = WORLD_GONE.has(reason)
    ? 'match_ended'
    : LOST.has(reason)
      ? 'rt_disconnected'
      : reason === 'sim_mismatch'
        ? 'version_mismatch'
        : /^[a-z0-9_]{1,40}$/.test(reason)
          ? reason
          : 'join_failed';
  return new HubSdkError(code, message);
}

/**
 * The trip that leads the player into a world, or null. With `solo` everybody plays alone, and with
 * `ended` it is over: there is nothing to decline then, and a world picked by hand is no "stay".
 */
function leading(answer: Answer | null): string | null {
  return answer?.state === 'ready' || answer?.state === 'wait' ? answer.travelId : null;
}

export class PartyArrival {
  /** The hub has answered once, or cannot. */
  readonly answered: Promise<void>;
  /** The screen is needed: a world is made ready for the player, or there is a refusal to tell. */
  readonly news: Promise<void>;
  hasNews = false;
  /** Never rejects. */
  readonly end: Promise<ArrivalEnd>;
  private readonly abort = new AbortController();
  /** The trip, while it leads the player into a world. */
  private travelId: string | null = null;
  /** The hub has said that the player came with a trip. */
  private seated = false;
  private driver: OnlineDriver | null = null;
  /** The join under way, settled once it holds no world any more. */
  private entering: Promise<unknown> = Promise.resolve();
  private setAnswered = () => {};
  private setNews = () => {};
  private setEnd: (end: ArrivalEnd) => void = () => {};

  constructor(
    private readonly social: HubSocial,
    private readonly enter: EnterWorld,
  ) {
    this.answered = new Promise((resolve) => (this.setAnswered = resolve));
    this.news = new Promise((resolve) => {
      this.setNews = () => {
        this.hasNews = true;
        resolve();
      };
    });
    this.end = new Promise((resolve) => (this.setEnd = resolve));
    this.listen();
    void this.run();
  }

  /**
   * The player goes their own way. The party sees that they stay. Resolves when no join of this
   * trip is under way any more, so another world can be entered over the same connection.
   */
  async leave(): Promise<void> {
    this.abort.abort();
    this.driver?.dispose();
    this.driver = null;
    this.decline(this.travelId);
    await this.entering;
  }

  /**
   * The SDK tells how an arrival ends, not that a seat was found. So this looks at the hub's
   * answers on their way: in place, as the SDK knows this very object.
   */
  private listen(): void {
    const { social, abort } = this;
    const ask = social.arrival;
    social.arrival = async (versions) => {
      // Null is "no trip": the SDK then stops asking, and reports nothing.
      if (abort.signal.aborted) return null;
      try {
        const answer = await ask(versions);
        if (abort.signal.aborted) {
          this.decline(leading(answer));
          return null;
        }
        this.travelId = leading(answer);
        this.seated ||= answer !== null;
        if (this.travelId) this.setNews();
        return answer;
      } catch (err) {
        const code = errorCode(err);
        this.seated ||= SEATED.has(code);
        // The world could not be made this time, and the SDK asks again.
        if (code === 'room_failed') this.setNews();
        throw err;
      } finally {
        this.setAnswered();
      }
    };
  }

  private async run(): Promise<void> {
    const result = await runPartyArrival(this.social, {
      versions: { proto: String(PROTOCOL_VERSION), sim: SIM_VERSION },
      join: ({ matchId }) => {
        const attempt = this.join(matchId);
        this.entering = attempt.catch(() => undefined);
        return attempt;
      },
    });
    if (result.result === 'joined' || this.abort.signal.aborted) return;
    // A join that outlasted the SDK's patience must not end in a world.
    this.abort.abort();
    // Who did not travel hears nothing of parties.
    const refused =
      result.result === 'failed' && this.seated && result.code !== NO_WORD
        ? { refusal: arrivalText(result.code), code: result.code }
        : null;
    this.setEnd(refused);
    if (refused) this.setNews();
  }

  private async join(matchId: string): Promise<void> {
    const { signal } = this.abort;
    let driver: OnlineDriver | null = null;
    try {
      if (!signal.aborted) driver = await this.enter(matchId, signal);
    } catch (err) {
      if (!signal.aborted) throw joinRefusal(err);
    }
    if (signal.aborted || !driver) {
      driver?.dispose();
      // The one refusal after which the SDK asks the hub again, and `listen` ends it there.
      throw new HubSdkError('match_ended', 'The player went their own way');
    }
    this.driver = driver;
    // Now, and not when the party has heard of it: the world already plays.
    this.setEnd({ driver });
  }

  private decline(travelId: string | null): void {
    // Without an answer the seat stays as it is, which harms nothing.
    if (travelId) void this.social.party.stay(travelId).catch(() => undefined);
  }
}
