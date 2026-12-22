/**
 * A short note on devices with only a touch screen: taps play the game, but the camera and the
 * right-click menus need a mouse and keyboard or a controller (owner, 2026-12-21: no touch
 * controls yet). It blocks nothing, goes away for good when dismissed, and hides as soon as a
 * mouse, a keyboard or a controller is used.
 */
import './touchNotice.css';

export const TOUCH_NOTICE =
  "Best with a mouse and keyboard or a controller. Taps work, but you can't turn the camera or open right-click menus.";
const STORE_KEY = 'pb.touchnotice';

/** Touch screen, no mouse or trackpad, and no controller already connected. */
function touchOnly(): boolean {
  if (!window.matchMedia('(any-pointer: coarse)').matches) return false;
  if (window.matchMedia('(any-pointer: fine)').matches) return false;
  try {
    return ![...(navigator.getGamepads?.() ?? [])].some((pad) => pad?.connected);
  } catch {
    return true; // controllers are blocked on this page
  }
}

function dismissed(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) === '1';
  } catch {
    return false;
  }
}

export function showTouchNotice(): void {
  if (!touchOnly() || dismissed()) return;
  const el = document.createElement('div');
  el.className = 'touch-notice';
  el.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = TOUCH_NOTICE;
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.textContent = 'OK';
  el.append(text, ok);

  const hide = () => {
    el.remove();
    window.removeEventListener('pointermove', onPointer, true);
    window.removeEventListener('pointerdown', onPointer, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('gamepadconnected', hide);
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') hide();
  };
  const onKey = (e: KeyboardEvent) => {
    // The on-screen keyboard types into a text field; keys anywhere else are a real keyboard.
    const at = e.target as { tagName?: string } | null;
    if (at?.tagName !== 'INPUT' && at?.tagName !== 'TEXTAREA') hide();
  };
  ok.addEventListener('click', () => {
    hide();
    try {
      localStorage.setItem(STORE_KEY, '1');
    } catch {
      // Storage is blocked: the note comes back on the next visit.
    }
  });
  window.addEventListener('pointermove', onPointer, true);
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('gamepadconnected', hide);
  document.body.append(el);
}
