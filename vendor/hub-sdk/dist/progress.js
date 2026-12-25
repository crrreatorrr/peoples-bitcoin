import { HubSdkError } from './errors';
import { conflictSave, encodeSave } from './save';
import { browserKeyValue } from './storage';
import { readTicketParam } from './ticket';
const MAX_RETRY_MS = 120_000;
function stable(value) {
    return JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : v);
}
/** Errors that a retry cannot fix. `session_closed`: the hub session ended mid-visit (0.13.0). */
function isFinal(error) {
    return error instanceof HubSdkError && (error.code === 'bad_save' || error.code === 'save_too_large' || error.code === 'session_closed');
}
/**
 * The SDK's refusal while the `init` that brings a player is still on its way (0.17.1): until it is through, the page is
 * the player's before. A store that a game has attached for the new player already waits for that moment.
 */
function stillArriving(error) {
    return error instanceof HubSdkError && error.details?.arriving === true;
}
/** How long a store waits before it asks such an `init` again. */
const ARRIVING_MS = 100;
/** Compare-and-set refusals a push merges and retries at once before it backs off. */
const CONFLICT_RETRIES = 3;
/**
 * One game's progress, owned by the device or by a hub account.
 *
 * Every copy (this tab, other tabs, the cloud) is combined with `model.merge`, so the
 * order of reads and writes never loses progress. Each write names the cloud version it was
 * merged with (0.13.0): when another device wrote in between, the server refuses it with the
 * newer copy, which is merged in and written again. On a server without compare-and-set two
 * devices writing at once can each miss the other's latest win, but the device that lost
 * still holds it locally and puts it back on its next push.
 */
