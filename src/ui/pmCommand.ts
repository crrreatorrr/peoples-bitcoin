/**
 * The `/m name text` private-message line. Names can hold spaces (every player without a usable
 * hub username is "Citizen ####"), so a name is either quoted (`/m "Citizen 1234" hi`, which the
 * right-click "Message", the friends list and Tab fill in) or, unquoted, the longest name the
 * player knows of (friends, players nearby, recent PMs) that the line starts with; else the
 * first word. Player names never hold a quote (the server keeps letters, digits, space, _ and -).
 */
export interface PmCommand {
  to: string;
  text: string;
}

const PM_LINE = /^\/(?:m|w|pm)\s+(.*)$/i;

/** The chat line that starts a PM to `name`: quoted when the name has a space. */
export function pmCommandFor(name: string): string {
  return /\s/.test(name) ? `/m "${name}" ` : `/m ${name} `;
}

/** Reads a `/m`, `/w` or `/pm` line; null when it is not one or lacks a name or a message. */
export function parsePm(line: string, known: readonly string[] = []): PmCommand | null {
  const rest = PM_LINE.exec(line.trim())?.[1];
  if (rest === undefined) return null;
  if (rest.startsWith('"')) {
    const end = rest.indexOf('"', 1);
    if (end < 0) return null;
    return command(rest.slice(1, end).trim(), rest.slice(end + 1));
  }
  const lower = rest.toLowerCase();
  const match = [...known]
    .sort((a, b) => b.length - a.length)
    .find((name) => lower.startsWith(name.toLowerCase()) && /^\s/.test(rest.slice(name.length)));
  if (match) return command(match, rest.slice(match.length));
  const word = /^(\S+)\s+(.*)$/.exec(rest);
  return word ? command(word[1], word[2]) : null;
}

/** What Enter does with a chat line. */
export type ChatLine =
  | ({ do: 'pm' } & PmCommand)
  | { do: 'reply'; text: string }
  | { do: 'public' }
  /** Nothing is sent: tell the player why. Never repeats the line, which may be private. */
  | { do: 'hint'; text: string };

/**
 * Sorts a typed chat line. A line that starts with a slash is a command, and one that cannot be
 * read is never said in public: it may be a mistyped private message.
 */
export function readChatLine(
  line: string,
  online: boolean,
  known: readonly string[] = [],
): ChatLine {
  const text = line.trim();
  if (!text.startsWith('/')) return { do: 'public' };
  const [, word] = /^\/(\w*)/.exec(text)!;
  const pmWord = /^(m|w|pm|r)$/i.test(word);
  if (pmWord && !online)
    return { do: 'hint', text: 'Not sent. Private messages need an online world.' };
  const pm = parsePm(text, known);
  if (pm) return { do: 'pm', ...pm };
  const reply = /^\/r\s+(.+)$/i.exec(text);
  if (reply) return { do: 'reply', text: reply[1] };
  if (/^r$/i.test(word)) return { do: 'hint', text: 'Not sent. To answer, type /r and your text.' };
  if (pmWord) {
    return {
      do: 'hint',
      text: 'Not sent. For a private message type /m name text. A name with a space goes in quotes: /m "Bot 1" hello',
    };
  }
  return {
    do: 'hint',
    text: 'Not sent: there is no such command. Public chat cannot start with a slash.',
  };
}

function command(to: string, text: string): PmCommand | null {
  const body = text.trim();
  return to && body ? { to, text: body } : null;
}
