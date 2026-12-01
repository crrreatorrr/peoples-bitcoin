/** Fields an error body carries besides `error` and `message` (0.12.0). */
export type HubSdkErrorDetails = Record<string, unknown>;
export declare class HubSdkError extends Error {
    readonly code: string;
    readonly status?: number;
    /** Tickets still allowed under the cap that rejected the call. */
    readonly capLeft?: number;
    readonly sessionCapLeft?: number;
    readonly dailyCapLeft?: number;
    /**
     * Every other field of the server's error body (0.12.0), for example `verseCapLeft`,
     * `relic_granted`, `retryAt` or `tickets`. Absent when the body had none.
     */
    readonly details?: HubSdkErrorDetails;
    constructor(code: string, message: string, status?: number, capLeft?: number, sessionCapLeft?: number, dailyCapLeft?: number, details?: HubSdkErrorDetails);
    /**
     * True when sending the same request again later may succeed (0.12.0): a request timeout
     * (`timeout`), `rate_limited`, `too_soon`, `maintenance`, or an HTTP 408, 429 or 5xx.
     */
    get retryable(): boolean;
    /** `details.retryAt` as epoch milliseconds, when the server named one (seconds are converted). */
    get retryAt(): number | undefined;
}
/** Error-body fields that are not `error`/`message`, for `HubSdkError.details`. */
export declare function errorDetails(body: unknown): HubSdkErrorDetails | undefined;
/** The error a request gets when it has no answer after `ms` (0.12.0). Retryable. */
export declare function timeoutError(what: string, ms: number): HubSdkError;
