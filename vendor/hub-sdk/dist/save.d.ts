import { type SaveResult } from './types';
export declare const EMPTY_SAVE: Readonly<SaveResult>;
/** Client-side copy of the `save.put` checks. Returns the JSON text the server will store. */
export declare function encodeSave(data: unknown): string;
/** Normalises a `save.get` / `save.put` answer. */
export declare function readSaveResult(body: unknown): SaveResult;
/**
 * The server's current copy from a `save_conflict` refusal (0.13.0), or null for any other error.
 * A conflict with no stored save reads as `{ data: null, updatedAt: 0 }`.
 */
export declare function conflictSave(error: unknown): SaveResult | null;
