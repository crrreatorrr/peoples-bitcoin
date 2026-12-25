import { HubSdkError } from './errors';
/** What each goal sends, and the item it gives. A game names the goal and cannot get the data wrong. */
export const GOALS = {
    'hpos10i.emeralds_complete': { data: { count: 8, godMode: false }, itemId: 'hpos_speed_trail' },
    'nobu.kennel_complete': { data: { all: true }, itemId: 'pet_kennel_pup' },
    'sproto.gauntlet_complete': { data: { complete: true, godMode: false }, itemId: 'duel_warlock_robe' },
    'openworld.boss_defeated': { data: { boss: 'scrapjaw', godMode: false }, itemId: 'pet_scrapjaw' },
    'arcade.campaign_complete': { data: { complete: true }, itemId: 'arc_the_remote' },
};
/** What each SDK has sent in this page load, by player and goal. */
const goalSends = new WeakMap();
const itemIds = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === 'string' && id !== '') : []);
/** Did the request fail before the hub decided? The hub may still have done the work. */
const undecided = (error) => !(error instanceof HubSdkError) || error.retryable;
/**
 * Tells the hub that the player reached `goal`, and resolves with the item ids this call granted.
 * `facts` is what else the game knows about it. With `godMode` in it, nothing is sent: that run does not
 * count, and a later one without it still can. No rule reads the rest today; a stricter one could.
 * Never throws. Call it when the goal is reached, and after `init` when the save shows it was reached
 * before: it sends nothing when `init.items` has the item, without a session, or a second time in one
 * page load. Only a send that got no answer may go out again.
 */
export async function reportGoal(sdk, init, goal, facts = {}) {
    let send;
    try {
        const rule = Object.prototype.hasOwnProperty.call(GOALS, goal) ? GOALS[goal] : undefined;
        if (!rule || facts.godMode || init.items?.includes(rule.itemId))
            return [];
        const sends = goalSends.get(sdk) ?? new Map();
        goalSends.set(sdk, sends);
        const id = `${init.playerId}\n${goal}`;
        // A new key per page load: an answer kept from before the hub had the rule would say "nothing" for good.
        send = sends.get(id) ?? { key: `goal:${goal}:${crypto.randomUUID()}`, open: true };
        sends.set(id, send);
        if (!send.open)
            return [];
        send.open = false;
        return itemIds((await sdk.reportEvent(goal, { ...facts, ...rule.data }, send.key)).granted_items);
    }
    catch (error) {
        if (send)
            send.open = undecided(error);
        // A Ticket cap refuses the Tickets of an event, not its item.
        return error instanceof HubSdkError ? itemIds(error.details?.granted_items) : [];
    }
}
/**
 * How `target` uses this item now, or null: it has no use there, or it is a perk and the player is in
 * `competitive` play (ranked, PvP, a time trial, or any run that posts a score).
 */
