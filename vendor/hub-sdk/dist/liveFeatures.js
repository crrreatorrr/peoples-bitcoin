import { HubSdkError } from './errors';
import { readFeatures } from './features';
import { createInventoryClient, noSessionEquip, noSessionInventory, readLook } from './inventory';
const NONE = { status: 'none' };
/** A page that becomes visible asks the hub at most this often. */
const LOOK_AGAIN_MS = 60_000;
const SERVER_REASONS = { expired: 'expired', superseded: 'superseded', signed_out: 'signed_out', closed: 'closed' };
function readAccount(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return undefined;
    const { name, guest, matureOk } = value;
    return { name: typeof name === 'string' && name ? name : null, guest: guest === true, matureOk: matureOk === true };
}
export function createLiveFeatures(link) {
    /** Null: not known, because the profile has not been read. */
    let features = null;
    let account;
    let worn;
    let state = NONE;
    let leaseTimer = null;
    let request = null;
    /** Counts `init` calls. */
    let visit = 0;
    /**
     * The visit and its session. Whoever waits compares it afterwards: another player may have signed in on this
     * page, and until their `init` is through, the session before is still the active one.
     */
    const here = () => `${visit} ${link.sid()}`;
    /** When the hub was last asked, on this page's clock. */
    let askedAt = 0;
    /** Did the last answer say anything about the session? The hub leaves it out when it could not read it. */
    let told = false;
    let watching = false;
    /** `init` calls that are not through. */
    let unfinished = 0;
    /** What was known before them. A second one that begins before the first has learned anything adds nothing to it. */
    let kept = null;
    /** Counts the profiles that were asked for and the looks that were confirmed, so each answer has its place among them. */
    let moment = 0;
    /** The newest look of its own that a player has got confirmed here. */
    let dressed = null;
    const wearerNow = () => JSON.stringify(link.wearer());
    const listeners = new Set();
    const inventory = createInventoryClient({ call: (id, body) => link.call(id, body), now: () => link.resolved.now(), session: () => link.sid() });
    /** False when a listener has moved on: it called `exit()` or `init`, and what would follow is no longer true. */
    function setState(next) {
        if (JSON.stringify(next) === JSON.stringify(state))
            return true;
        state = next;
        for (const listener of [...listeners]) {
            try {
                listener({ ...state });
            }
            catch (error) {
                console.warn('hub-sdk: a session-state listener failed', error);
            }
        }
        return state === next;
    }
    function clearLease() {
        if (leaseTimer !== null)
            clearTimeout(leaseTimer);
        leaseTimer = null;
    }
    function end(reason, savesContinue) {
        clearLease();
        // Saves have stopped and nothing is kept for the player: the session was over before this page had it.
        setState({ status: 'ended', reason, savesContinue, ...(!savesContinue && !link.lost() ? { atLoad: true } : {}) });
    }
    /** At the 6 hour limit: ask the hub. Offline, the clock alone is enough to say it. */
    function watchLease(leaseUntil) {
        clearLease();
        if (typeof setTimeout !== 'function')
            return;
        leaseTimer = setTimeout(() => {
            leaseTimer = null;
            if (!link.active())
                return;
            const asked = here();
            void ask().catch(() => {
                // Unless the refresh was refused meanwhile: that is a sign-out, and it is already said.
                if (asked === here() && link.active() && state.status !== 'ended')
                    end('expired', true);
            });
        }, Math.max(0, leaseUntil - link.resolved.now()) + 1000);
        leaseTimer.unref?.();
    }
    function readSession(value, serverTime) {
        const row = value && typeof value === 'object' ? value : null;
        told = typeof row?.state === 'string';
        if (!row) {
            // Nothing new: an ending stays an ending.
            if (state.status === 'none')
                setState({ status: 'live' });
            return;
        }
        const reason = typeof row.state === 'string' ? SERVER_REASONS[row.state] : undefined;
        if (reason === 'signed_out') {
            link.signedOut();
            end(reason, false);
            return;
        }
        if (reason) {
            end(reason, true);
            return;
        }
        if (typeof row.leaseUntil !== 'number' || typeof serverTime !== 'number') {
            setState({ status: 'live' });
            return;
        }
        // The two clocks may differ by minutes: only the time left is taken from the hub.
        const left = row.leaseUntil - serverTime;
        // A new estimate within a second of the old one is the same limit, not a change to report.
        const until = link.resolved.now() + left;
        const known = state.status === 'live' ? state.leaseUntil : undefined;
        const leaseUntil = known !== undefined && Math.abs(known - until) < 1000 ? known : until;
        if (setState({ status: 'live', leaseUntil }))
            watchLease(leaseUntil);
    }
    const asking = () => (moment += 1);
    /**
     * `look` with the player's own row in it. A slot the row does not name may show what is worn in the plaza. Or it is an
     * 18+ item that the hub hides since the look was sent: only the hub knows, so then the look is not known.
     */
    function withRow(look, slots) {
        if (Object.entries(look).some(([slot, itemId]) => !(slot in slots) && inventory.mayHide(itemId)))
            return undefined;
        const out = { ...look };
        for (const [slot, itemId] of Object.entries(slots)) {
            if (itemId)
                out[slot] = itemId;
            else
                delete out[slot];
        }
        return out;
    }
    /** The hub has confirmed what `wearer` wears here: also in what an `init` without an answer puts back. */
    function dress(wearer, { slots, seq }) {
        if (dressed?.wearer === wearer && seq < dressed.seq)
            return;
        dressed = { wearer, slots: { ...slots }, seq, at: asking() };
        if (worn && wearer === wearerNow())
            worn = withRow(worn, slots);
        if (kept?.worn && wearer === kept.wearer)
            kept.worn = withRow(kept.worn, slots);
    }
    function read(profile, since) {
        const body = profile;
        askedAt = link.resolved.now();
        features = readFeatures(body.features);
        if (body.account !== undefined)
            account = readAccount(body.account);
        // Left out when the hub could not read it: what it said before still counts.
        if (body.worn !== undefined) {
            worn = readLook(body.worn);
            if (dressed && dressed.at > since && dressed.wearer === wearerNow())
                worn = withRow(worn, dressed.slots);
        }
        readSession(body.session, body.serverTime);
    }
    /** Reads the profile again. One request at a time for each session: another player's answer is of no use. */
    function ask() {
        const asked = here();
        if (request?.of === asked)
            return request.answer;
        askedAt = link.resolved.now();
        const since = asking();
        const answer = link
            .call('profile.get', {})
            .then((profile) => {
            if (asked === here() && link.active())
                read(profile, since);
        })
            .finally(() => {
            if (request?.answer === answer)
                request = null;
        });
        request = { of: asked, answer };
        return answer;
    }
    const explains = () => features?.includes('identity.v1') === true;
    function look() {
        if (!link.active() || (features !== null && !explains()))
            return;
        void ask().catch(() => undefined);
    }
    /** Back from another tab, or the phone woke up: the session may have ended meanwhile. */
    function onVisible() {
        if (document.visibilityState === 'visible' && Math.abs(link.resolved.now() - askedAt) >= LOOK_AGAIN_MS)
            look();
    }
    function watchPage(on) {
        if (on === watching || typeof document === 'undefined' || typeof document.addEventListener !== 'function')
            return;
        watching = on;
        if (on)
            document.addEventListener('visibilitychange', onVisible);
        else
            document.removeEventListener('visibilitychange', onVisible);
    }
    function endClosed() {
        if (link.active() && state.status !== 'ended')
            end('closed', true);
    }
    async function explain() {
        if (features !== null && !explains())
            return false;
        const asked = here();
        told = false;
        await ask().catch(() => undefined);
        // Without an answer about the session, the refusal itself says that it is over.
        if (!told && explains() && asked === here())
            endClosed();
        return explains();
    }
    /**
     * Sends a call that needs `feature`. When `init` could not read the profile, it is read first. Another player
     * may sign in meanwhile, and the call is not theirs: so it goes out in the same step as the last check.
     */
    async function need(feature, send) {
        const asked = here();
        const mine = visit;
        if (features === null)
            await ask();
        // The answer said that the player signed out. That is not another player's visit.
        if (mine === visit && !link.active())
            return link.call('profile.get', {});
        if (asked !== here())
            throw new HubSdkError('no_session', 'The session of this call is over');
        if (!features?.includes(feature))
            throw new HubSdkError('unsupported', `This hub does not have ${feature}`);
        return send();
    }
    /**
     * Refuses what belongs to an account while another player's session is on its way. The game still shows the player
     * before, and the answer would be about the other one, or change something of theirs.
     */
    function noArrival() {
        if (link.arriving())
            throw link.over();
    }
    const members = {
        supports: (feature) => link.active() && features !== null && features.includes(feature),
        async rpc(id, body = {}) {
            const asked = here();
            const since = asking();
            const answer = await link.call(id, body);
            if (id === 'profile.get' && answer && typeof answer === 'object' && asked === here() && link.active())
                read(answer, since);
            return answer;
        },
        sessionState: () => ({ ...state }),
        onSessionState(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        async setMatureOk(ok) {
            if (!link.active())
                throw new HubSdkError('no_session', 'There is no hub session');
            noArrival();
            const asked = here();
            const answer = await need('identity.v1', () => link.call('account.mature_set', { ok }));
            const matureOk = answer.matureOk === true;
            if (account && asked === here())
                account = { ...account, matureOk };
            return { matureOk };
        },
        async importStatus() {
            if (!link.active() || !link.verified() || link.arriving())
                return null;
            try {
                const answer = await need('import.v1', () => (!account || account.guest ? null : link.call('account.import_get', {})));
                if (typeof answer?.name !== 'string' || !answer.name)
                    return null;
                return { decision: answer.decision === 'imported' ? 'imported' : null, accountName: answer.name };
            }
            catch {
                // Cannot tell: the game does not ask, and a later visit can.
                return null;
            }
        },
        async recordImport(decision) {
            if (!link.active())
                throw new HubSdkError('no_session', 'There is no hub session');
            noArrival();
            await need('import.v1', () => link.call('account.import_decide', { decision }));
        },
        async getInventory() {
            // Empty is the answer without a session. When the login ends in the middle of a visit it would read as "you
            // own nothing", so the call goes on and rejects with `session_closed`, as a save does.
            if (!link.active() && !link.lost())
                return noSessionInventory();
            noArrival();
            return need('items.v1', () => inventory.get());
        },
        async equipItem(input) {
            if (!link.active() && !link.lost())
                return noSessionEquip(input);
            noArrival();
            const sid = link.sid();
            const wearer = link.wearer();
            let answer = null;
            try {
                return (answer = await need('items.v1', () => inventory.equip(input)));
            }
            finally {
                if (wearer && answer?.target === wearer.game && answer.slots) {
                    // The stored row, also when `ok` is false.
                    dress(JSON.stringify(wearer), answer);
                }
                else {
                    // The hub may have saved it: an `init` that gets no answer must not show the look from before this.
                    if (sid === link.sid())
                        worn = undefined;
                    if (kept)
                        kept.worn = undefined;
                }
            }
        },
    };
    /** The page has a session. When `init` got no answer about it, and it is the one from before, all that was known stays. */
    function opened() {
        if (state.status === 'none' && kept?.sid === link.sid()) {
            features ??= kept.features;
            account ??= kept.account;
            worn ??= kept.worn;
            const { state: was } = kept;
            if (!setState(was))
                return;
            if (was.status === 'live' && was.leaseUntil)
                watchLease(was.leaseUntil);
        }
        if (state.status === 'none' && !setState({ status: 'live' }))
            return;
        watchPage(true);
    }
    function stillEnded() {
        if (state.status !== 'none')
            return;
        const was = kept?.state;
        // With its reason, and with `atLoad`. A session that still saved is another matter: that one is gone only now.
        if (was?.status === 'ended' && !was.savesContinue)
            setState(was);
        else
            end('signed_out', false);
    }
    function forget() {
        request = null;
        askedAt = 0;
        features = null;
        account = undefined;
        worn = undefined;
        inventory.forget();
        clearLease();
        setState(NONE);
    }
    return {
        members,
        begin() {
            visit += 1;
            const same = unfinished > 0 && state.status === 'none' && kept?.sid === link.sid();
            if (!same)
                kept = { sid: link.sid(), wearer: wearerNow(), state, features, account, worn };
            unfinished += 1;
            forget();
            const mine = visit;
            return () => {
                unfinished -= 1;
                // The new ticket was refused or got no answer: the page keeps what it had. Not when a newer `init` is on its way.
                if (mine === visit) {
                    if (link.active())
                        opened();
                    else if (link.ended())
                        stillEnded();
                }
                if (!unfinished)
                    kept = null;
            };
        },
        forget,
        asking,
        read,
        decorate(result) {
            if (features?.length)
                result.features = [...features];
            if (account)
                result.account = { ...account };
            if (worn)
                result.worn = { ...worn };
            return result;
        },
        opened,
        end,
        stillEnded,
        look,
        async closed() {
            // An older hub is not asked, so the state is right as soon as the call has failed.
            if (features !== null && !explains())
                return endClosed();
            const asked = here();
            if (!(await explain()) && asked === here())
                endClosed();
        },
        explain,
        isOver: () => state.status === 'ended',
        stop() {
            visit += 1;
            kept = null;
            clearLease();
            watchPage(false);
            setState(NONE);
        },
    };
}
