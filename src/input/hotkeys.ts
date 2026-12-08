/**
 * What a key press does in the game window (the window-level keydown handler in main.ts).
 * Pure, so the rules can be tested without a DOM: main.ts gathers the context, calls
 * `routeKey`, and carries out the answer.
 */
import { TAB_OF_ACTION, type KeyAction } from './bindings';

/** Where keyboard focus is: nowhere special, the chat line, or another text field or select. */
export type KeyFocus = 'game' | 'chat' | 'field';

export interface KeyContext {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** The action bound to this key in Controller settings, if any. */
  bound: KeyAction | null;
  focus: KeyFocus;
  dialogue: {
    open: boolean;
    /** Options on a "Select an Option" menu (0 for a line of text). */
    options: number;
    /** A line is showing that Space or Enter continues. */
    canContinue: boolean;
    /** The dialogue closed a moment ago (an option or a last line was just picked). */
    justClosed: boolean;
  };
  /** Esc also closed a right-click or quick-chat menu (they close themselves first). */
  menuClosed: boolean;
}

export type KeyRoute =
  | { do: 'tab'; tab: string }
  /** Close windows; with nothing to close, open the game menu. */
  | { do: 'escape' }
  | { do: 'choose'; index: number }
  | { do: 'continue' }
  /** Focus the chat line (the key is then typed there). */
  | { do: 'chat' }
  /** Keep the key from the page and do nothing (a stray digit over a dialogue). */
  | { do: 'swallow' }
  | { do: 'none' };

export function routeKey(c: KeyContext): KeyRoute {
  const typing = c.focus !== 'game';
  const tab = c.bound ? TAB_OF_ACTION[c.bound] : undefined;
  // Tab keys (F-keys by default, as in OSRS) work from a text field too, letters don't.
  if (tab && !(typing && c.key.length === 1)) return { do: 'tab', tab };
  // The chat line handles its own keys; another field keeps every key but Esc.
  if (c.focus === 'chat') return { do: 'none' };
  if (c.focus === 'field' && c.key !== 'Escape') return { do: 'none' };
  // A menu that Esc just closed is all this press closes: the window under it stays open.
  if (c.key === 'Escape') return c.menuClosed ? { do: 'none' } : { do: 'escape' };
  const digit = /^[0-9]$/.test(c.key);
  const index = Number(c.key) - 1;
  if (digit && c.dialogue.open && index >= 0 && index < Math.min(c.dialogue.options, 5))
    return { do: 'choose', index };
  if (c.bound === 'continue' && c.dialogue.open) return { do: 'continue' };
  // A digit over a dialogue (or just after one closed) never starts a chat message.
  if (digit && (c.dialogue.open || c.dialogue.justClosed)) return { do: 'swallow' };
  if (c.key === 'Enter' && c.dialogue.canContinue) return { do: 'continue' };
  if (c.key === 'Enter') return { do: 'chat' };
  // A rebound camera or run key (Keyboard handles it): it doesn't start a chat message.
  if (c.bound) return { do: 'none' };
  if (c.key.length === 1 && !c.ctrlKey && !c.metaKey && !c.altKey) return { do: 'chat' };
  return { do: 'none' };
}

/** A focused element that takes typed keys: a text field, a select or editable content. */
export function isEditable(el: Element | null): boolean {
  if (!el || typeof HTMLElement === 'undefined' || !(el instanceof HTMLElement)) return false;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    el.isContentEditable
  );
}
