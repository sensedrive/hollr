import { describe, expect, test } from "bun:test";
import { buildTimeline } from "../src/timeline";
import { unwrapVoiceRequest, wrapVoiceRequest } from "../src/voicerequest";
import { fill } from "../src/voicetext";

const user = (text: string) =>
  JSON.stringify({
    type: "message",
    id: "u1",
    timestamp: "2026-11-30T20:00:00.000Z",
    message: { role: "user", content: [{ type: "text", text }] },
  });

describe("spoken requests", () => {
  test("omp gets the notice, the chat shows the request as spoken", () => {
    const wrapped = wrapVoiceRequest("Was steht in der README?");
    expect(wrapped).toContain("final answer to it is read aloud");
    expect(wrapped.endsWith("\nWas steht in der README?")).toBe(true);
    expect(unwrapVoiceRequest(wrapped)).toBe("Was steht in der README?");
    // typed text and other notices are no spoken request
    expect(unwrapVoiceRequest("Was steht in der README?")).toBeUndefined();
    expect(unwrapVoiceRequest("<system-notice>\nBackground job done\n</system-notice>\n")).toBeUndefined();

    const items = buildTimeline(user(wrapped), 150).items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ k: "user", text: "Was steht in der README?", source: "voice" });
    // other injected notices stay out of the chat as before
    expect(buildTimeline(user("<system-notice>\nx\n</system-notice>\n"), 150).items).toHaveLength(0);
  });

  test("the model sees omp's progress, the last three, cut", () => {
    const line = fill("{progress}", { progress: ["eins", " ", "zwei", "drei", "x".repeat(400)] }, "de");
    expect(line.startsWith("„zwei“ · „drei“ · „xxx")).toBe(true);
    expect(line.length).toBeLessThan(330);
    expect(fill("{progress}", {}, "en")).toBe("none");
  });
});
