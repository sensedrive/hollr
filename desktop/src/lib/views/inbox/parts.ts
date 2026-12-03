// Pure rules of the Inbox view: which ask is a permission prompt and what its buttons do, the command it is
// about.

/** A permission prompt as Erlauben / Immer erlauben / Ablehnen: the option index of each (always −1 = none). */
export interface Permission {
  allow: number;
  always: number;
  deny: number;
}

const ALWAYS = /\b(immer|always)\b|don.t ask again/i;
const ALLOW = /\b(erlauben|allow|ja|yes)\b/i;
const DENY = /\b(ablehnen|deny|nein|no)\b/i;

/**
 * A permission prompt (Claude's „Do you want to proceed?“, a Freigabe): 2–4 options, one with an allow word and
 * one with a deny word, maybe one „always“ – German or English. The same rule as the iPhone's Inbox, so both show
 * the same card. Anything else stays a plain question with chips.
 */
export function permissionOf(options: string[] | undefined): Permission | undefined {
  if (!options || options.length < 2 || options.length > 4) return undefined;
  const always = options.findIndex((o) => ALWAYS.test(o));
  const allow = options.findIndex((o, i) => i !== always && ALLOW.test(o));
  const deny = options.findIndex((o, i) => i !== always && i !== allow && DENY.test(o));
  return allow < 0 || deny < 0 ? undefined : { allow, always, deny };
}

/**
 * What a permission prompt is about. Claude's dialog text is "Bash command ⏎ ⏎ <command> ⏎ <what for> ⏎ ⏎ Do you
 * want to proceed?" – the kind line and the closing question go, the command and its note stay. A one-line ask
 * like "`cmd` ausführen? what for" gives the code span as the command and what follows the question as the note.
 */
export function commandOf(question: string): { command: string; note?: string } {
  const lines = question.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 1) {
    const code = /`([^`]+)`/.exec(lines[0]!);
    if (code) {
      const rest = lines[0]!.replace(code[0], "").trim();
      const after = rest.includes("?") ? rest.slice(rest.indexOf("?") + 1).trim() : rest;
      return { command: code[1]!, note: after || undefined };
    }
  }
  if (lines.length > 1 && lines.at(-1)!.endsWith("?")) lines.pop();
  // "Bash command", "Edit file" …: a heading above the command
  if (lines.length > 1 && /^[A-Z][a-z]+( [a-z]+)?$/.test(lines[0]!)) lines.shift();
  const [command = question.trim(), ...rest] = lines;
  return { command, note: rest.join(" ") || undefined };
}