export function createProgressStore(options) {
    const { key, model } = options;
    const storage = options.storage === undefined ? browserKeyValue('local') : options.storage;
    const pushDelay = options.pushDelayMs ?? 1500;
    const retryBase = options.retryDelayMs ?? 5000;
    const toCloud = (value) => model.toCloud ? model.toCloud(value) : value;
    const fromCloud = (data) => model.normalize(model.fromCloud ? model.fromCloud(data) : data);
    let owner = { kind: 'device' };
    let status = 'local';
    let persistent = !!storage;
    let cloud = null;
    let pushTimer = null;
    let retryTimer = null;
    let retryMs = retryBase;
    let pushing = null;
    /** Bumped on every owner change, so a push that outlives its account changes nothing. */
    let epoch = 0;
    /**
     * The SDK has refused something of this store because a player is on the way (`stillArriving`). From then on it needs their
     * session: without one the SDK would answer an empty save, and without `getSession` it could be somebody else's.
     */
    let awaited = false;
    /** Bumped on every local change, so a push clears the unsynced mark only if nothing changed meanwhile. */
    let revision = 0;
    /**
     * Version of the cloud save this copy last synced with: `''` for "there was none", undefined
     * when unknown (never synced, or a server without versions). Sent as `ifVersion`.
     */
    let cloudVersion;
    /** Body of the keepalive save still in flight, so exit() and `pagehide` do not send it twice. */
    let keepaliveBody = null;
    let offBeforeExit = null;
    /** Unsynced marks storage refused (full, blocked) or cannot hold (0.16.1): kept for the page. */
    const heldDirty = new Set();
    const listeners = new Set();
    const slotKey = (o) => o.kind === 'device' ? key : o.kind === 'account' ? `${key}@${o.playerId}` : null;
    const dirtyKey = (o) => (o.kind === 'account' ? `${key}@${o.playerId}:unsynced` : null);
    function readRaw(k) {
        if (!storage)
            return null;
        let raw;
        try {
            raw = storage.getItem(k);
        }
        catch {
            // Blocked storage: progress lasts for this visit only.
            persistent = false;
            return null;
        }
        try {
            return raw ? JSON.parse(raw) : null;
        }
        catch {
            return null;
        }
    }
    function readSlot(o) {
        const k = slotKey(o);
        let value = model.normalize(k ? readRaw(k) : null);
        if (o.kind === 'device' && storage && options.readLegacy) {
            try {
                value = model.merge(value, model.normalize(options.readLegacy(storage)));
            }
            catch {
                /* Unreadable legacy progress is skipped. */
            }
        }
        return value;
    }
    function writeSlot(o, value) {
        const k = slotKey(o);
        if (!k)
            return;
        try {
            if (!storage)
                throw new Error('no storage');
            storage.setItem(k, JSON.stringify(value));
            persistent = true;
        }
        catch {
            persistent = false;
        }
    }
    function setDirty(o, dirty) {
        const k = dirtyKey(o);
        if (!k)
            return;
        heldDirty.delete(k);
        try {
            if (!storage)
                throw new Error('no storage');
            if (dirty)
                storage.setItem(k, '1');
            else
                storage.removeItem(k);
        }
        catch {
            // Without the mark, the last save on exit was skipped. After a reload the next attach syncs anyway.
            if (dirty)
                heldDirty.add(k);
        }
    }
    function isDirty(o) {
        const k = dirtyKey(o);
        if (!k)
            return false;
        if (heldDirty.has(k))
            return true;
        try {
            return storage?.getItem(k) === '1';
        }
        catch {
            return false;
        }
    }
    let value = readSlot(owner);
    const emit = () => {
        for (const listener of listeners)
            listener();
    };
    function clearTimers() {
        if (pushTimer)
            clearTimeout(pushTimer);
        if (retryTimer)
            clearTimeout(retryTimer);
        pushTimer = null;
        retryTimer = null;
    }
    /**
     * `cloud` acts for whoever is signed in. After an `init` with another player's ticket that is not this store's
     * player any more, and until the game moves the store on, nothing of it may go to the new player's account.
     */
    function otherPlayer() {
        const now = cloud?.getSession?.()?.playerId;
        return owner.kind === 'account' && now !== owner.playerId && (now !== undefined || awaited);
    }
    function checkPlayer() {
        if (otherPlayer())
            throw new HubSdkError('session_closed', 'This page is not signed in as the player of this progress; it waits on the device for them');
    }
    /** The cloud copy of this store's player, as soon as the SDK acts for them. */
    async function readCloud(api, at) {
        for (;;) {
            checkPlayer();
            try {
                return await api.loadSave();
            }
            catch (error) {
                if (at !== epoch || !stillArriving(error))
                    throw error;
                awaited = true;
                await new Promise((resolve) => setTimeout(resolve, ARRIVING_MS));
                if (at !== epoch)
                    throw error;
            }
        }
    }
    function schedulePush(delay) {
        if (owner.kind !== 'account' || !cloud)
            return;
        if (pushTimer)
            clearTimeout(pushTimer);
        pushTimer = setTimeout(() => {
            pushTimer = null;
            void push();
        }, delay);
    }
    /**
     * Read the cloud copy, merge it with ours, store the result here and there. `force` pushes
     * even with nothing unsynced (attach: the cloud copy must be read once).
     */
    function push(force = false) {
        if (pushing) {
            // One push at a time; a later update (or a later attach) gets a fresh push after this one.
            return pushing.then(() => (owner.kind === 'account' && (force || isDirty(owner)) ? push(force) : undefined));
        }
        const o = owner;
        const api = cloud;
        const at = epoch;
        if (o.kind !== 'account' || !api?.loadSave || !api.writeSave)
            return Promise.resolve();
        status = 'syncing';
        emit();
        const startRevision = revision;
        pushing = (async () => {
            // First `pushing` is set, then anything may fail: otherwise this push would clear it too early, and everything
            // after it would wait for it for ever.
            await null;
            try {
                let remote = await readCloud(api, at);
                if (at !== epoch)
                    return;
                let fromRemote = false;
                for (let attempt = 0;; attempt += 1) {
                    const theirs = remote.data ? fromCloud(remote.data) : null;
                    const ours = model.merge(readSlot(o), value);
                    value = theirs ? model.merge(ours, theirs) : ours;
                    if (theirs && stable(value) !== stable(ours))
                        fromRemote = true;
                    writeSlot(o, value);
                    const body = toCloud(value);
                    encodeSave(body);
                    // The version this copy is based on: '' when there was no cloud save, undefined from a server without versions.
                    const base = remote.data ? remote.version : '';
                    cloudVersion = base;
                    // No cloud save and nothing earned, or the cloud already has it all: nothing to write.
                    if (stable(body) === stable(toCloud(theirs ?? model.empty())))
                        break;
                    try {
                        checkPlayer();
                        const saved = await api.writeSave(body, base === undefined ? undefined : { ifVersion: base });
                        if (at !== epoch)
                            return;
                        cloudVersion = saved?.data ? saved.version : undefined;
                        break;
                    }
                    catch (error) {
                        if (at !== epoch)
                            return;
                        // Another device wrote since the read: merge the copy that won and write again.
                        const current = conflictSave(error);
                        if (!current || attempt + 1 >= CONFLICT_RETRIES)
                            throw error;
                        remote = current;
                    }
                }
                if (fromRemote)
                    options.onRemote?.(value);
                if (revision === startRevision) {
                    setDirty(o, false);
                    status = 'synced';
                }
                else {
                    // Updated while this push was in flight: that update is not in the cloud yet (HUB-009).
                    // It stays unsynced; the push its update scheduled (or the next flush) sends it.
                    status = 'syncing';
                }
                retryMs = retryBase;
            }
            catch (error) {
                if (at !== epoch)
                    return;
                failed(error);
            }
            finally {
                pushing = null;
                if (at === epoch)
                    emit();
            }
        })();
        return pushing;
    }
    /** A cloud write failed: report it, and retry later unless a retry cannot fix it. */
    function failed(error) {
        options.onError?.(error);
        const arriving = stillArriving(error);
        awaited ||= arriving;
        if (isFinal(error) && (!arriving || otherPlayer())) {
            status = 'error';
            return;
        }
        status = 'offline';
        if (retryTimer)
            clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
            retryTimer = null;
            void push();
        }, retryMs);
        retryMs = Math.min(MAX_RETRY_MS, retryMs * 2);
    }
    function moveTo(next) {
        epoch += 1;
        awaited = false;
        cloudVersion = undefined;
        keepaliveBody = null;
        offBeforeExit?.();
        offBeforeExit = null;
        clearTimers();
        retryMs = retryBase;
        owner = next;
    }
    function flushKeepalive() {
        if (owner.kind !== 'account' || !cloud?.writeSave || !isDirty(owner) || otherPlayer())
            return false;
        if (pushTimer) {
            clearTimeout(pushTimer);
            pushTimer = null;
        }
        value = model.merge(value, readSlot(owner));
        const body = toCloud(value);
        let text;
        try {
            text = encodeSave(body);
        }
        catch (error) {
            options.onError?.(error);
            return false;
        }
        if (keepaliveBody === text)
            return true;
        keepaliveBody = text;
        const at = epoch;
        const base = cloudVersion;
        // The version this copy last synced with ('' when it saw no cloud save, also when it never
        // synced): a newer save from another device is refused, not overwritten (HUB-010).
        void cloud.writeSave(body, { keepalive: true, ifVersion: base ?? '' }).then((saved) => {
            if (at !== epoch)
                return;
            if (keepaliveBody === text)
                keepaliveBody = null;
            // The page lives on (back/forward cache): the next save is based on this one. A push that
            // finished meanwhile knows a newer version.
            if (saved?.version && cloudVersion === base)
                cloudVersion = saved.version;
        }, (error) => {
            if (at !== epoch) {
                options.onError?.(error);
                return;
            }
            if (keepaliveBody === text)
                keepaliveBody = null;
            failed(error);
            emit();
        });
        return true;
    }
    /** The account this device's progress was added to. It is never offered to another one. */
    const importedByKey = `${key}:imported-by`;
    /** Accounts that said this device's progress is not theirs. Known on this device only. */
    const notMineKey = `${key}:not-mine`;
    const heldNotMine = new Set();
    let warned = false;
    function readNotMine() {
        const list = readRaw(notMineKey);
        // The newest last: the stored list keeps the last 50.
        return [...(Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []), ...heldNotMine];
    }
    function writeMark(k, mark) {
        try {
            if (mark === null)
                storage?.removeItem(k);
            else
                storage?.setItem(k, JSON.stringify(mark));
        }
        catch {
            // Storage is full: the question comes back next visit.
        }
    }
    function importedBy() {
        const mark = readRaw(importedByKey);
        return typeof mark === 'string' ? mark : null;
    }
    /** `account` with `added` merged in, or null when the result is too big for a cloud save. */
    function mergeToFit(account, added) {
        const merged = model.merge(account, model.normalize(added));
        try {
            encodeSave(toCloud(merged));
            return merged;
        }
        catch (error) {
            options.onError?.(error);
            return null;
        }
    }
    /**
     * "Add it": the account with this device's progress goes to the cloud first, and into the copy kept here only
     * when the hub took it or may have taken it. After a refusal nothing is left that later saves would carry along.
     * `shown`: the device's copy that the question was about.
     */
    async function addDevice(rules, o, api, at, shown) {
        let remote = await api.loadSave();
        const takenBefore = importedBy();
        const hasAll = (account) => !rules.from(readSlot({ kind: 'device' }), account);
        /**
         * Nothing was added, so the mark goes back, unless the account has it all by now: another tab has added it.
         * `gone`: there is no device copy to compare with.
         */
        const refused = (gone = false) => {
            let keep = takenBefore !== null || importedBy() !== o.playerId;
            try {
                keep ||= !gone && hasAll(readSlot(o));
            }
            catch {
                // The game's own error, which it has heard about already.
            }
            if (!keep)
                writeMark(importedByKey, null);
            return 'failed';
        };
        try {
            for (let attempt = 0;; attempt += 1) {
                if (at !== epoch)
                    return refused();
                // Everything as it is now, not as it was when the question opened. Another account may have been quicker.
                const takenBy = importedBy();
                if (takenBy !== null && takenBy !== o.playerId)
                    return 'failed';
                const theirs = remote.data ? fromCloud(remote.data) : null;
                const ours = model.merge(value, readSlot(o));
                const account = theirs ? model.merge(ours, theirs) : ours;
                const device = readSlot({ kind: 'device' });
                const added = rules.from(device, account);
                // The device's copy is gone, or the browser does not hand it out: the one import is not used up for that.
                if (!added && takenBefore !== o.playerId && [model.empty(), model.normalize(null)].some((none) => stable(device) === stable(none)))
                    return refused(true);
                const next = added ? mergeToFit(account, added) : account;
                if (!next)
                    return refused();
                // The question was about more than the device has now, and the account would not get it: another tab has emptied
                // the copy. Nothing is added, and the next question is about what is there then.
                const shrunk = stable(device) !== stable(shown) && stable(model.merge(device, shown)) !== stable(device);
                if (shrunk && rules.from(shown, next))
                    return refused(true);
                const body = toCloud(next);
                const base = remote.data ? remote.version : '';
                const sent = revision;
                // Before the write: when the page closes now, no other account is offered what may already be in this one.
                writeMark(importedByKey, o.playerId);
                if (importedBy() !== o.playerId)
                    throw new Error('This browser cannot store whose progress this is');
                let version = base;
                let lost = null;
                try {
                    checkPlayer();
                    if (stable(body) !== stable(toCloud(theirs ?? model.empty()))) {
                        const saved = await api.writeSave(body, base === undefined ? undefined : { ifVersion: base });
                        version = saved?.data ? saved.version : undefined;
                    }
                }
                catch (error) {
                    const current = conflictSave(error);
                    if (current && attempt + 1 < CONFLICT_RETRIES) {
                        remote = current;
                        continue;
                    }
                    if (current || isFinal(error))
                        throw error;
                    lost = error;
                }
                // Again: another tab of this player that was refused may have taken it back.
                if (importedBy() === null)
                    writeMark(importedByKey, o.playerId);
                if (at !== epoch)
                    return 'pending';
                // The hub has it, or may have it: from here on an error in the game's own code is no refusal.
                try {
                    value = model.merge(model.merge(value, readSlot(o)), next);
                    writeSlot(o, value);
                    if (lost !== null) {
                        setDirty(o, true);
                        failed(lost);
                    }
                    else {
                        cloudVersion = version;
                        if (revision === sent) {
                            setDirty(o, false);
                            status = 'synced';
                        }
                        else {
                            status = 'syncing';
                        }
                    }
                    if (theirs && stable(account) !== stable(ours))
                        options.onRemote?.(value);
                    emit();
                    return status === 'synced' && hasAll(value) ? 'added' : 'pending';
                }
                catch (error) {
                    options.onError?.(error);
                    return 'pending';
                }
            }
        }
        catch (error) {
            options.onError?.(error);
            return refused();
        }
    }
    async function findImport() {
        const rules = options.import;
        if (!rules || !cloud?.importStatus || !cloud.recordImport)
            return null;
        // A listener of the game that throws at the end of a save is no reason not to ask.
        await pushing?.catch(() => undefined);
        const o = owner;
        const api = cloud;
        const at = epoch;
        // Only on top of what the cloud holds: otherwise the player would be asked about progress the account already has.
        if (o.kind !== 'account' || status !== 'synced')
            return null;
        const takenBy = importedBy();
        if ((takenBy !== null && takenBy !== o.playerId) || readNotMine().includes(o.playerId))
            return null;
        const device = readSlot({ kind: 'device' });
        const next = rules.from(device, value);
        if (next ? !mergeToFit(value, next) : takenBy !== o.playerId)
            return null;
        const hub = await api.importStatus();
        if (at !== epoch || otherPlayer() || !hub || hub.decision !== null)
            return null;
        if (!next) {
            // Added on an earlier visit that ended before the hub heard of it.
            await api.recordImport('imported');
            return null;
        }
        return {
            accountName: hub.accountName,
            summary: rules.summary?.(device, value) ?? [],
            async accept() {
                // Between two saves, never during one.
                while (pushing)
                    await pushing.catch(() => undefined);
                if (at !== epoch)
                    return 'failed';
                const adding = addDevice(rules, o, api, at, device)
                    .catch((error) => {
                    options.onError?.(error);
                    return 'failed';
                })
                    .finally(() => {
                    pushing = null;
                });
                pushing = adding.then(() => undefined);
                const result = await adding;
                if (result !== 'added')
                    return result;
                try {
                    // Told to the hub only once the cloud holds all of it. Until then the next visit finishes the job.
                    if (at !== epoch || otherPlayer())
                        return 'pending';
                    await api.recordImport('imported');
                    return 'imported';
                }
                catch (error) {
                    options.onError?.(error);
                    return 'pending';
                }
            },
            async decline() {
                heldNotMine.add(o.playerId);
                writeMark(notMineKey, [...new Set(readNotMine())].slice(-50));
            },
        };
    }
    const store = {
        get: () => value,
        owner: () => owner,
        sync: () => status,
        persistent: () => persistent,
        update(advance) {
            if (owner.kind !== 'pending')
                value = model.merge(value, readSlot(owner));
            value = model.merge(value, model.normalize(advance(value)));
            revision += 1;
            writeSlot(owner, value);
            if (owner.kind === 'account') {
                setDirty(owner, true);
                schedulePush(pushDelay);
            }
            emit();
            return value;
        },
        refresh() {
            if (owner.kind === 'pending')
                return;
            value = model.merge(value, readSlot(owner));
            emit();
        },
        watches(changed) {
            return changed === null || changed === slotKey(owner);
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        hold() {
            if (owner.kind === 'pending')
                return;
            moveTo({ kind: 'pending' });
            cloud = null;
            value = model.empty();
            status = 'local';
            emit();
        },
        async attach(api, playerId) {
            if (!playerId)
                throw new HubSdkError('bad_player', 'attach needs a player id');
            const earned = owner.kind === 'pending' ? value : null;
            const next = { kind: 'account', playerId };
            moveTo(next);
            cloud = api;
            if (options.import && !warned && (!api.importStatus || !api.recordImport)) {
                warned = true;
                console.warn('hub-sdk: the import question never appears: attach() got an object without importStatus and recordImport. Pass the SDK itself, or add both to the wrapper.');
            }
            offBeforeExit = api.onBeforeExit?.(() => void flushKeepalive()) ?? null;
            value = readSlot(next);
            if (earned) {
                value = model.merge(value, earned);
                writeSlot(next, value);
                setDirty(next, true);
            }
            status = 'local';
            emit();
            // Forced: even behind a push still in flight for an earlier attach, this one reads the cloud (HUB-015).
            await push(true);
        },
        release() {
            if (owner.kind === 'device')
                return;
            const earned = owner.kind === 'pending' ? value : null;
            moveTo({ kind: 'device' });
            cloud = null;
            value = readSlot(owner);
            if (earned) {
                value = model.merge(value, earned);
                writeSlot(owner, value);
            }
            status = 'local';
            emit();
        },
        flushKeepalive,
        flush() {
            if (owner.kind !== 'account' || !cloud)
                return Promise.resolve();
            if (pushTimer) {
                clearTimeout(pushTimer);
                pushTimer = null;
            }
            return push();
        },
        async importOffer() {
            try {
                return await findImport();
            }
            catch (error) {
                options.onError?.(error);
                return null;
            }
        },
    };
    return store;
}
/**
 * True when this page load is starting or resuming a hub visit for `game`: a portal ticket
 * in the URL fragment, or a live session from earlier in this tab. Games call
 * `store.hold()` when it is true, before `init` resolves, so a moment of play before the
 * account is known never lands in the device copy.
 *
 * Call `beginHubVisit` first, always (0.17.0). This function says yes to any ticket in the address, also to one that
 * `beginHubVisit` refuses and removes: the store would then hold for a visit that never starts.
 */
export function hubVisitStarting(game, hash, session) {
    const fragment = hash ?? (typeof location !== 'undefined' ? location.hash : '');
    if (readTicketParam(fragment))
        return true;
    try {
        const store = session ?? browserKeyValue('session');
        return store.getItem(`hub:${game}:session`) !== null;
    }
    catch {
        return false;
    }
}
