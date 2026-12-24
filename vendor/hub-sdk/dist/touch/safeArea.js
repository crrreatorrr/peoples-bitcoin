import { guard, listen } from './dom';
const SIDES = ['top', 'right', 'bottom', 'left'];
/** iOS can still report the old values when it announces a rotation, so they are read again. */
const SETTLE_MS = 300;
/** All zeros unless the page's viewport meta tag has `viewport-fit=cover`. */
export function safeAreaInsets(doc = globalThis.document) {
    const insets = { top: 0, right: 0, bottom: 0, left: 0 };
    const parent = doc?.body ?? doc?.documentElement;
    if (!doc || !parent)
        return insets;
    // Scripts can't read env() directly, so an element wears the values as padding.
    const probe = doc.createElement('div');
    probe.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;${SIDES.map((side) => `padding-${side}:env(safe-area-inset-${side},0px)!important`).join(';')}`;
    parent.appendChild(probe);
    try {
        const style = doc.defaultView?.getComputedStyle(probe);
        for (const side of SIDES)
            insets[side] = Number.parseFloat(style?.getPropertyValue(`padding-${side}`) ?? '') || 0;
    }
    finally {
        probe.remove();
    }
    return insets;
}
/** Calls back when the insets change, as on rotation. Read the first values with safeAreaInsets. */
export function onSafeAreaChange(cb, win = globalThis.window) {
    if (!win)
        return () => undefined;
    let last = safeAreaInsets(win.document);
    let timer;
    const check = () => {
        const now = safeAreaInsets(win.document);
        if (SIDES.every((side) => now[side] === last[side]))
            return;
        last = now;
        guard(() => cb({ ...now }));
    };
    const onChange = () => {
        clearTimeout(timer);
        timer = setTimeout(check, SETTLE_MS);
        check();
    };
    const stops = [
        listen(win, 'resize', onChange),
        // Turning a phone from one landscape to the other swaps left and right without a resize.
        listen(win, 'orientationchange', onChange),
        listen(win.screen?.orientation, 'change', onChange),
        () => clearTimeout(timer),
    ];
    return () => stops.splice(0).forEach((stop) => stop());
}
