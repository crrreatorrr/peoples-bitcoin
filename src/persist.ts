/**
 * localStorage adapter for the sim's save format. All storage access is wrapped:
 * storage can be unavailable (private mode, blocked site data) and the game
 * must still run. An unreadable save is kept under a backup key, not deleted, and is loaded or
 * offered back once it can be read.
 *
 * Every key belongs to one owner (src/hub/saveOwner.ts): the device keeps the plain keys, a
 * hub account adds `@<playerId>`, and a pending owner has no storage at all.
 */
import type { Content } from './sim/content';
import { deserialize, serialize } from './sim/save';
import type { GameState } from './sim/state';
import { DEVICE, ownedKey, type SaveOwner } from './hub/saveOwner';

const SAVE_KEY = 'peoples-bitcoin.save';
const BACKUP_KEY = 'peoples-bitcoin.save.unreadable';

export type LoadResult =
  /** `restored`: the save itself could not be read, so the readable backup was loaded instead. */
  | { status: 'loaded'; state: GameState; restored?: true }
  | { status: 'none' | 'unreadable'; state: null };

/**
 * Save keys whose unreadable save has no backup copy yet (storage was full): key → its text.
 * Nothing may be saved over it until the copy exists (SIM-8).
 */
const unsecured = new Map<string, string>();

export function loadSavedGame(content: Content, owner: SaveOwner = DEVICE): LoadResult {
  const saveKey = ownedKey(SAVE_KEY, owner);
  const backupKey = ownedKey(BACKUP_KEY, owner);
  if (!saveKey || !backupKey) return { status: 'none', state: null };
  unsecured.delete(saveKey);
  const raw = readRaw(saveKey);
  if (!raw) return { status: 'none', state: null };

  const state = parse(raw, content);
  if (state) return { status: 'loaded', state };

  // A backup from before (a newer version since rolled back, or a bug since fixed) may be
  // readable now: play on from it, and keep the unreadable save in its place.
  const backup = readRaw(backupKey);
  const older = backup ? parse(backup, content) : null;
  if (older && swapBackup(saveKey, backupKey))
    return { status: 'loaded', state: older, restored: true };

  if (!keepUnreadable(backupKey, raw)) unsecured.set(saveKey, raw);
  return { status: 'unreadable', state: null };
}

/**
 * True when the backup can be read and got further than the current save: worth offering back.
 * `restoreBackup` then makes it the save.
 */
export function backupWorthRestoring(content: Content, owner: SaveOwner = DEVICE): boolean {
  const saveKey = ownedKey(SAVE_KEY, owner);
  const backupKey = ownedKey(BACKUP_KEY, owner);
  const backup = backupKey && readRaw(backupKey);
  if (!saveKey || !backup) return false;
  const current = readRaw(saveKey);
  if (current && ticksPlayed(current) >= ticksPlayed(backup)) return false;
  return parse(backup, content) !== null;
}

/**
 * Swaps the save and its backup, so neither is lost. The caller must stop saving and reload the
 * page at once, or the running game is saved over it. False when nothing was changed.
 */
export function restoreBackup(content: Content, owner: SaveOwner = DEVICE): boolean {
  const saveKey = ownedKey(SAVE_KEY, owner);
  const backupKey = ownedKey(BACKUP_KEY, owner);
  const backup = backupKey && readRaw(backupKey);
  if (!saveKey || !backupKey || !backup || !parse(backup, content)) return false;
  if (!swapBackup(saveKey, backupKey)) return false;
  unsecured.delete(saveKey);
  return true;
}

/** Exchanges the two texts; on any failure both keys keep what they had. */
function swapBackup(saveKey: string, backupKey: string): boolean {
  const current = readRaw(saveKey);
  const backup = readRaw(backupKey);
  if (!backup) return false;
  try {
    localStorage.setItem(saveKey, backup);
  } catch {
    return false;
  }
  try {
    if (current) localStorage.setItem(backupKey, current);
    else localStorage.removeItem(backupKey);
    return true;
  } catch {
    try {
      if (current) localStorage.setItem(saveKey, current);
    } catch {
      // The save is now the backup's text; the backup still holds it too.
    }
    return false;
  }
}

/** Copies an unreadable save to the backup key. False when storage refused the copy. */
function keepUnreadable(backupKey: string, raw: string): boolean {
  try {
    // Keep whichever unreadable save got further: a second failure in a row is usually the
    // fresh game that replaced the first, and must not overwrite the real one.
    const kept = localStorage.getItem(backupKey);
    if (!kept || ticksPlayed(raw) >= ticksPlayed(kept)) localStorage.setItem(backupKey, raw);
    return true;
  } catch {
    return false;
  }
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parse(raw: string, content: Content): GameState | null {
  try {
    return deserialize(JSON.parse(raw), content);
  } catch {
    return null;
  }
}

/** How far a raw save got (its tick), or 0 if it can't be read at all. */
function ticksPlayed(raw: string): number {
  try {
    const tick: unknown = (JSON.parse(raw) as { tick?: unknown }).tick;
    return typeof tick === 'number' ? tick : 0;
  } catch {
    return 0;
  }
}

/** False when nothing was written: storage blocked, or a pending owner (not saved by design). */
export function saveGame(state: GameState, owner: SaveOwner = DEVICE): boolean {
  const saveKey = ownedKey(SAVE_KEY, owner);
  const backupKey = ownedKey(BACKUP_KEY, owner);
  if (!saveKey || !backupKey) return false;
  // The old save must exist somewhere before this one replaces it; try the copy again.
  const old = unsecured.get(saveKey);
  if (old !== undefined) {
    if (!keepUnreadable(backupKey, old)) return false;
    unsecured.delete(saveKey);
  }
  try {
    localStorage.setItem(saveKey, JSON.stringify(serialize(state, Date.now())));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedGame(owner: SaveOwner = DEVICE): void {
  const saveKey = ownedKey(SAVE_KEY, owner);
  if (!saveKey) return;
  unsecured.delete(saveKey);
  try {
    localStorage.removeItem(saveKey);
  } catch {
    // Storage unavailable: there is nothing to clear.
  }
}

/**
 * Tells the player when offline saving stops working (storage full or blocked) and when it
 * works again, once each, instead of every autosave failing in silence.
 */
export class SaveWatch {
  /** The last save failed. */
  failing = false;

  constructor(private readonly say: (text: string, kind?: 'warning' | 'game') => void) {}

  /** Records one save attempt's result; returns it. */
  note(ok: boolean): boolean {
    if (!ok && !this.failing) {
      this.say(
        'Your game could not be saved: this browser’s storage is full or blocked. Progress since the last save is lost if you leave.',
        'warning',
      );
    } else if (ok && this.failing) {
      this.say('Your game is being saved again.', 'game');
    }
    this.failing = !ok;
    return ok;
  }
}
