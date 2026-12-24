// Friends, presence, parties and party travel (0.17.0): docs/contracts/social-travel.md.
import { HUB_FEATURES } from './features';
import { asUnsupported, createFriends, isMissing, missing } from './realtime/friends';
export { isMissing };
const BEAT_MS = 45_000;
/** How long, and how often, a page asks for its party's room. */
const ARRIVAL_GIVE_UP_MS = 30_000;
const ARRIVAL_RETRY_MS = 2_000;
/** A page without parties in its list asks for this long: three tries when each fails at once. */
const ARRIVAL_UNLISTED_MS = 6_000;
/** The hub only answers these after it has found the player's seat. */
const SEATED = ['version_mismatch', 'room_failed', 'game_unavailable'];
/** A game keeps a player's last match for a few seconds after they leave it. */
const LAST_MATCH_MS = 20_000;
const JOIN_RETRY_MS = 2_000;
/** A party's room waits this long for its players. */
const JOIN_LIMIT_MS = 60_000;
/** The connection was lost on the way, or the hub is busy. The seat is still there. */
const JOIN_AGAIN = ['rt_disconnected', 'rt_timeout', 'rt_connect_failed', 'rt_closed', 'timeout', 'rate_limited', undefined];
/** The party hears how it went. The player does not wait for that. */
const REPORT_WAIT_MS = 2_000;
const PARTY_CHANGED = 1101;
const PARTY_INVITE = 1102;
const PARTY_TRAVEL = 1103;
/** The hub's own code, then Nakama's: a direct message, a request, an accept, a removal. */
const FRIENDS_CHANGED = [1104, -1, -2, -3, -9];
const realTimers = {
    now: () => Date.now(),
    set: (run, ms) => setTimeout(run, ms),
    clear: (timer) => clearTimeout(timer),
};
/** The code of a refusal. A room's refusal arrives as `match_rejected:<reason>`. Never text from anywhere else. */
function codeOf(error) {
    const code = error?.code;
    const plain = typeof code === 'string' ? code.replace(/^match_rejected:/, '') : '';
    return /^[a-z0-9_]{1,40}$/.test(plain) ? plain : 'failed';
}
/**
 * The session or login of this page is over. A plain HTTP 401 does not say that: the access token is too old, and
 * its renewal can fail for a reason that passes.
 */
