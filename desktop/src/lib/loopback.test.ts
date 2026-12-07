import { describe, expect, test } from "bun:test";
import { isLoopback, isRectoLink } from "./loopback";

const link = (s: string) => new URL(s);

describe("Recto links", () => {
  test("open on this computer, never through the server's tunnel", () => {
    const recto = link("http://127.0.0.1:47811/recto/leicht-luftig/tendr/design/recto/pages/a.html?node=x1");
    expect(isRectoLink(recto)).toBe(true);
    expect(isLoopback(recto)).toBe(false);
    expect(isRectoLink(link("http://localhost:47811/recto/o/r"))).toBe(true);
  });

  test("the server's other localhost addresses still go through the tunnel", () => {
    for (const s of ["http://127.0.0.1:47811/", "http://127.0.0.1:3000/recto/o/r", "http://localhost:5173/"]) {
      expect(isRectoLink(link(s))).toBe(false);
      expect(isLoopback(link(s))).toBe(true);
    }
  });
});
