import { HubSdkError } from '../errors';
/** A refusal as it reaches the SDK: a 200 answer with `{ error, message, ...details }`. */
export function refuse(code, message = code, details) {
    const num = (value) => (typeof value === 'number' ? value : undefined);
    const session = num(details?.sessionCapLeft);
    const daily = num(details?.dailyCapLeft);
    return new HubSdkError(code, message, undefined, num(details?.capLeft) ?? session ?? daily, session, daily, details);
}
/**
 * The hub reads a body of at most `most` characters of JSON. A longer one is refused for good, so the SDK
 * drops the reward in it: a mock that took it would hide that until the game is live.
 */
export function sized(body, most = 8192) {
    if (JSON.stringify(body).length > most)
        throw refuse('bad_json');
}
/** Text from a request body, or '' when it is missing or not text. */
export function text(body, key) {
    const value = body[key];
    return typeof value === 'string' ? value : '';
}
/** JSON with sorted keys, so two equal bodies compare equal. */
export function stable(value) {
    if (value === null || typeof value !== 'object')
        return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value))
        return `[${value.map((item) => stable(item)).join(',')}]`;
    const obj = value;
    return `{${Object.keys(obj)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${stable(obj[key])}`)
        .join(',')}}`;
}
