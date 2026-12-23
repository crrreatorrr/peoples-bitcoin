/**
 * The first time a player uses a finger, a short note names the four gestures. It shows once per
 * browser, taps fall through it to the game, and it goes with OK or when a mouse takes over. The
 * same list is in Controller settings (controlsScreen.ts).
 */
import '../ui/touch.css';
import { isTouch, onTouchMode } from '../input/touchMode';

export const TOUCH_HINT =
  'Tap to walk or act. Drag to turn the view. Pinch to zoom. Hold for more options.';
const STORE_KEY = 'pb.touchhint';

function seen(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Shows the note now, or at the first touch of a player who starts with a mouse. */
export function showTouchHint(): void {
  if (seen()) return;
  if (isTouch()) return show();
  const stop = onTouchMode(() => {
    stop();
    show();
  });
}

function show(): void {
  try {
    localStorage.setItem(STORE_KEY, '1');
  } catch {
    // Storage is blocked: the note comes back on the next visit.
  }
  const el = document.createElement('div');
  el.className = 'touch-hint';
  el.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = TOUCH_HINT;
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.textContent = 'OK';
  el.append(text, ok);
  const hide = () => {
    stop();
    el.remove();
  };
  const stop = onTouchMode(hide);
  ok.addEventListener('click', hide);
  document.body.append(el);
}
