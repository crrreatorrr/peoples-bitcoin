import { type GameId } from '../types';
import type { MockCtx, MockEvent, MockPortalRequest, MockRpc, MockSession } from './types';
/** What the RPCs of today's hub need from the mock hub, next to `MockHubCore`. */
export interface CoreHost {
    openPortal(ctx: MockCtx, request: MockPortalRequest): MockSession;
    profile(ctx: MockCtx): Record<string, unknown>;
    /** Grants the items of an event and returns their ids. */
    grant(ctx: MockCtx, event: MockEvent): string[];
}
export declare function requireHub(ctx: MockCtx): void;
export declare function requireGame(ctx: MockCtx): {
    game: GameId;
    session: MockSession;
};
/** Open and inside its 6 hours: the session may still earn. */
export declare function sessionIsOpen(session: MockSession, now: number): boolean;
export declare function coreRpcs(host: CoreHost): Record<string, MockRpc>;
