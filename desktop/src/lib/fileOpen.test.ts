import { describe, expect, test } from "bun:test";
import { handling, percent } from "./fileOpen";

const plays = () => true;
const playsNothing = () => false;

describe("handling", () => {
  test("text, folders and images or PDFs with their data show in the preview", () => {
    expect(handling({ kind: "text", mime: "text/plain" }, plays)).toBe("show");
    expect(handling({ kind: "dir", mime: "" }, plays)).toBe("show");
    expect(handling({ kind: "image", mime: "image/png", data: "AA==" }, plays)).toBe("show");
    expect(handling({ kind: "binary", mime: "application/pdf", data: "AA==" }, plays)).toBe("show");
  });

  test("images and PDFs too big for the preview go to the system", () => {
    expect(handling({ kind: "image", mime: "image/png" }, plays)).toBe("system");
    expect(handling({ kind: "binary", mime: "application/pdf" }, plays)).toBe("system");
  });

  test("video and audio play when the webview can, else go to the system", () => {
    expect(handling({ kind: "binary", mime: "video/mp4" }, plays)).toBe("video");
    expect(handling({ kind: "binary", mime: "audio/mpeg" }, plays)).toBe("audio");
    expect(handling({ kind: "binary", mime: "video/x-matroska" }, playsNothing)).toBe("system");
  });

  test("any other binary goes to the system", () => {
    expect(handling({ kind: "binary", mime: "application/zip" }, plays)).toBe("system");
  });
});

describe("percent", () => {
  test("whole percent, capped, empty file done", () => {
    expect(percent(0, 1000)).toBe(0);
    expect(percent(999, 1000)).toBe(99);
    expect(percent(1000, 1000)).toBe(100);
    expect(percent(2000, 1000)).toBe(100);
    expect(percent(0, 0)).toBe(100);
  });
});
