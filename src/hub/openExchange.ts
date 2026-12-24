/**
 * The exchange that an account sent from this browser and that the hub has not decided yet, kept from
 * before it is sent until it is decided. The SDK keeps such an exchange too, and makes it by itself
 * while a page loads. The next page has to know its key: a press under a new key would be a second
 * exchange.
 *
 * There is one at a time, because no other amount starts before it is settled. Two tabs share it.
 */
import { TICKETS } from '../config/balance';
import type { HubBridge } from './bridge';
import { ownedKey } from './saveOwner';

export interface OpenExchange {
  key: string;
  tickets: number;
}

const STORE_KEY = 'peoples-bitcoin.openExchange';

export class OpenExchangeStore {
  constructor(
    private readonly bridge: HubBridge,
    /** Null where the browser blocks its storage. */
    private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
  ) {}

  read(): OpenExchange | null {
    const at = this.slot();
    if (!at) return null;
    try {
      return parse(this.storage?.getItem(at) ?? null);
    } catch {
      return null;
    }
  }

  /** False when this browser will not know it on the next visit. */
  keep(open: OpenExchange): boolean {
    const at = this.slot();
    if (!at || !this.storage) return false;
    const known = this.read();
    // Another tab's: that one may not be forgotten for this one.
    if (known) return known.key === open.key;
    try {
      this.storage.setItem(at, JSON.stringify({ key: open.key, tickets: open.tickets }));
      return true;
    } catch {
      return false;
    }
  }

  /** The hub has decided the exchange with this key. */
  forget(key: string): void {
    const at = this.slot();
    if (!at || this.read()?.key !== key) return;
    try {
      this.storage?.removeItem(at);
    } catch {
      // The next visit asks about it again, and the hub gives the same answer.
    }
  }

  private slot(): string | null {
    const playerId = this.bridge.accountId();
    return playerId ? ownedKey(STORE_KEY, { kind: 'account', playerId }) : null;
  }
}

function parse(raw: string | null): OpenExchange | null {
  const { key, tickets } = (JSON.parse(raw ?? 'null') ?? {}) as Partial<OpenExchange>;
  if (typeof key !== 'string' || !key || typeof tickets !== 'number') return null;
  const possible =
    tickets >= TICKETS.exchangeStep &&
    tickets <= TICKETS.exchangeMax &&
    tickets % TICKETS.exchangeStep === 0;
  return possible ? { key, tickets } : null;
}
