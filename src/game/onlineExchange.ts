/**
 * Tickets → Verse in an online world. The Tickets are the server wallet the world spends from,
 * so the client asks the hub to exchange with the live session (as the Verse Exchange expects),
 * then asks the world to re-read the balance (OP.WALLET). The world never trusts the client's
 * number: it reads the hub. An exchange that is not decided when the page closes is asked about on the
 * next visit (src/hub/openExchange.ts).
 *
 * Sounds: `shop.exchange_complete` on success, `shop.denied` when Tickets or today's limit run
 * short, `ui.error_soft` for "pending" or a lost answer, `ui.error` for any other failure.
 */
import { rewardWaits } from '@metaverse/hub-sdk';
import { uiSound } from '../audio/uiSound';
import { TICKETS } from '../config/balance';
import { sessionEndedText, sessionIsOver } from '../hub/account';
import { errorCode, NO_SESSION, type HubBridge } from '../hub/bridge';
import type { OpenExchange, OpenExchangeStore } from '../hub/openExchange';
import type { GameState, MessageKind } from '../sim/state';

interface Pending extends OpenExchange {
  inflight: boolean;
  /** This browser knows it on the next visit too. */
  kept: boolean;
  /** It was sent before this page loaded, or by another tab, and this page has not asked about it. */
  found: boolean;
}

/** Who wants to know: the player with this amount, with another one, or the page that has loaded. */
type Asking = 'same' | 'other' | 'page';

export class OnlineExchange {
  /**
   * The exchange in flight, or one that is not decided yet: a retry reuses its key. While one is
   * undecided no other amount starts, or both could be taken: the next request settles it first.
   */
  private pending: Pending | null = null;
  /** This page has looked for one from an earlier visit. */
  private looked = false;
  /** Receipts already announced: a replayed answer for one is not a second exchange. */
  private readonly announced = new Set<string>();

  constructor(
    private readonly state: GameState,
    private readonly bridge: HubBridge,
    private readonly say: (text: string, kind?: MessageKind) => void,
    private readonly refreshWallet: () => void,
    private readonly store: OpenExchangeStore,
    /**
     * Hears of a refusal that means the session is over, and tells the player so at once: what became
     * of the exchange is said after it, as the last line, which is what a closed chat on a phone shows.
     */
    private readonly sessionOver: (err: unknown) => void,
    private readonly newKey: () => string = () => crypto.randomUUID(),
  ) {}

  /** The hub session is live and the world read this character's hub profile. */
  available(): boolean {
    return this.bridge.mode === 'hub' && this.state.hubSession.mode === 'hub';
  }

  isPending(): boolean {
    return this.pending?.inflight === true;
  }

  /**
   * What the window says once the hub session is over, which the page can know before the world
   * does. Undefined while it is not.
   */
  ended(): string | undefined {
    const state = this.bridge.sessionState();
    return state.status === 'ended' ? sessionEndedText('world', state) : undefined;
  }

  /** The Tickets of the exchange that is not confirmed. Its button asks about it (`amounts`). */
  undecided(): number | undefined {
    return this.available() && !this.isPending() ? this.pending?.tickets : undefined;
  }

  amounts(): number[] {
    if (!this.available() || this.isPending()) return [];
    // One that is not confirmed can always be asked about, also when it took what the wallet had.
    const undecided = this.pending ? [this.pending.tickets] : [];
    // The hub takes no new exchange then.
    if (this.ended() !== undefined) return undecided;
    const cap = Math.min(TICKETS.exchangeMax, this.state.player.currencies.tickets);
    const out: number[] = [];
    for (let n = TICKETS.exchangeStep; n <= cap; n += TICKETS.exchangeStep) out.push(n);
    return [...out, ...undecided.filter((n) => n > cap)];
  }

  /**
   * Asks once, as soon as the world knows the account, about an exchange that an earlier visit left
   * undecided: the SDK may have made it while this page loaded, and says nothing about it. Main calls
   * this in every frame.
   */
  async resume(): Promise<void> {
    if (this.looked || !this.available() || this.isPending() || this.ended() !== undefined) return;
    this.looked = true;
    this.find();
    if (!this.pending?.found) return;
    const { tickets, key } = this.pending;
    if (await this.exchange(tickets, key, 'page'))
      this.say(`Your earlier exchange of ${ticketsText(tickets)} did not go through.`, 'warning');
  }

  /** Takes over one that an earlier visit, or another tab, left undecided. */
  private find(): void {
    const open = this.pending ? null : this.store.read();
    if (open) this.pending = { ...open, inflight: false, kept: true, found: true };
  }

  async request(tickets: number): Promise<void> {
    if (!this.available()) {
      uiSound('ui.error_soft');
      this.say('The exchange needs the hub.');
      return;
    }
    if (this.isPending()) {
      uiSound('ui.error_soft');
      this.say('Exchange pending');
      return;
    }
    const amount = Math.floor(tickets / TICKETS.exchangeStep) * TICKETS.exchangeStep;
    if (amount < TICKETS.exchangeStep || amount > TICKETS.exchangeMax) return;
    this.find();
    const { pending } = this;
    if (pending?.tickets === amount && !pending.found) {
      await this.exchange(amount, pending.key); // the same one again, whatever the wallet has now
      return;
    }
    // If it went through, the player picks again. If it is still unanswered, nothing else starts.
    if (pending && !(await this.exchange(pending.tickets, pending.key, 'other'))) return;
    if (amount > this.state.player.currencies.tickets) {
      uiSound('shop.denied');
      this.say('Not enough Tickets.');
      return;
    }
    await this.exchange(amount, this.newKey());
  }

