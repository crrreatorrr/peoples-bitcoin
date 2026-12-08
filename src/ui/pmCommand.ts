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

function command(to: string, text: string): PmCommand | null {
  const body = text.trim();
  return to && body ? { to, text: body } : null;
}