export function usableHere(def, target, competitive) {
    const use = def?.uses[target];
    return use && !(competitive && use.kind === 'perk') ? use : null;
}
/** "You earned Racing Stripes. Use it in …", with every place where the item can be used. */
export function earnedText(def, targetNames) {
    const places = Object.entries(targetNames).filter(([target]) => def.uses[target]).map(([, name]) => name);
    const last = places.pop();
    if (!last)
        return `You earned ${def.name}.`;
    return `You earned ${def.name}. Use it in ${places.length ? `${places.join(', ')} and ` : ''}${last}.`;
}
/** The hub did answer: not now. */
const NOT_NOW = ['too_soon', 'rate_limited', 'maintenance'];
/** The line for a reward that `rewardWaits(error)` says is kept. `name` is what the player earned, such as "Marina Anchor". */
export function waitingText(name, error) {
    const code = error?.code;
    if (code === 'session_closed')
        return `Your ${name} is saved. Sign in to receive it.`;
    return `${NOT_NOW.includes(code) ? '' : 'The hub did not answer. '}Your ${name} is saved and will be sent again.`;
}
/** The words for an item in a game's own menu, and for a list that is not there yet. `failed`: only when there is no last copy to show. */
export const ITEM_TEXT = Object.freeze({
    worn: 'Worn',
    owned: 'Owned',
    locked: 'Locked',
    loading: 'Loading your items…',
    failed: 'Your items could not be loaded.',
});
/** What `equipItem` refuses with: the `reason` of an answer, or the `code` of an error. The plaza uses the same words, except for the end of the session: there a reload helps. */
const REFUSED = {
    not_owned: 'That item is not on this account, so nothing changed.',
    bad_slot: 'That item cannot be worn there, so nothing changed.',
    stale_seq: 'This was changed on another screen. Here is what is saved now.',
    no_session: 'You are not connected to the hub, so nothing changed.',
    session_closed: 'Your hub session has ended, so nothing changed. Sign in again.',
    unsupported: 'The hub does not have items yet, so nothing changed.',
    rate_limited: 'That was too many changes at once, so this one was not saved. Wait a minute.',
};
/**
 * The line for what `equipItem` answered or rejected with, or an empty text when the change is saved. Anything it does
 * not know, a lost connection above all, reads as "no answer": the hub may have saved the change.
 */
export function equipText(result) {
    const { ok, reason, code } = (result ?? {});
    if (ok === true)
        return '';
    const why = String(reason ?? code);
    return Object.prototype.hasOwnProperty.call(REFUSED, why) ? REFUSED[why] : 'The hub did not answer, so this change may not be saved.';
}
/** The items each SDK need not announce any more, by player: owned when the game started, or announced since. */
const known = new WeakMap();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/**
 * Calls `show` once for each item the player has just earned in this game. The game draws the message.
 *
 * - After a finished match, call it without `granted`: the hub's server grants the item, which can be after the
 *   page has the result. It asks the hub 2 and 6 seconds later. It does nothing for guests: they win nothing in a match.
 * - After `reportGoal`, pass what that resolved with. It asks at once, for these items only. This works also when
 *   `init` could not read the profile.
 * - After `init`, pass `init.newItems ?? []`: what a waiting reward has just brought. The call after a match leaves those out.
 *
 * What comes with a Relic is not announced, only the Relic. It does nothing offline, without a session, or on a hub without `items.v1`, and never rejects because of the hub.
 */
