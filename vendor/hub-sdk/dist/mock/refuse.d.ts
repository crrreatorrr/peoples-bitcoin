import { HubSdkError } from '../errors';
/** A refusal as it reaches the SDK: a 200 answer with `{ error, message, ...details }`. */
export declare function refuse(code: string, message?: string, details?: Record<string, unknown>): HubSdkError;
/**
 * The hub reads a body of at most `most` characters of JSON. A longer one is refused for good, so the SDK
 * drops the reward in it: a mock that took it would hide that until the game is live.
 */
export declare function sized(body: Record<string, unknown>, most?: number): void;
/** Text from a request body, or '' when it is missing or not text. */
export declare function text(body: Record<string, unknown>, key: string): string;
/** JSON with sorted keys, so two equal bodies compare equal. */
export declare function stable(value: unknown): string;
