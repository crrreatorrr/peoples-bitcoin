/** The game window's key routing (src/input/hotkeys.ts, used by main.ts). */
import { describe, expect, it } from 'vitest';
import { defaultKeys, actionForKey } from '../src/input/bindings';
import { routeKey, type KeyContext } from '../src/input/hotkeys';

const keys = defaultKeys();
const NO_DIALOGUE = { open: false, options: 0, canContinue: false, justClosed: false };
const OPTIONS_3 = { open: true, options: 3, canContinue: false, justClosed: false };
const LINE = { open: true, options: 0, canContinue: true, justClosed: false };

function press(key: string, over: Partial<KeyContext> = {}): ReturnType<typeof routeKey> {
  return routeKey({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    bound: actionForKey(keys, key),
    focus: 'game',
    dialogue: NO_DIALOGUE,
    menuClosed: false,
    ...over,
  });
}

describe('number keys over a dialogue (PB-009)', () => {
  it('pick an option that exists', () => {
    expect(press('2', { dialogue: OPTIONS_3 })).toEqual({ do: 'choose', index: 1 });
  });

  it('a number with no option does not start a chat message', () => {
    expect(press('9', { dialogue: OPTIONS_3 })).toEqual({ do: 'swallow' });
    expect(press('0', { dialogue: OPTIONS_3 })).toEqual({ do: 'swallow' });
    expect(press('4', { dialogue: OPTIONS_3 })).toEqual({ do: 'swallow' });
  });

  it('a second press after the menu became a line, or just closed, does not start chat', () => {
    expect(press('1', { dialogue: LINE })).toEqual({ do: 'swallow' });
    expect(press('1', { dialogue: { ...NO_DIALOGUE, justClosed: true } })).toEqual({
      do: 'swallow',
    });
  });

  it('Space still continues a line', () => {
    expect(press(' ', { dialogue: LINE })).toEqual({ do: 'continue' });
  });

  it('with no dialogue, a number starts a chat message as before', () => {
    expect(press('7')).toEqual({ do: 'chat' });
    expect(press('a')).toEqual({ do: 'chat' });
  });
});

describe('keys typed into other fields (PB-009)', () => {
  it('a Settings number field or select keeps its keys', () => {
    for (const key of ['7', 'a', ' ', 'Enter', 'Backspace'])
      expect(press(key, { focus: 'field' })).toEqual({ do: 'none' });
  });

  it('F-keys still switch tabs from a field; Esc still closes windows', () => {
    expect(press('F1', { focus: 'field' })).toEqual({ do: 'tab', tab: 'combat' });
    expect(press('Escape', { focus: 'field' })).toEqual({ do: 'escape' });
  });

  it('the chat line handles its own keys', () => {
    expect(press('7', { focus: 'chat', dialogue: OPTIONS_3 })).toEqual({ do: 'none' });
    expect(press('F1', { focus: 'chat' })).toEqual({ do: 'tab', tab: 'combat' });
  });
});

describe('Esc over a right-click menu (PB-013)', () => {
  it('closes only the menu, not the window under it', () => {
    expect(press('Escape', { menuClosed: true })).toEqual({ do: 'none' });
    expect(press('Escape', { menuClosed: true, focus: 'field' })).toEqual({ do: 'none' });
  });

  it('with no menu open, Esc closes windows', () => {
    expect(press('Escape')).toEqual({ do: 'escape' });
  });
});
