/** Private messages to names with a space, like the fallback "Citizen 1234" (PB-008). */
import { describe, expect, it } from 'vitest';
import { parsePm, pmCommandFor } from '../src/ui/pmCommand';

describe('the /m line', () => {
  it('a one-word name works as before', () => {
    expect(parsePm('/m Alice hi there')).toEqual({ to: 'Alice', text: 'hi there' });
    expect(parsePm('/w alice hi')).toEqual({ to: 'alice', text: 'hi' });
    expect(parsePm('/PM Alice  hi ')).toEqual({ to: 'Alice', text: 'hi' });
  });

  it('a quoted name can hold spaces', () => {
    expect(parsePm('/m "Citizen 1234" hi there')).toEqual({ to: 'Citizen 1234', text: 'hi there' });
  });

  it('an unquoted spaced name matches the longest known name', () => {
    const known = ['Bot', 'Bot 1', 'Citizen 1234'];
    expect(parsePm('/m Bot 1 hello', known)).toEqual({ to: 'Bot 1', text: 'hello' });
    expect(parsePm('/m citizen 1234 hello you', known)).toEqual({
      to: 'Citizen 1234',
      text: 'hello you',
    });
    expect(parsePm('/m Bot hello', known)).toEqual({ to: 'Bot', text: 'hello' });
    // "Bot 12" is not "Bot 1" followed by text.
    expect(parsePm('/m Bot 12 hi', known)).toEqual({ to: 'Bot', text: '12 hi' });
  });

  it('is not a PM without a name and a message', () => {
    expect(parsePm('/m Alice')).toBeNull();
    expect(parsePm('/m "Citizen 1234"')).toBeNull();
    expect(parsePm('/m "" hi')).toBeNull();
    expect(parsePm('hello')).toBeNull();
    expect(parsePm('/r hi')).toBeNull();
  });

  it('the line the right-click "Message", the friends list and Tab fill in parses back to the name', () => {
    for (const name of ['Alice', 'Bot 1', 'Citizen 1234']) {
      expect(parsePm(`${pmCommandFor(name)}hello`)).toEqual({ to: name, text: 'hello' });
    }
  });
});
