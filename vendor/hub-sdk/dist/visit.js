import { browserKeyValue, isPageOnly } from './storage';
import { bytesToBase64Url, dropHashParams, readHashParam } from './ticket';
import { canonicalGameId } from './types';
/** Fragment keys the hub and the SDK own. A game never uses them for itself. */
export const RESERVED_HASH_KEYS = ['t', 'state', 'signin', 'from', 'realm', 'reset', 'g'];
/** Where `signIn()` keeps the way back, in this tab's sessionStorage. */
export function signInKey(game) {
    return `hub:${game}:signin`;
}
/** The verdict on the ticket that opened this tab's session, so a reload keeps it. */
function visitKey(game) {
    return `hub:${game}:visit`;
}
/** A saved address is restored for this long. The sign-in itself has no such limit. */
const DEEP_LINK_MS = 15 * 60_000;
function readJson(store, key) {
    try {
        const value = JSON.parse(store.getItem(key) ?? 'null');
        return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    }
    catch {
        return null;
    }
}
function forgetKey(store, key) {
    try {
        store.removeItem(key);
    }
    catch {
        // Storage is blocked: there was nothing to forget.
    }
}
function readMark(store, game) {
    const mark = readJson(store, visitKey(game));
    if (typeof mark?.t !== 'string' || (mark.kind !== 'portal' && mark.kind !== 'signed_in'))
        return null;
    return { t: mark.t, kind: mark.kind, verified: mark.verified === true };
}
/** The record `signIn()` left, once. A second page load with the same address finds none. */
function takeSignIn(store, game, state) {
    const record = readJson(store, signInKey(game));
    forgetKey(store, signInKey(game));
    if (!record || !state || record.state !== state)
        return null;
    return {
        state,
        search: typeof record.search === 'string' ? record.search : '',
        hash: typeof record.hash === 'string' ? record.hash : '',
        at: typeof record.at === 'number' ? record.at : 0,
    };
}
/** `host[:port]` of an absolute URL, or null. */
function hostOf(url) {
    if (!url || !/^https?:\/\//i.test(url))
        return null;
    try {
        return new URL(url).host;
    }
    catch {
        return null;
    }
}
/** The hub's host: named by an absolute hub URL, else this page's host without `play.`. Null: unknown. */
function hubHostOf(hubUrl, pageHost) {
    return hostOf(hubUrl) ?? (pageHost.startsWith('play.') ? pageHost.slice('play.'.length) : null);
}
/** A page on the developer's own machine, on any port. No player's page has such a host. */
function isLocalHost(host) {
    return /^(localhost|[a-z0-9.-]+\.localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
}
/** Is a ticket from a page at `referrer` ours? Null: it came from another site. */
function ticketOrigin(referrer, pageHost, hubHost) {
    const from = hostOf(referrer);
    if (!from)
        return { verified: false };
    if (hubHost && from === hubHost)
        return { verified: true };
    if (!hubHost || from === pageHost)
        return { verified: false };
    // Local play: the plaza and the game run on two ports, or one is opened as 127.0.0.1.
    if (isLocalHost(pageHost) && isLocalHost(from))
        return { verified: false };
    return null;
}
/** Was the page opened anew, with this ticket in its address? A browser that does not say it counts as yes. */
function openedWith(ticket, navigation) {
    try {
        const page = navigation ?? performance.getEntriesByType('navigation')[0];
        if (!page)
            return true;
        if (page.type !== 'navigate')
            return false;
        // The address may have changed while the page was loading. Not every browser keeps the fragment here, or even the address.
        const first = readHashParam(new URL(page.name).hash, 't');
        return first === null || first === ticket;
    }
    catch {
        return true;
    }
}
/** One answer per page: `window.location`, or the object a test passed, stands for the page. */
const answers = new WeakMap();
/**
 * How did this page load begin (0.17.0)? Call it once at page start, before the game reads its own
 * address: after a sign-in it puts the query and fragment back that the player left. Synchronous, and
 * it never throws. Later calls return the first answer. `init` calls it when the game has not.
 */
export function beginHubVisit(gameId, env = {}) {
    const game = canonicalGameId(gameId);
    const location = env.location ?? (typeof window === 'undefined' ? undefined : window.location);
    if (!game || !location)
        return { kind: 'none' };
    const before = answers.get(location);
    const ticket = readHashParam(location.hash, 't');
    // A page can get a new ticket without loading again: only its fragment changed. That one is judged anew.
    // So is a refused one that is put back, because judging is what removes it.
    const same = ticket === null || (ticket === before?.ticket && before.start.kind !== 'refused');
    if (before && before.game === game && same)
        return { ...before.start };
    // The referrer tells where the page came from. It says nothing about a ticket that was put into the address
    // of the open page, now or before a reload: the page's first ticket may be the hub's, and this one is not.
    const came = before ? before.came && before.ticket === ticket : openedWith(ticket, env.navigation);
    const start = judge(game, env, location, ticket, came);
    answers.set(location, { game, ticket, came, start });
    return { ...start };
}
function judge(game, env, location, ticket, came) {
    const session = env.session ?? browserKeyValue('session');
    const now = env.now ?? (() => Date.now());
    const replaceUrl = env.replaceUrl ?? ((url) => window.history.replaceState(window.history.state, '', url));
    const state = readHashParam(location.hash, 'state');
    const cancelled = readHashParam(location.hash, 'signin') === 'cancelled';
    const own = dropHashParams(location.hash, ['t', 'state', 'signin']);
    /** The plaza's graphics hint. It comes with every way in, and stays when the player's own fragment comes back. */
    const hint = readHashParam(location.hash, 'g');
    function show(search, hash, withTicket) {
        const rest = hash.replace(/^#/, '');
        // The ticket stays first: Arcade's page looks for it at the start or after `&`.
        const parts = [withTicket === null ? '' : `t=${encodeURIComponent(withTicket)}`, rest].filter(Boolean);
        try {
            replaceUrl(`${location.pathname}${search}${parts.length ? `#${parts.join('&')}` : ''}`);
        }
        catch {
            // The browser refuses to change the address. The answer is the same: `init` never uses a refused ticket.
        }
    }
    function restore(record, withTicket) {
        if (now() - record.at > DEEP_LINK_MS)
            return show(location.search, own, withTicket);
        const back = dropHashParams(record.hash, RESERVED_HASH_KEYS).slice(1);
        show(record.search, [hint === null ? '' : `g=${encodeURIComponent(hint)}`, back].filter(Boolean).join('&'), withTicket);
    }
    function remember(mark) {
        try {
            session.setItem(visitKey(game), JSON.stringify(mark));
        }
        catch {
            // Storage is full or blocked: after a reload this visit counts as unverified.
        }
    }
    const record = state === null ? null : takeSignIn(session, game, state);
    if (cancelled && ticket === null && record) {
        restore(record, null);
        return { kind: 'cancelled' };
    }
    if (ticket !== null && record) {
        restore(record, ticket);
        remember({ t: ticket, kind: 'signed_in', verified: true });
        return { kind: 'signed_in' };
    }
    if (ticket === null) {
        if (cancelled || state !== null)
            show(location.search, own, null);
        return { kind: readJson(session, `hub:${game}:session`) ? 'resume' : 'none' };
    }
    const known = readMark(session, game);
    if (known?.t === ticket) {
        if (cancelled || state !== null)
            show(location.search, own, ticket);
        return known.kind === 'signed_in' ? { kind: 'signed_in' } : { kind: 'portal', verified: known.verified };
    }
    const referrer = env.referrer ?? (typeof document === 'undefined' ? '' : document.referrer);
    const from = ticketOrigin(referrer, location.host, hubHostOf(env.hubUrl, location.host));
    if (!from) {
        show(location.search, own, null);
        return { kind: 'refused', reason: 'origin' };
    }
    if (cancelled || state !== null)
        show(location.search, own, ticket);
    const verified = from.verified && came;
    remember({ t: ticket, kind: 'portal', verified });
    return { kind: 'portal', verified };
}
/** Did the hub itself send the ticket that opened this session? */
export function isVerifiedVisit(game, ticket, session) {
    const mark = readMark(session, game);
    return mark !== null && mark.t === ticket && mark.verified;
}
/** The page of a caller with its own `readHash`: one object, so that its first answer is found again. */
const pages = new WeakMap();
/** The page `init` and `signIn` act on: the browser's own, or what the caller's `HubSdkEnv` stands in for. */
export function visitEnvOf(env, resolved) {
    const visit = { hubUrl: resolved.hubUrl, session: resolved.session, now: resolved.now, ...env.visit };
    if (visit.location) {
        // The ticket that will be used is the one from `readHash`. If it is not in the first address, it came later, and is
        // judged on its own.
        const hash = resolved.readHash();
        const ticket = readHashParam(hash, 't');
        if (ticket === null || ticket === readHashParam(visit.location.hash, 't'))
            return visit;
        // The page was not opened with this ticket, so the place it shows now counts, not the first one. Another host is a
        // test, whose page only `visit` knows. By name: a `URL` or `window.location` has nothing of its own to copy.
        const now = typeof window !== 'undefined' && window.location.host === visit.location.host ? window.location : visit.location;
        const { host, pathname, search } = now;
        return { ...visit, location: { host, pathname, search, hash }, navigation: { type: 'reload', name: '' } };
    }
    if (!env.readHash && typeof window !== 'undefined')
        return visit;
    const page = typeof window === 'undefined' ? null : window.location;
    const now = { host: page?.host ?? '', pathname: page?.pathname ?? '/', search: page?.search ?? '', hash: resolved.readHash() };
    const location = Object.assign(pages.get(env) ?? now, now);
    pages.set(env, location);
    return {
        ...visit,
        location,
        replaceUrl: visit.replaceUrl ?? ((url) => {
            // This caller handles only the fragment. The query that a player left before a sign-in is put back here.
            const end = url.includes('#') ? url.indexOf('#') : url.length;
            const address = url.slice(0, end);
            try {
                if (page && address !== `${page.pathname}${page.search}`)
                    window.history.replaceState(window.history.state, '', address + page.hash);
            }
            catch {
                // The browser refuses it (a sandboxed page). The ticket is worth more than the query.
            }
            resolved.writeHash(url.slice(end));
        }),
    };
}
/** Leaves for the hub's sign-in. The way back is kept in this tab. */
export function goSignIn(game, options, env, assign) {
    const location = env.location ?? window.location;
    const session = env.session ?? browserKeyValue('session');
    const base = (env.hubUrl ?? '/hub/').replace(/\/$/, '');
    const record = {
        state: bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32))),
        search: options.search ?? location.search,
        hash: dropHashParams(options.hash ?? location.hash, RESERVED_HASH_KEYS),
        at: (env.now ?? Date.now)(),
    };
    try {
        if (isPageOnly(session))
            throw new Error('sessionStorage is blocked');
        session.setItem(signInKey(game), JSON.stringify(record));
    }
    catch {
        // Without the record the way back cannot be checked: enter through the plaza instead.
        assign(`${base}/#from=${game}`);
        return;
    }
    assign(`${base}/#signin=${game}&state=${record.state}`);
}
