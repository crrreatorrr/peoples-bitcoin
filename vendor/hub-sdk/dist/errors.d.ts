/** Fields an error body carries besides `error` and `message` (0.12.0). */
export type HubSdkErrorDetails = Record<string, unknown>;
/**
 * What the SDK rejects with.
 *
 * - `capLeft`: Tickets still allowed under the cap that rejected the call.
 * - `details`: every other field of the server's error body (0.12.0), for example `verseCapLeft`, `relic_granted`,
 *   `retryAt` or `tickets`. Absent when the body had none.
 * - `retryable`: sending the same request again later may succeed (0.12.0): a request timeout (`timeout`),
 *   `rate_limited`, `too_soon`, `maintenance`, or an HTTP 408, 429 or 5xx.
 * - `retryAt`: `details.retryAt` as epoch milliseconds, when the server named one (seconds are converted).
 *
 * The text is here because comments inside a class stay in the classic script, which every player loads.
 */
export declare class HubSdkError extends Error {
    readonly code: string;
    readonly status?: number;
    readonly capLeft?: number;
    readonly sessionCapLeft?: number;
    readonly dailyCapLeft?: number;
    readonly details?: HubSdkErrorDetails;
    constructor(code: string, message: string, status?: number, capLeft?: number, sessionCapLeft?: number, dailyCapLeft?: number, details?: HubSdkErrorDetails);
    get retryable(): boolean;
    get retryAt(): number | undefined;
}
/** Error-body fields that are not `error`/`message`, for `HubSdkError.details`. */
export declare function errorDetails(body: unknown): HubSdkErrorDetails | undefined;
/**
 * The HTTP status a 2xx `{ error: 'rpc_failed', status }` body stands for (0.15.0). The hub answers
 * an unexpected server failure with that body instead of an HTTP 500, so the client gets no stack
 * trace (SRV-017); reading `status` back gives the same `HubSdkError` an HTTP 500 gave: code
 * `rpc_failed`, `status` 500, `retryable`. Any other body has no status.
 */
export declare function bodyStatus(body: {
    error?: unknown;
    status?: unknown;
}): number | undefined;
/** The error a request gets when it has no answer after `ms` (0.12.0). Retryable. */
export declare function timeoutError(what: string, ms: number): HubSdkError;
