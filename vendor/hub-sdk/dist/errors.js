/** Codes a later attempt of the same request can still pass (0.12.0). */
const RETRYABLE_CODES = new Set(['timeout', 'rate_limited', 'too_soon', 'maintenance']);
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
export class HubSdkError extends Error {
    code;
    status;
    capLeft;
    sessionCapLeft;
    dailyCapLeft;
    details;
    constructor(code, message, status, capLeft, sessionCapLeft, dailyCapLeft, details) {
        super(message);
        this.name = 'HubSdkError';
        this.code = code;
        this.status = status;
        this.capLeft = capLeft;
        this.sessionCapLeft = sessionCapLeft ?? (code === 'session_ticket_cap' ? capLeft : undefined);
        this.dailyCapLeft = dailyCapLeft ?? (code === 'daily_ticket_cap' ? capLeft : undefined);
        if (details && Object.keys(details).length)
            this.details = details;
    }
    get retryable() {
        if (RETRYABLE_CODES.has(this.code))
            return true;
        const status = this.status;
        return status === 408 || status === 429 || (status !== undefined && status >= 500);
    }
    get retryAt() {
        const raw = this.details?.retryAt;
        const value = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
            return undefined;
        return value < 1e12 ? value * 1000 : value;
    }
}
/** Error-body fields that are not `error`/`message`, for `HubSdkError.details`. */
export function errorDetails(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return undefined;
    const out = {};
    for (const [key, value] of Object.entries(body)) {
        if (key === 'error' || key === 'message')
            continue;
        out[key] = value;
    }
    return Object.keys(out).length ? out : undefined;
}
/**
 * The HTTP status a 2xx `{ error: 'rpc_failed', status }` body stands for (0.15.0). The hub answers
 * an unexpected server failure with that body instead of an HTTP 500, so the client gets no stack
 * trace (SRV-017); reading `status` back gives the same `HubSdkError` an HTTP 500 gave: code
 * `rpc_failed`, `status` 500, `retryable`. Any other body has no status.
 */
export function bodyStatus(body) {
    if (body.error !== 'rpc_failed')
        return undefined;
    const status = body.status;
    return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599 ? status : undefined;
}
/** The error a request gets when it has no answer after `ms` (0.12.0). Retryable. */
export function timeoutError(what, ms) {
    return new HubSdkError('timeout', `${what} timed out after ${ms} ms`, undefined, undefined, undefined, undefined, { timeoutMs: ms });
}
