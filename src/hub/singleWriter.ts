/**
 * One tab writes the save. The newest claim wins; an older tab stops and
 * shows the overlay. M11's server lease replaces this later. Tabs do not
 * merge inventories. The lock belongs to the save's owner (src/hub/saveOwner.ts): a tab
 * playing another account's save, or the device save, writes other keys and does not compete.
 *
 * "Newest" is the order tabs claimed in, not the wall clock: a claim is always dated after the
 * lock it replaces, so a lock dated in the future (the clock moved back) cannot lock tabs out.
 */
import { DEVICE, ownedKey, type SaveOwner } from './saveOwner';

const LOCK_KEY = 'peoples-bitcoin.writer';
const CHANNEL = 'peoples-bitcoin-writer';
/** After "Play here instead", the wait for the live tab to stop and save before this one reloads. */
export const TAKEOVER_RELOAD_MS = 400;

interface WriterClaim {
  id: string;
  at: number;
}

/** Claims `owner`'s writer lock. Calls `onLost` if a newer tab takes over. A pending owner saves nothing and claims nothing. */
export function claimWriter(onLost: () => void, owner: SaveOwner = DEVICE): void {
  const lockKey = ownedKey(LOCK_KEY, owner);
  const channelName = ownedKey(CHANNEL, owner);
  if (!lockKey || !channelName) return;
  const mine = nextClaim(lockKey);
  let writing = true;
  const lose = () => {
    if (!writing) return;
    writing = false;
    onLost();
  };
  const consider = (other: WriterClaim | null) => {
    if (other && newerThan(other, mine)) lose();
  };

  publish(lockKey, channelName, mine, consider);

  window.addEventListener('storage', (event) => {
    if (event.key !== lockKey || !event.newValue) return;
    try {
      consider(readClaim(JSON.parse(event.newValue) as unknown));
    } catch {
      // A bad lock value does not take the tab away.
    }
  });

  try {
    const raw = localStorage.getItem(lockKey);
    if (raw) consider(readClaim(JSON.parse(raw) as unknown));
  } catch {
    // The claim we just wrote is enough.
  }
}

/**
 * "Play here instead" on a tab that lost the lock: a claim newer than the live tab's, which then
 * stops (and saves). The caller reloads so this tab picks up that save.
 */
export function takeOverWriter(owner: SaveOwner = DEVICE): void {
  const lockKey = ownedKey(LOCK_KEY, owner);
  const channelName = ownedKey(CHANNEL, owner);
  if (!lockKey || !channelName) return;
  publish(lockKey, channelName, nextClaim(lockKey), null);
}

/** A claim dated now, or just after the current lock if that is later (a future-dated lock). */
function nextClaim(lockKey: string): WriterClaim {
  let at = Date.now();
  try {
    const existing = readClaim(JSON.parse(localStorage.getItem(lockKey) ?? 'null') as unknown);
    if (existing && existing.at >= at) at = existing.at + 1;
  } catch {
    // No readable lock: now is newest.
  }
  return { id: crypto.randomUUID(), at };
}

/** Writes `claim` to the lock and tells the other tabs; `listen` hears their claims from then on. */
function publish(
  lockKey: string,
  channelName: string,
  claim: WriterClaim,
  listen: ((other: WriterClaim | null) => void) | null,
): void {
  try {
    localStorage.setItem(lockKey, JSON.stringify(claim));
  } catch {
    // Storage blocked: this tab still plays. Another tab cannot see the claim.
  }
  try {
    const channel = new BroadcastChannel(channelName);
    if (listen) channel.onmessage = (event: MessageEvent<unknown>) => listen(readClaim(event.data));
    channel.postMessage(claim);
    if (!listen) channel.close();
  } catch {
    // BroadcastChannel can be missing. The storage event still carries the claim.
  }
}

function newerThan(other: WriterClaim, mine: WriterClaim): boolean {
  if (other.id === mine.id) return false;
  return other.at > mine.at || (other.at === mine.at && other.id > mine.id);
}

function readClaim(value: unknown): WriterClaim | null {
  if (!value || typeof value !== 'object') return null;
  const claim = value as Partial<WriterClaim>;
  if (typeof claim.id !== 'string' || typeof claim.at !== 'number') return null;
  return { id: claim.id, at: claim.at };
}
