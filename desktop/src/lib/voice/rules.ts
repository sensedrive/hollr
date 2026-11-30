// The local conversation's fixed rules (docs/live-local/SPEC.md §4, §5): fast intents before the model and the
// filler for an utterance. The word lists are the fixtures themselves, which the iOS app is tested against too.
import intents from "../../../../docs/live-local/fixtures/fast-intents.json";
import fillers from "../../../../docs/live-local/fixtures/fillers.json";

export type VoiceLang = "de" | "en";
export type FastIntent = "stop" | "stop_agent" | "end_call" | "mute" | "details" | "none";
type Listed = Exclude<FastIntent, "none">;

/** lower-cased, punctuation gone, single spaces ("Danke, das war's." → "danke das war's") */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const startsWith = (text: string, phrase: string) => text === phrase || text.startsWith(`${phrase} `);

/** these end or silence the call – a longer utterance means someone is talking on (SPEC §4) */
const SHORT_ONLY: Partial<Record<Listed, true>> = { stop: true, end_call: true, mute: true };

/** SPEC §4: the whole utterance or its start against the lists, in the fixture's order. */
export function fastIntent(text: string, lang: VoiceLang): FastIntent {
  const norm = normalize(text);
  if (!norm) return "none";
  const words = norm.split(" ").length;
  const rules = intents.rules[lang] as Record<Listed, { exact: string[]; prefix: string[] }>;
  for (const kind of intents.order as Listed[]) {
    if (SHORT_ONLY[kind] && words > intents.maxWordsForShortIntents) continue;
    const rule = rules[kind];
    if (rule.exact.some((p) => normalize(p) === norm) || rule.prefix.some((p) => startsWith(norm, normalize(p)))) return kind;
  }
  return "none";
}

export type FillerGroup = keyof typeof fillers.groups;
export type AckGroup = "ack_task" | "ack_question" | "ack_answer";
export const ACK_GROUPS: FillerGroup[] = ["ack_task", "ack_question", "ack_answer"];

/** SPEC §5: which acknowledgement fits the utterance – without the model. */
export function fillerGroup(text: string, lang: VoiceLang, pendingAsk: boolean): AckGroup {
  if (pendingAsk) return "ack_answer";
  if (text.trim().endsWith("?")) return "ack_question";
  const norm = normalize(text);
  return fillers.questionWords[lang].some((w) => startsWith(norm, w)) ? "ack_question" : "ack_task";
}

export const fillerKey = (group: FillerGroup, lang: VoiceLang, index: number) => `${group}:${lang}:${index}`;

export interface Filler {
  key: string;
  text: string;
  lang: VoiceLang;
}

/** every filler of `lang` – rendered once when the conversation starts (SPEC §5) */
export function allFillers(lang: VoiceLang): Filler[] {
  return (Object.keys(fillers.groups) as FillerGroup[]).flatMap((group) =>
    fillers.groups[group][lang].map((text, i) => ({ key: fillerKey(group, lang, i), text, lang })),
  );
}

/** SPEC §5: a random variant, never the same one twice in a row (`last`: the group's last index per language). */
export function pickFiller(group: FillerGroup, lang: VoiceLang, last: Map<string, number>, random = Math.random): Filler {
  const texts = fillers.groups[group][lang];
  const before = last.get(`${group}:${lang}`);
  const choices = texts.map((_, i) => i).filter((i) => texts.length < 2 || i !== before);
  const index = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
  last.set(`${group}:${lang}`, index);
  return { key: fillerKey(group, lang, index), text: texts[index], lang };
}
