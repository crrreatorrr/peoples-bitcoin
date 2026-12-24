/**
 * Tickets → Verse in an online world. The Tickets are the server wallet the world spends from,
 * so the client asks the hub to exchange with the live session (as the Verse Exchange expects),
 * then asks the world to re-read the balance (OP.WALLET). The world never trusts the client's
 * number: it reads the hub.
 *
 * Sounds: `shop.exchange_complete` on success, `shop.denied` when Tickets or today's limit run
 * short, `ui.error_soft` for "pending" or a lost answer, `ui.error` for any other failure.
 */
import { uiSound } from '../audio/uiSound';
import { TICKETS } from '../config/balance';
import { sessionEndedText, sessionIsOver } from '../hub/account';
import { errorCode, NO_SESSION, type HubBridge } from '../hub/bridge';
import { exchangeWaits } from '../hub/sdkNext';
import type { GameState, MessageKind } from '../sim/state';

export class OnlineExchange {
  /**
   * The exchange in flight, or one that is not decided yet: a retry reuses its key. While one is
   * undecided no other amount starts, or both could be taken: the next request settles it first.
   */
  private pending: { key: string; tickets: number; inflight: boolean } | null = null;
  /** Receipts already announced: a replayed answer for one is not a second exchange. */
  private readonly announced = new Set<string>();

  constructor(
    private readonly state: GameState,
    private readonly bridge: HubBridge,
    private readonly say: (text: string, kind?: MessageKind) => void,
    private readonly refreshWallet: () => void,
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

  amounts(): number[] {
    if (!this.available() || this.isPending()) return [];
    // The hub takes no new exchange then. One that is not confirmed can still be asked about.
    if (this.ended() !== undefined) return this.pending ? [this.pending.tickets] : [];
    const cap = Math.min(TICKETS.exchangeMax, this.state.player.currencies.tickets);
    const out: number[] = [];
    for (let n = TICKETS.exchangeStep; n <= cap; n += TICKETS.exchangeStep) out.push(n);
    return out;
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
    if (amount > this.state.player.currencies.tickets) {
      uiSound('shop.denied');
      this.say('Not enough Tickets.');
      return;
    }
    const lost = this.pending;
    if (lost && lost.tickets !== amount) {
      const refused = await this.exchange(lost.tickets, lost.key, true);
      if (!refused) return; // it went through (the player picks again), or is still unanswered
    }
    await this.exchange(amount, lost?.tickets === amount ? lost.key : this.newKey());
  }

  /** Runs one exchange; resolves true when it was an `earlier` one that is over, so another may start. */
  private async exchange(amount: number, key: string, earlier = false): Promise<boolean> {
    const sentBefore = this.pending?.key === key;
    this.pending = { key, tickets: amount, inflight: true };
    try {
      const result = await this.bridge.exchange(amount, key);
      this.pending = null;
      if (result.verseCapLeft != null) this.state.hubSession.verseCapLeft = result.verseCapLeft;
      if (result.receiptId) {
        if (this.announced.has(result.receiptId)) return false;
        this.announced.add(result.receiptId);
      }
      const verse = Math.floor(amount / TICKETS.exchangeStep);
      uiSound('shop.exchange_complete');
      const tickets = `${ticketsText(amount)} for ${verse} Verse`;
      this.say(
        earlier
          ? `Your earlier exchange went through: ${tickets}. Choose again to exchange more.`
          : `You exchange ${tickets}.`,
        'game',
      );
      return false;
    } catch (err) {
      const code = errorCode(err);
      this.bridge.noteFailure(err);
      // Without a session this try was not sent, but an earlier one still waits in the SDK.
      const waits = code === NO_SESSION ? sentBefore : exchangeWaits(err);
      this.pending = waits ? { key, tickets: amount, inflight: false } : null;
      const over = sessionIsOver(err);
      if (earlier && !waits && !over) return true; // the new amount's own answer follows
      uiSound(waits ? 'ui.error_soft' : exchangeFailSound(code));
      this.say(
        over
          ? `${endedMessage(amount, waits, sentBefore)} ${sessionEndedText('world')}`
          : exchangeMessage(code, amount, waits),
        'warning',
      );
      return false;
    } finally {
      this.refreshWallet();
    }
  }
}

/** No answer came back (hub-sdk 0.12 gives up with `timeout`): the exchange may have happened. */
const LOST: ReadonlySet<string> = new Set(['offline', 'rpc_failed', 'timeout']);

/** What became of the exchange when the session was found to be over. */
function endedMessage(amount: number, waits: boolean, sentBefore: boolean): string {
  if (waits)
    return `Your exchange of ${ticketsText(amount)} is not confirmed. It may still go through on your next visit, but never twice.`;
  // The SDK gave up a key it had sent before: that first try may have been taken after all.
  if (sentBefore)
    return `Your exchange of ${ticketsText(amount)} was not confirmed. Your Tickets show whether it went through.`;
  return 'No Tickets were exchanged.';
}

/** The sound for a failed exchange: short of Tickets or the cap, no answer, or anything else. */
export function exchangeFailSound(code: string): 'shop.denied' | 'ui.error_soft' | 'ui.error' {
  if (code === 'insufficient_tickets' || code.endsWith('_cap')) return 'shop.denied';
  if (LOST.has(code)) return 'ui.error_soft';
  return 'ui.error';
}

function exchangeMessage(code: string, amount: number, waits: boolean): string {
  if (LOST.has(code) && waits) return 'The exchange did not answer. Try again.';
  if (waits)
    return `Your exchange of ${ticketsText(amount)} is not confirmed yet. Try again later: it is never taken twice.`;
  if (code === 'insufficient_tickets') return 'Not enough Tickets.';
  if (code.endsWith('_cap')) return 'The exchange limit for today is reached.';
  return `The exchange failed (${code}).`;
}

function ticketsText(amount: number): string {
  return `${amount.toLocaleString('en-US')} Tickets`;
}