const isOver = (error) => ['session_closed', 'unauthorized', 'no_session'].includes(codeOf(error));
function listeners() {
    const all = new Set();
    return {
        on(listener) {
            all.add(listener);
            return () => {
                all.delete(listener);
            };
        },
        tell(value) {
            for (const listener of [...all]) {
                try {
                    listener(value);
                }
                catch (error) {
                    console.warn('hub-sdk: a social listener failed', error);
                }
            }
        },
    };
}
/** A push has the sender's id in `from` and their name next to it. `party.get` has both in one object. */
function readInvite(content) {
    const { inviteId, partyId, from, name, size, expiresAt } = (content ?? {});
    if (typeof inviteId !== 'string' || typeof partyId !== 'string' || typeof from !== 'string')
        return null;
    if (typeof size !== 'number' || typeof expiresAt !== 'number')
        return null;
    return { inviteId, partyId, from: { userId: from, name: typeof name === 'string' ? name : '' }, size, expiresAt };
}
/** Whether a page's own list has parties, for `runPartyArrival`. Rejects while nobody can read the list. */
const listsParties = new WeakMap();
/** Friends and parties over any RPC function: the plaza's own client, or a game's `HubSdk.rpc`. */
export function createSocial(options) {
    const timers = options.timers ?? realTimers;
    const partyChanged = listeners();
    const invited = listeners();
    const inviteGone = listeners();
    const friendsChanged = listeners();
    /**
     * What the hub had at some time on this page. From then on the hub itself is asked: the page's list may have been
     * read again in a moment in which the hub could not read the switch, and such a list has no friends in it.
     */
    const met = new Set();
    async function listed(feature) {
        if (!options.supports || met.has(feature))
            return true;
        // The hub itself may have answered meanwhile.
        if (!(await options.supports(feature)))
            return met.has(feature);
        met.add(feature);
        return true;
    }
    async function ask(id, body) {
        try {
            return await options.rpc(id, body);
        }
        catch (error) {
            throw asUnsupported(error);
        }
    }
    async function call(feature, id, body) {
        if (!(await listed(feature)))
            throw missing(feature);
        const answer = await ask(id, body);
        met.add(feature);
        return answer;
    }
    // --- The party ---
    let current = null;
    let asked = 0;
    /** The newest request whose answer was taken. */
    let taken = 0;
    /** Takes a party out of an answer. A request sent earlier may be answered later, so its news can be old. */
    function take(party, request) {
        if (party && current?.partyId === party.partyId) {
            if (party.rev < current.rev)
                return;
        }
        else if (request < taken) {
            // Two answers crossed, and only one of them is still true: ask once more.
            if (party || current)
                void readSoon();
            return;
        }
        taken = Math.max(taken, request);
        if (JSON.stringify(party) === JSON.stringify(current))
            return;
        current = party;
        partyChanged.tell(party);
    }
    async function askParty(id, body) {
        const request = ++asked;
        const answer = await call('party.v1', id, body);
        const party = answer.party ?? null;
        take(party, request);
        return { ...answer, party };
    }
    const set = async (body) => {
        await askParty('party.set', body);
    };
    // --- Invites ---
    const seen = new Set();
    /** The invites that are open, as far as this page knows. */
    const open = new Set();
    function noteInvite(invite, tell) {
        // One that is over never opens again: an older answer can still have it.
        if (seen.has(invite.inviteId))
            return;
        seen.add(invite.inviteId);
        open.add(invite.inviteId);
        if (tell)
            invited.tell(invite);
    }
    function dropInvite(inviteId) {
        if (open.delete(inviteId))
            inviteGone.tell(inviteId);
    }
    async function read(tellInvites) {
        // One that is pushed while this request is on its way may be missing in the answer, and is open.
        const before = [...open];
        const { party, invites = [] } = await askParty('party.get', {});
        for (const id of before)
            if (!invites.some((invite) => invite.inviteId === id))
                dropInvite(id);
        for (const invite of invites)
            noteInvite(invite, tellInvites);
        return { party, invites };
    }
    let reading = false;
    let readAgain = false;
    /** Reads the party after a push. Several at once are one read, and one more when news came meanwhile. */
    async function readSoon() {
        readAgain = true;
        if (reading)
            return;
        reading = true;
        while (readAgain) {
            readAgain = false;
            // A missed read is made up for by the next beat.
            await read(true).catch(() => undefined);
        }
        reading = false;
    }
    function hear({ code, content }) {
        if (FRIENDS_CHANGED.includes(code))
            friendsChanged.tell();
        else if (code === PARTY_TRAVEL)
            void readSoon();
        else if (code === PARTY_CHANGED) {
            const { partyId, rev } = (content ?? {});
            if (current?.partyId !== partyId || typeof rev !== 'number' || rev > current.rev)
                void readSoon();
        }
        else if (code === PARTY_INVITE) {
            const invite = readInvite(content);
            if (invite)
                noteInvite(invite, true);
            else
                void readSoon();
        }
    }
    let deafen = null;
    function listen() {
        deafen ??= options.realtime?.onNotification(hear) ?? null;
    }
    listen();
    // --- The heartbeat ---
    let shard;
    let every = BEAT_MS;
    let requests = null;
    /** The heartbeat that counts, or 0 when stopped. An answer for an earlier one is dropped. */
    let run = 0;
    let runs = 0;
    let timer = null;
    let nextAt = 0;
    /** It was started, and ended because this hub does not seem to have friends. */
    let unlisted = false;
    async function beat() {
        const mine = run;
        const had = met.has('friends.v1');
        if (timer !== null)
            timers.clear(timer);
        timer = null;
        nextAt = timers.now() + every;
        const request = ++asked;
        try {
            const answer = await call('friends.v1', 'social.beat', shard === undefined ? {} : { shard });
            if (run !== mine)
                return;
            if (typeof answer.nextMs === 'number' && answer.nextMs >= 1000)
                every = answer.nextMs;
            take(answer.party ?? null, request);
            if ((answer.invites ?? 0) !== open.size)
                void readSoon();
            const before = requests ?? 0;
            requests = answer.requests ?? 0;
            if (requests !== before)
                friendsChanged.tell();
        }
        catch (error) {
            if (run !== mine)
                return;
            // A hub that never had friends on this page is older, or does not list them.
            unlisted = isMissing(error) && !had;
            if (isOver(error) || unlisted)
                return halt();
        }
        if (run !== mine)
            return;
        nextAt = timers.now() + every;
        timer = timers.set(() => void beat(), every);
        // In a test or a script, a waiting heartbeat must not keep the process alive.
        timer?.unref?.();
    }
    function begin() {
        unlisted = false;
        if (!run && typeof document !== 'undefined')
            document.addEventListener('visibilitychange', onVisible);
        run = ++runs;
        void beat();
    }
    /** A phone stops the timers of a hidden page: beat as soon as it is back. One that still waits for its answer counts no more. */
    function onVisible() {
        if (!run || document.visibilityState !== 'visible' || timers.now() < nextAt)
            return;
        run = ++runs;
        void beat();
    }
    function halt() {
        if (!run)
            return;
        run = 0;
        if (timer !== null)
            timers.clear(timer);
        timer = null;
        if (typeof document !== 'undefined')
            document.removeEventListener('visibilitychange', onVisible);
    }
    // --- Friends ---
    const rest = createFriends((id, body) => call('friends.v1', id, body));
    const changing = async (change) => {
        const answer = await change;
        friendsChanged.tell();
        return answer;
    };
    const social = {
        friends: {
            list: (state) => rest.list(state),
            add: (target) => changing(rest.add(target)),
            remove: (userId) => changing(rest.remove(userId)),
            unblock: (userId) => changing(rest.unblock(userId)),
            async block(userId) {
                await changing(rest.block(userId));
                // A block can end a shared party.
                if (current)
                    await readSoon();
            },
        },
        party: {
            get current() {
                return current;
            },
            get: async () => (await read(true)).party,
            invites: async () => (await read(false)).invites,
            async invite(userId) {
                await call('party.v1', 'party.invite', { userId });
                // The first invite makes the party.
                if (!current)
                    await readSoon();
            },
            async respond(inviteId, accept) {
                try {
                    const { party } = await askParty('party.respond', { inviteId, accept });
                    dropInvite(inviteId);
                    return party;
                }
                catch (error) {
                    if (codeOf(error) === 'invite_invalid') {
                        dropInvite(inviteId);
                        // A newer one from the same person may have taken its place, and its push was lost.
                        void readSoon();
                    }
                    throw error;
                }
            },
            join: async (friendId) => (await askParty('party.join', { friendId })).party,
            async leave() {
                const request = ++asked;
                await call('party.v1', 'party.leave', {});
                take(null, request);
            },
            kick: (userId) => set({ kick: userId }),
            lead: (userId) => set({ leader: userId }),
            setOpen: (open) => set({ open }),
            travel: async (game, opts) => (await askParty('party.travel', { game, ...opts })).party,
            async cancelTravel() {
                await askParty('party.travel', { cancel: true });
            },
            async stay(travelId) {
                await call('party.v1', 'party.stay', { travelId });
                await readSoon();
            },
        },
        prefs: () => call('friends.v1', 'social.prefs', {}),
        setPrefs: (patch) => call('friends.v1', 'social.prefs', { set: patch }),
        async report(input) {
            await call('friends.v1', 'social.report', input);
        },
        async arrival(versions) {
            try {
                // The hub is asked even when this page's list has no parties. The list may be from a moment in which the hub
                // could not read the switch, and the others are waiting for a player who came with them.
                const answer = await ask('party.arrival', versions ? { versions } : {});
                // Parties are only there with friends. The report and the heartbeat that follow must go out too.
                met.add('party.v1').add('friends.v1');
                if (unlisted)
                    begin();
                return answer.arrival ?? null;
            }
            catch (error) {
                if (isMissing(error) || (codeOf(error) === 'unsupported' && !(await listed('party.v1'))))
                    return null;
                throw error;
            }
        },
        async arrived(travelId, result) {
            await call('party.v1', 'party.arrived', { travelId, ...result });
        },
        start(opts) {
            shard = opts?.shard;
            listen();
            begin();
        },
        stop() {
            halt();
            unlisted = false;
            deafen?.();
            deafen = null;
        },
        onParty: partyChanged.on,
        onInvite: invited.on,
        onInviteGone: inviteGone.on,
        onFriends: (cb) => friendsChanged.on(() => cb()),
    };
    listsParties.set(social, () => listed('party.v1'));
    return social;
}
/** For game pages, after `init()`. Null without a hub session, or on an SDK from before 0.17.0. */
export function socialFromSdk(sdk, options = {}) {
    if (!sdk.rpc || !sdk.getSession?.())
        return null;
    let second = null;
    return createSocial({
        ...options,
        rpc: (id, body) => sdk.rpc(id, body),
        async supports(feature) {
            if (HUB_FEATURES.some((name) => sdk.supports?.(name)))
                return sdk.supports?.(feature) === true;
            // No feature at all: an older hub, or `init` could not read the profile. One more read tells.
            second ??= sdk.rpc('profile.get');
            try {
                await second;
            }
            catch (error) {
                second = null;
                throw error;
            }
            return sdk.supports?.(feature) === true;
        },
    });
}
/** The work's own end, or `late` after `ms`. Nothing stops the work itself. */
function within(work, ms, late, timers) {
    return new Promise((done, fail) => {
        const timer = timers.set(() => done(late), Math.max(0, ms));
        const end = () => timers.clear(timer);
        work.then((value) => { end(); done(value); }, (error) => { end(); fail(error); });
    });
}
/**
 * Brings a player who came with a party into its room. Call it after `init()`, at every page load.
 * Never throws, and always ends: `none` as soon as the hub says that there is no trip, or does not have parties.
 * It asks for a room for up to 30 s and tries to get into it for up to 60 s, also after a lost connection or while
 * the hub cannot answer. Without parties in the page's list it gives up within 6 s, with `none`, unless an answer
 * has shown that there is a trip. Unless the result is `joined`, show the game's normal menu: the session is
 * still open.
 */
