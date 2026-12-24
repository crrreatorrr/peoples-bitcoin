import { guard, listen } from './dom';
const CHANGE = ['fullscreenchange', 'webkitfullscreenchange'];
const FAILURE = ['fullscreenerror', 'webkitfullscreenerror'];
const ANSWER_MS = 1000;
const page = () => globalThis.document;
function available(el = page()?.documentElement) {
    const doc = page();
    const enabled = doc?.fullscreenEnabled ?? doc?.webkitFullscreenEnabled ?? false;
    return enabled && typeof (el?.requestFullscreen ?? el?.webkitRequestFullscreen) === 'function';
}
function active() {
    const doc = page();
    return Boolean(doc?.fullscreenElement ?? doc?.webkitFullscreenElement);
}
/** Resolves at the next fullscreen event, or after a second without one. */
function nextAnswer() {
    return new Promise((resolve) => {
        const done = () => {
            clearTimeout(timer);
            for (const stop of stops)
                stop();
            resolve();
        };
        const stops = [...CHANGE, ...FAILURE].map((type) => listen(page(), type, done));
        const timer = setTimeout(done, ANSWER_MS);
    });
}
async function toggle(el = page()?.documentElement) {
    const doc = page();
    const leaving = active();
    if (!doc || !el || (!leaving && !available(el)))
        return 'unsupported';
    try {
        const answer = leaving
            ? (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc)
            : (el.requestFullscreen ?? el.webkitRequestFullscreen)?.call(el);
        await (answer ?? nextAnswer());
    }
    catch {
        return 'refused';
    }
    if (active() === leaving)
        return 'refused';
    return leaving ? 'left' : 'entered';
}
function onChange(cb) {
    let last = active();
    const check = () => {
        const on = active();
        if (on === last)
            return; // a browser with both names sends both events
        last = on;
        guard(() => cb(on));
    };
    const stops = CHANGE.map((type) => listen(page(), type, check));
    return () => stops.splice(0).forEach((stop) => stop());
}
/**
 * Fullscreen for a page or an element. Safari on a phone has none for elements, so `available()` is
 * false there: hide the button. `toggle` never throws, and works only inside a tap or a key press.
 */
export const fullscreen = { available: () => available(), active, toggle, onChange };