  /**
   * Runs one exchange. Resolves true when it was refused for good and nobody has been told, because
   * it was not the one the player picked: then another may start.
   */
  private async exchange(tickets: number, key: string, asking: Asking = 'same'): Promise<boolean> {
    const sentBefore = this.pending?.key === key;
    const found = this.pending?.found === true;
    const kept = this.store.keep({ key, tickets });
    const pending: Pending = { key, tickets, inflight: true, kept, found: false };
    this.pending = pending;
    try {
      const result = await this.bridge.exchange(tickets, key);
      this.decided(key);
      // The answer to one from an earlier visit can be days old, and so can what it says was left.
      if (result.verseCapLeft != null && !found)
        this.state.hubSession.verseCapLeft = result.verseCapLeft;
      if (result.receiptId) {
        if (this.announced.has(result.receiptId)) return false;
        this.announced.add(result.receiptId);
      }
      uiSound('shop.exchange_complete');
      this.say(doneMessage(tickets, asking), 'game');
      return false;
    } catch (err) {
      const code = errorCode(err);
      this.bridge.noteFailure(err);
      // Without a session this try was not sent, but an earlier one still waits in the SDK.
      const waits = code === NO_SESSION ? sentBefore : rewardWaits(err);
      if (waits) pending.inflight = false;
      else this.decided(key);
      const over = sessionIsOver(err);
      if (asking !== 'same' && !waits && !over) return true;
      uiSound(waits ? 'ui.error_soft' : exchangeFailSound(code));
      const open = waits ? pending : null;
      if (over) this.sessionOver(err);
      const lines = over
        ? endedMessages(tickets, open, sentBefore)
        : [exchangeMessage(code, tickets, open, asking)];
      for (const line of lines) this.say(line, 'warning');
      return false;
    } finally {
      this.refreshWallet();
    }
  }

  private decided(key: string): void {
    this.pending = null;
    this.store.forget(key);
  }
}

function doneMessage(amount: number, asking: Asking): string {
  const verse = Math.floor(amount / TICKETS.exchangeStep);
  const done = `${ticketsText(amount)} for ${verse} Verse`;
  if (asking === 'same') return `You exchange ${done}.`;
  const earlier = `Your earlier exchange went through: ${done}.`;
  return asking === 'other' ? `${earlier} Choose again to exchange more.` : earlier;
}

/** No answer came back (hub-sdk 0.12 gives up with `timeout`): the exchange may have happened. */
const LOST: ReadonlySet<string> = new Set(['offline', 'rpc_failed', 'timeout']);

// `open` below: the exchange, if it is not decided. Only one that this browser has kept is asked about
// before another starts on the next visit, so only then may the player read "never twice".

/**
 * What became of the exchange when the session was found to be over, in chat lines. That it is not
 * confirmed is the last one and stands alone: a phone's closed chat has room for no more than that.
 */
function endedMessages(amount: number, open: Pending | null, sentBefore: boolean): string[] {
  if (open) {
    const later = 'An unconfirmed exchange may still go through on your next visit';
    return [
      open.kept ? `${later} in this browser, but never twice.` : `${later}.`,
      `Your exchange of ${ticketsText(amount)} is not confirmed.`,
    ];
  }
  // The SDK gave up a key it had sent before: that first try may have been taken after all.
  if (sentBefore)
    return [
      `Your exchange of ${ticketsText(amount)} was not confirmed. Your Tickets show whether it went through.`,
    ];
  return ['No Tickets were exchanged.'];
}

/** The sound for a failed exchange: short of Tickets or the cap, no answer, or anything else. */
export function exchangeFailSound(code: string): 'shop.denied' | 'ui.error_soft' | 'ui.error' {
  if (code === 'insufficient_tickets' || code.endsWith('_cap')) return 'shop.denied';
  if (LOST.has(code)) return 'ui.error_soft';
  return 'ui.error';
}

function exchangeMessage(
  code: string,
  amount: number,
  open: Pending | null,
  asking: Asking,
): string {
  if (open && LOST.has(code) && asking === 'same') return 'The exchange did not answer. Try again.';
  if (open) {
    const still = `Your exchange of ${ticketsText(amount)} is not confirmed yet.`;
    return open.kept
      ? `${still} Try again later in this browser: it is never taken twice.`
      : `${still} Try again before you leave this page.`;
  }
  if (code === 'insufficient_tickets') return 'Not enough Tickets.';
  if (code.endsWith('_cap')) return 'The exchange limit for today is reached.';
  return `The exchange failed (${code}).`;
}

function ticketsText(amount: number): string {
  return `${amount.toLocaleString('en-US')} Tickets`;
}
