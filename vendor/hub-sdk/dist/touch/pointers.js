import { guard, listen } from './dom';
/**
 * Follows every finger that lands on `el` until it ends, even when it slides off the element.
 * The element needs `touch-action: none` in CSS, or the browser takes the finger to scroll.
 */
export function trackPointers(el, opts) {
    const doc = el.ownerDocument;
    const win = doc.defaultView ?? window;
    /** Every finger we follow, including one whose `down` is still running. */
    const contacts = new Map();
    const fingers = new Map();
    const holdsCapture = (id) => {
        try {
            return el.hasPointerCapture(id);
        }
        catch {
            return false;
        }
    };
    const capture = (id) => {
        try {
            el.setPointerCapture(id);
        }
        catch {
            // The browser no longer knows this finger. If it does lift later, the window listeners see it.
        }
    };
    const place = (c, e) => {
        const box = el.getBoundingClientRect();
        c.x = e.clientX - box.left;
        c.y = e.clientY - box.top;
        c.dx = e.clientX - c.clientX;
        c.dy = e.clientY - c.clientY;
        c.clientX = e.clientX;
        c.clientY = e.clientY;
    };
    /** The contact has already left both maps, so the callback may call anything here. */
    const deliverEnd = (c, why) => {
        c.ended = why;
        if (!c.accepted)
            return; // `down` is still running; onDown delivers this when it returns
        if (why !== 'up')
            c.dx = c.dy = 0;
        guard(() => opts.end(c, why));
    };
    const finish = (c, why) => {
        contacts.delete(c.id);
        fingers.delete(c.id);
        deliverEnd(c, why);
    };
    const finishAll = (why) => {
        const all = [...contacts.values()];
        contacts.clear();
        fingers.clear();
        for (const c of all)
            deliverEnd(c, why);
    };
    /** iOS Safari can drop a finger without any event, and its capture goes with it. We find out when
     *  the next finger lands, anywhere on the page. */
    const finishVanished = (e) => {
        for (const c of [...contacts.values()]) {
            if (contacts.get(c.id) !== c)
                continue; // ended by a callback in this loop
            if (c.id === e.pointerId || !holdsCapture(c.id))
                finish(c, 'lost');
        }
    };
    const onDown = (e) => {
        if (e.button !== 0 || (e.pointerType === 'mouse' && !opts.mouse))
            return;
        const c = {
            id: e.pointerId,
            type: e.pointerType === 'mouse' || e.pointerType === 'pen' ? e.pointerType : 'touch',
            startX: 0, startY: 0, x: 0, y: 0, dx: 0, dy: 0,
            clientX: e.clientX, clientY: e.clientY,
            accepted: false, ended: null,
        };
        place(c, e);
        c.startX = c.x;
        c.startY = c.y;
        contacts.set(c.id, c);
        const accepted = guard(() => opts.down(c, e) !== false); // a `down` that throws refuses the finger
        if (!accepted) {
            if (contacts.get(c.id) === c)
                contacts.delete(c.id);
            return;
        }
        c.accepted = true;
        if (c.ended)
            return deliverEnd(c, c.ended);
        fingers.set(c.id, c);
        // Only now: taking the capture of a refused finger would steal it from a button inside `el`.
        capture(c.id);
    };
    const onMove = (e) => {
        const c = contacts.get(e.pointerId);
        if (!c?.accepted)
            return;
        place(c, e);
        // While another mouse button is held, letting go of the main one arrives as a move.
        if (c.type === 'mouse' && !(e.buttons & 1))
            return finish(c, 'up');
        guard(() => opts.move?.(c, e));
    };
    const onUp = (e) => {
        const c = contacts.get(e.pointerId);
        if (!c)
            return;
        place(c, e);
        finish(c, 'up');
    };
    // A cancelled pointer can report 0,0, so the finger keeps its last real position.
    const onCancel = (e) => {
        const c = contacts.get(e.pointerId);
        if (c)
            finish(c, 'cancel');
    };
    const onLost = (e) => {
        const c = contacts.get(e.pointerId);
        // A touch starts out captured by the child it landed on. That child losing it to us is not an end.
        if (c && !holdsCapture(c.id))
            finish(c, 'lost');
    };
    const onHidden = () => {
        if (doc.visibilityState === 'hidden')
            finishAll('hidden');
    };
    const onRotate = () => finishAll('cancel');
    // On the window, because a removed element gets no events: its lostpointercapture goes to the document.
    const early = { capture: true };
    const stops = [
        listen(win, 'pointerdown', finishVanished, early),
        listen(el, 'pointerdown', onDown),
        listen(win, 'pointermove', onMove, early),
        listen(win, 'pointerup', onUp, early),
        listen(win, 'pointercancel', onCancel, early),
        listen(win, 'lostpointercapture', onLost, early),
        listen(win, 'blur', () => finishAll('blur')),
        listen(win, 'pagehide', () => finishAll('hidden')),
        listen(doc, 'visibilitychange', onHidden),
        listen(win, 'orientationchange', onRotate),
        listen(win.screen?.orientation, 'change', onRotate),
    ];
    return {
        fingers,
        // The browser's capture stays until the finger lifts. Without it, the lift could press whatever
        // the game just put under the finger.
        releaseAll: () => finishAll('stopped'),
        dispose() {
            for (const stop of stops.splice(0))
                stop();
            finishAll('stopped');
        },
    };
}