export async function runPartyArrival(social, adapter, timers = realTimers) {
    const giveUpAt = timers.now() + ARRIVAL_GIVE_UP_MS;
    const unlistedUntil = timers.now() + ARRIVAL_UNLISTED_MS;
    const left = () => giveUpAt - timers.now();
    const wait = (ms) => new Promise((done) => void timers.set(done, ms));
    const failed = (code) => ({ result: 'failed', code });
    /** If this is lost, the seat stays `entered`, which harms nothing. */
    const report = (travelId, result) => within(social.arrived(travelId, result).catch(() => undefined), REPORT_WAIT_MS, undefined, timers);
    let travelId = null;
    let seated = false;
    /**
     * Nothing speaks for a trip: no refusal has shown one, and the page's list has no parties. An answer that names a
     * trip puts them in the list. False while nobody can tell: nothing waits for the list.
     */
    const noTrip = async () => {
        const lists = listsParties.get(social);
        if (seated || !lists)
            return false;
        return !(await within(lists().catch(() => true), 0, true, timers));
    };
    for (;;) {
        let again = ARRIVAL_RETRY_MS;
        try {
            const asking = social.arrival(adapter.versions);
            let arrival = 'late';
            const soon = unlistedUntil - timers.now();
            if (!seated && soon > 0) {
                arrival = await within(asking, soon, 'late', timers);
                if (arrival === 'late' && (await noTrip()))
                    return { result: 'none' };
            }
            if (arrival === 'late')
                arrival = await within(asking, left(), 'late', timers);
            if (!arrival)
                return { result: 'none' };
            if (arrival !== 'late') {
                if (arrival.state === 'solo')
                    return { result: 'solo' };
                if (arrival.state === 'ended')
                    return failed(arrival.code ?? 'room_ended');
                travelId = arrival.travelId;
                if (arrival.state === 'ready' && arrival.matchId) {
                    const code = await joinRoom(arrival);
                    if (code === null) {
                        await report(travelId, { ok: true });
                        return { result: 'joined' };
                    }
                    // The room ended before this page was in it. The hub opens another one, or says that the trip is over.
                    if (code !== 'match_ended' && code !== 'match_not_found') {
                        await report(travelId, { ok: false, code });
                        return failed(code);
                    }
                }
                else
                    again = arrival.retryMs ?? ARRIVAL_RETRY_MS;
            }
        }
        catch (error) {
            const { code, retryable } = (error ?? {});
            // No code at all: the request got no answer. "unsupported": the hub's switch is off at this moment.
            const passes = typeof code !== 'string' || code === 'room_failed' || code === 'unsupported' || retryable === true;
            if (SEATED.includes(code))
                seated = true;
            if ((!passes || timers.now() + again >= unlistedUntil) && (await noTrip()))
                return { result: 'none' };
            if (!passes)
                return failed(codeOf(error));
        }
        if (left() > 0)
            await wait(Math.min(again, left()));
        if (left() > 0)
            continue;
        if (travelId)
            await report(travelId, { ok: false, code: 'room_failed' });
        return failed('room_failed');
    }
    /** Null: this page is in the room. Else why not. */
    async function joinRoom(arrival) {
        const joiningAt = timers.now();
        let busyAt = null;
        for (;;) {
            let code = 'timeout';
            let until = 0;
            try {
                const join = async () => {
                    await adapter.join(arrival);
                    return 'joined';
                };
                if (await within(join(), JOIN_LIMIT_MS - (timers.now() - joiningAt), 'late', timers) === 'joined')
                    return null;
            }
            catch (error) {
                code = codeOf(error);
                if (code === 'already_in_match')
                    until = (busyAt ??= timers.now()) + LAST_MATCH_MS;
                else if (JOIN_AGAIN.includes(error?.code))
                    until = joiningAt + JOIN_LIMIT_MS;
            }
            const next = timers.now() + JOIN_RETRY_MS;
            if (next > until || next >= joiningAt + JOIN_LIMIT_MS)
                return code;
            await wait(JOIN_RETRY_MS);
        }
    }
}
