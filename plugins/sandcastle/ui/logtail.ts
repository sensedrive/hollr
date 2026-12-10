/**
 * The last lines of a run's logs, as the Lauf-Übersicht shows them: which files to read (those still written, newest
 * first), their tails merged with the role and ticket in front, and how many error lines they hold. Also the error
 * line test of the Läufe view's „Nur Fehler“. No DOM – tested in logtail.test.ts.
 */
import type { LogFile } from "./types";

export const ERROR_LINE = /\b(error|errors|fail(?:ed|ure|s)?|fehler|fehlgeschlagen|exception|panic|traceback|denied|fatal)\b|✗|✖|ERR!|exit code [1-9]|\b137\b/i;
/** a check mark up front wins over „Fehler“ later in the line („✓ keine Fehler“) */
export const OK_MARK = /^\s*[✓✔]/;
/** terminal colours and cursor moves – noise in a plain pane */
// biome-ignore lint/suspicious/noControlCharactersInRegex: an ANSI escape starts with ESC
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

export const isErrorLine = (line: string) => !OK_MARK.test(line) && ERROR_LINE.test(line);

/** The run's files whose tails show: those still written, else the newest – at most `n`, newest first. */
export function pickLogFiles(files: readonly LogFile[], n = 3): LogFile[] {
  return [...files].sort((a, b) => Number(b.active) - Number(a.active) || b.mtime - a.mtime).slice(0, n);
}

/** „implementer #4370“, „planner“ */
export const logLabel = (f: Pick<LogFile, "role" | "issue">) => `${f.role}${f.issue !== null ? ` #${f.issue}` : ""}`;

export interface LogPart {
  label: string;
  text: string;
  mtime: number;
}

export interface TailLine {
  label: string;
  text: string;
  error: boolean;
}

/**
 * The newest `max` lines over the files, the most recently written file last; each file gives its share, a file
 * with fewer lines leaves the rest to the others. `errors` counts the error lines in everything that was read.
 */
export function logTail(parts: readonly LogPart[], max = 6): { lines: TailLine[]; errors: number } {
  const files = [...parts]
    .sort((a, b) => a.mtime - b.mtime)
    .map((p) => ({
      label: p.label,
      lines: p.text
        .replace(ANSI, "")
        .split("\n")
        .map((l) => l.trimEnd())
        .filter((l) => l.trim()),
    }));
  const errors = files.reduce((n, f) => n + f.lines.filter(isErrorLine).length, 0);
  // shares from the newest file back: a short file passes what it does not use on to the older ones
  const take = new Map<number, number>();
  let left = max;
  for (let i = files.length - 1; i >= 0; i--) {
    const fair = Math.ceil(left / (i + 1));
    const n = Math.min(fair, files[i]?.lines.length ?? 0);
    take.set(i, n);
    left -= n;
  }
  // what the older files could not fill goes back to the newer ones
  for (let i = files.length - 1; i >= 0 && left > 0; i--) {
    const have = take.get(i) ?? 0;
    const more = Math.min(left, (files[i]?.lines.length ?? 0) - have);
    take.set(i, have + more);
    left -= more;
  }
  const lines = files.flatMap((f, i) => {
    const n = take.get(i) ?? 0;
    return n ? f.lines.slice(-n).map((text) => ({ label: f.label, text, error: isErrorLine(text) })) : [];
  });
  return { lines, errors };
}
