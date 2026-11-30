import { describe, expect, test } from "bun:test";
import intents from "../../../../docs/live-local/fixtures/fast-intents.json";
import fillers from "../../../../docs/live-local/fixtures/fillers.json";
import narration from "../../../../docs/live-local/fixtures/narration.json";
import { allFillers, fastIntent, fillerGroup, pickFiller, type VoiceLang } from "./rules";
import { NARRATION_MIN_GAP_MS, NARRATION_STILL_MS, Narration, type Say } from "./narration";

describe("fast intents (SPEC §4, fixtures/fast-intents.json)", () => {
  for (const c of intents.cases) {
    test(`${c.lang}: ${c.text} → ${c.expect}`, () => {
      expect(fastIntent(c.text, c.lang as VoiceLang)).toBe(c.expect);
    });
  }

  test("more than six words never end, stop or mute", () => {
    expect(fastIntent("Tschüss", "de")).toBe("end_call");
    expect(fastIntent("ende gut alles gut sagt man so schön", "de")).toBe("none");
    expect(fastIntent("", "de")).toBe("none");
  });
});

describe("fillers (SPEC §5, fixtures/fillers.json)", () => {
  for (const c of fillers.cases) {
    test(`${c.lang}: ${c.text} (ask: ${c.pendingAsk}) → ${c.expect}`, () => {
      expect(fillerGroup(c.text, c.lang as VoiceLang, c.pendingAsk)).toBe(c.expect);
    });
  }

  test("never the same variant twice in a row", () => {
    const last = new Map<string, number>();
    let before = "";
    // a random source that keeps asking for the first variant
    for (let i = 0; i < 20; i++) {
      const f = pickFiller("ack_task", "de", last, () => 0);
      expect(f.text === before).toBe(false);
      expect(fillers.groups.ack_task.de.includes(f.text)).toBe(true);
      before = f.text;
    }
  });

  test("every sentence of a language is rendered, with stable keys", () => {
    const de = allFillers("de");
    const count = Object.values(fillers.groups).reduce((n, g) => n + g.de.length, 0);
    expect(de.length).toBe(count);
    expect(de[0]).toEqual({ key: "ack_task:de:0", text: fillers.groups.ack_task.de[0], lang: "de" });
    expect(new Set(de.map((f) => f.key)).size).toBe(count);
  });
});

describe("narration (SPEC §6, fixtures/narration.json)", () => {
  test("the fixture's timings are the policy's", () => {
    expect(narration.minGapMs).toBe(NARRATION_MIN_GAP_MS);
    expect(narration.stillMs).toBe(NARRATION_STILL_MS);
  });

  for (const s of narration.scenarios) {
    test(s.name, () => {
      const policy = new Narration(!("narration" in s && s.narration === false));
      const said: { t: number; say: string; intent?: string }[] = [];
      const note = (t: number, say: Say | null) => {
        if (say?.say === "step") said.push({ t, say: "step", intent: say.step.intent });
        else if (say) said.push({ t, say: "still" });
      };
      for (const e of s.events as { t: number; step?: { phase?: string; intent?: string }; tick?: boolean; userSpeaking?: boolean; hollrSpeaking?: boolean }[]) {
        if (e.userSpeaking !== undefined) policy.userSpeaking = e.userSpeaking;
        if (e.hollrSpeaking !== undefined) policy.hollrSpeaking = e.hollrSpeaking;
        if (e.step) note(e.t, policy.step(e.t, e.step));
        // the conversation's clock ticks every second; the fixture names the moments that matter
        if (e.step || e.tick) note(e.t, policy.tick(e.t));
      }
      expect(said).toEqual(s.expect);
    });
  }
});
