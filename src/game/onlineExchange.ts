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
import { errorCode, type HubBridge } from '../hub/bridge';
import type { GameState, MessageKind } from '../sim/state';

export class OnlineExchange {
  /**
   * The exchange in flight, or one whose answer was lost: a retry reuses its key. While one is
   * lost no other amount starts, or both could be taken: the next request settles it first.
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

  amounts(): number[] {
    if (!this.available() || this.isPending()) return [];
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

  /** Runs one exchange; resolves true when the hub refused it, so nothing was taken. */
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
      const tickets = `${amount.toLocaleString('en-US')} Tickets for ${verse} Verse`;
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
      // A lost answer may have gone through: keep the key so a retry cannot pay twice.
      const lost = unanswered(err, sentBefore);
      this.pending = lost ? { key, tickets: amount, inflight: false } : null;
      if (earlier && !lost) return true; // the new amount's own answer follows
      uiSound(exchangeFailSound(code));
      this.say(
        sessionIsOver(err)
          ? `${lost ? EARLIER_WAITS : NOTHING_TAKEN} ${sessionEndedText('world')}`
          : exchangeMessage(code),
        'warning',
      );
      return !lost;
    } finally {
      this.refreshWallet();
    }
  }
}

/** No answer came back (hub-sdk 0.12 gives up with `timeout`): the exchange may have happened. */
const LOST: ReadonlySet<string> = new Set(['offline', 'rpc_failed', 'timeout']);

const NOTHING_TAKEN = 'No Tickets were exchanged.';
/** The SDK keeps that exchange and asks the hub again, under the same key, in the next session. */
const EARLIER_WAITS =
  'An earlier exchange got no answer. The hub settles it in your next session and never takes it twice.';

/**
 * Whether this exchange may still have happened. Once the session has ended the SDK knows and says
 * so in `details.queued` (hub-sdk 0.17.0): true when an earlier send of this key got no answer,
 * false when nothing was taken. An older SDK does not say: then a key sent before stays open.
 */
function unanswered(err: unknown, sentBefore: boolean): boolean {
  const queued = (err as { details?: { queued?: unknown } } | null)?.details?.queued;
  if (typeof queued === 'boolean') return queued;
  return LOST.has(errorCode(err)) || (sentBefore && sessionIsOver(err));
}

/** The sound for a failed exchange: short of Tickets or the cap, no answer, or anything else. */
export function exchangeFailSound(code: string): 'shop.denied' | 'ui.error_soft' | 'ui.error' {
  if (code === 'insufficient_tickets' || code.endsWith('_cap')) return 'shop.denied';
  if (LOST.has(code)) return 'ui.error_soft';
  return 'ui.error';
}

function exchangeMessage(code: string): string {
  if (code === 'insufficient_tickets') return 'Not enough Tickets.';
  if (code.endsWith('_cap')) return 'The exchange limit for today is reached.';
  if (LOST.has(code)) return 'The exchange did not answer. Try again.';
  return `The exchange failed (${code}).`;
}