export async function announceEarned(sdk, init, show, granted) {
    // Every account has the starters: an empty list says that the hub could not read what is owned, so after a match
    // an old item would look new. What a goal has just granted is new in any case.
    if (granted ? !granted.length : !init.items?.length || init.account?.guest !== false)
        return;
    const players = known.get(sdk) ?? new Map();
    known.set(sdk, players);
    const old = players.get(init.playerId) ?? new Set();
    players.set(init.playerId, old);
    const { items: had = [], newItems = [] } = init;
    // `init.items` leaves Relics out; the inventory has them.
    for (const id of [...had.filter((item) => !newItems.includes(item)), ...init.relics, ...(init.otherRelics ?? [])])
        old.add(id);
    let ended = false;
    const off = sdk.onSessionState?.((state) => {
        if (state.status !== 'live')
            ended = true;
    });
    /** The session ended, or another player has signed in, which `redeemTicket` does without an end: what the hub answers now is not about this one. */
    const over = () => ended || (sdk.getSession !== undefined && sdk.getSession()?.playerId !== init.playerId);
    try {
        let waited = 0;
        for (const at of granted ? [0, 4_000] : [2_000, 6_000]) {
            await pause(at - waited);
            waited = at;
            // Only a hub with items grants one, and `getInventory` reads the features when `init` could not.
            if (over() || (!granted && !sdk.supports?.('items.v1')))
                return;
            const inventory = await sdk.getInventory?.().catch(() => null);
            if (over())
                return;
            if (!inventory)
                continue;
            const { defs, items, targetNames, worn } = inventory;
            const fromHere = (def) => (granted ? granted.includes(def.id) : def.sourceGame === worn.game?.target && !newItems.includes(def.id));
            for (const { id, from } of items) {
                const def = defs.get(id);
                if (!def || !fromHere(def) || old.has(id))
                    continue;
                old.add(id);
                if (from !== 'derived')
                    show({ def, text: earnedText(def, targetNames) });
            }
            // Nothing is left to win here.
            if (![...defs.values()].some((def) => def.status === 'live' && fromHere(def) && !old.has(def.id)))
                return;
        }
    }
    finally {
        off?.();
    }
}
const LOOK_ID = /^[a-z0-9_]{1,48}$/;
/** Slot to item id. Anything else on the wire is dropped. */
export function readLook(value) {
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return out;
    for (const [slot, id] of Object.entries(value)) {
        if (LOOK_ID.test(slot) && typeof id === 'string' && LOOK_ID.test(id))
            out[slot] = id;
    }
    return out;
}
const emptyRow = (target) => ({ target, slots: {}, seq: 0, updatedAt: 0 });
/** What `getInventory` answers without a hub session. */
export function noSessionInventory() {
    return { catalogVersion: '', defs: new Map(), targetNames: {}, matureOk: false, items: [], worn: { hub: emptyRow('hub'), game: null }, shown: {} };
}
/** What `equipItem` answers without a hub session. */
export function noSessionEquip(input) {
    return { ok: false, v: 1, ...emptyRow(input.target), reason: 'no_session' };
}
/** A read waits at most this long for the changes under way. */
const READ_WAIT_MS = 5_000;
/** `inventory.get` and `loadout.equip`. Keeps the catalog, so it is sent once per version. */
export function createInventoryClient(options) {
    let version = '';
    let defs = new Map();
    let targetNames = {};
    /** Counts `forget`, so nothing of one account reaches the next. */
    let visit = 0;
    /** The newest row of each target that an answer has brought, and the last `seq` sent: a change must be newer than both. */
    const stored = new Map();
    const sentLast = new Map();
    /** The session these two are about. */
    let holder = null;
    /** Hub clock minus this page's clock. Null: not known. The hub refuses a `seq` that is old, or a day ahead. */
    let skew = null;
    /** Changes go out one after the other: sent together, the older one could arrive last and be refused. */
    let queue = Promise.resolve();
    const sessionNow = () => options.session?.() ?? null;
    /**
     * Holds the player who makes a call. What waits asks again before it sends, in the same step: the session can
     * change without `forget`. Without a session the answer is yes, because the call itself then says what is wrong,
     * unless another player has called since.
     */
    function caller() {
        const mine = visit;
        const asked = sessionNow();
        if (asked !== null && asked !== holder) {
            stored.clear();
            sentLast.clear();
            holder = asked;
        }
        return () => {
            const now = sessionNow();
            return mine === visit && (now === null ? asked === null || asked === holder : now === asked);
        };
    }
    const overForThem = () => new HubSdkError('no_session', 'The session of this call is over');
    const copy = ({ target, slots, seq, updatedAt }) => ({ target, slots: { ...slots }, seq, updatedAt });
    function note(row) {
        if (!row || !Number.isSafeInteger(row.seq) || row.seq < (stored.get(row.target)?.seq ?? 0))
            return;
        stored.set(row.target, copy(row));
    }
    /**
     * Puts the rows that are known to be newer into an answer, and what they change about the look. In a game this
     * can only be the game's own row: the look there also depends on the plaza's, which only the hub works out.
     * A newer row leaves out an 18+ item that the hub hides (§2.5). It is from after the answer, so that counts.
     */
    function upToDate(answer) {
        const { hub, game, games } = answer.worn;
        const own = game ?? hub;
        const renewed = (row) => {
            const known = stored.get(row.target);
            return known && known.seq > row.seq ? copy(known) : row;
        };
        const { slots } = renewed(own);
        const shown = { ...answer.shown };
        for (const slot of Object.keys({ ...own.slots, ...slots })) {
            const itemId = slots[slot];
            if (itemId === own.slots[slot])
                continue;
            if (itemId)
                shown[slot] = itemId;
            else
                delete shown[slot];
        }
        const worn = game ? { hub, game: renewed(game) } : { hub: renewed(hub), game };
        if (games) {
            const added = [...stored.values()].filter(({ target, seq }) => target !== 'hub' && seq > 0 && !games.some((row) => row.target === target));
            worn.games = [...games.map(renewed), ...added.map(copy)];
        }
        return { ...answer, worn, shown };
    }
    async function ask(known) {
        const answer = await options.call('inventory.get', known ? { v: 1, catalogVersion: known } : { v: 1 });
        if (typeof answer.serverTime === 'number')
            skew = answer.serverTime - options.now();
        if (Array.isArray(answer.catalog)) {
            version = answer.catalogVersion;
            defs = new Map(answer.catalog.map((def) => [def.id, def]));
            targetNames = answer.targetNames ?? {};
        }
        return answer;
    }
    /** One read. A change reads like this too, from inside the queue. */
    async function read(same) {
        let answer = await ask(version);
        // The hub left the catalog out for a version this page does not hold: ask for all of it.
        if (answer.catalogVersion !== version) {
            if (!same())
                throw overForThem();
            answer = await ask('');
        }
        // Another session answers its own reads: these items are not that player's.
        if (!same())
            throw overForThem();
        for (const row of [answer.worn.hub, answer.worn.game, ...(answer.worn.games ?? [])])
            note(row);
        return { catalogVersion: version, defs, targetNames, matureOk: answer.matureOk === true, items: answer.items, worn: answer.worn, shown: readLook(answer.shown) };
    }
    /**
     * Waits for the changes under way and asks the hub once. A change that begins meanwhile may be missing from the
     * answer, so its own answer is waited for too: it has the whole new row.
     */
    async function get() {
        const same = caller();
        let timer;
        const enough = new Promise((done) => { timer = setTimeout(done, READ_WAIT_MS); });
        /** Every change puts a new promise into `queue`: the same one afterwards says that none began meanwhile. */
        const quiet = async () => {
            let changes;
            do {
                changes = queue;
                await Promise.race([changes, enough]);
            } while (changes !== queue);
            if (!same())
                throw overForThem();
        };
        try {
            await quiet();
            const answer = await read(same);
            await quiet();
            return upToDate(answer);
        }
        finally {
            clearTimeout(timer);
        }
    }
    return {
        get,
        equip({ target, slot, itemId }) {
            const same = caller();
            const sent = queue.then(async () => {
                // This page's clock can be days off, so the hub says the time first. Without an answer, this clock has to do.
                if (same() && skew === null)
                    await read(same).catch(() => undefined);
                if (!same())
                    throw overForThem();
                const seq = Math.max(stored.get(target)?.seq ?? 0, sentLast.get(target) ?? 0, Math.floor(options.now() + (skew ?? 0)) - 1) + 1;
                // Before the answer: it can get lost, and the next change must still be newer. Not from this page's own
                // clock: one that is days ahead would spoil every later change.
                if (skew !== null)
                    sentLast.set(target, seq);
                try {
                    const answer = await options.call('loadout.equip', { v: 1, target, slot, itemId, seq });
                    // A 200 with nothing in it does not say whether the change is saved.
                    if (typeof answer.ok !== 'boolean')
                        throw new HubSdkError('rpc_failed', 'The hub sent an empty answer', 502);
                    if (same())
                        note(answer);
                    return answer;
                }
                catch (error) {
                    // The `seq` is too far ahead. Keep neither it nor the time it came from.
                    if (same() && error instanceof HubSdkError && error.code === 'bad_json') {
                        sentLast.delete(target);
                        skew = null;
                    }
                    throw error;
                }
            });
            queue = sent.catch(() => undefined);
            return sent;
        },
        mayHide: (itemId) => defs.get(itemId)?.mature !== false,
        forget() {
            visit += 1;
            stored.clear();
            sentLast.clear();
            queue = Promise.resolve();
        },
    };
}
