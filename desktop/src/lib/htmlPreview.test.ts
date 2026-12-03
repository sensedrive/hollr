import { describe, expect, test } from "bun:test";
import { PREVIEW_CSP, isHtml, previewDocument } from "./htmlPreview";

const HEAD = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}"><base target="_blank">`;

describe("previewDocument", () => {
  test("the CSP comes first, before anything that could load", () => {
    const html = '<html><head><link rel="stylesheet" href="https://x.test/a.css"></head><body>Hi</body></html>';
    expect(previewDocument(html)).toBe(HEAD + html);
  });

  test("a doctype stays the first thing, so the page keeps standards mode", () => {
    const html = "\uFEFF<!-- report -->\n<!DOCTYPE html>\n<html lang=\"de\"><body>x</body></html>";
    const out = previewDocument(html);
    expect(out.startsWith("\uFEFF<!-- report -->\n<!DOCTYPE html>" + HEAD)).toBe(true);
    expect(out.endsWith('\n<html lang="de"><body>x</body></html>')).toBe(true);
  });

  test("a fragment without a doctype or html tag", () => {
    expect(previewDocument("<p>nur ein Absatz</p>")).toBe(HEAD + "<p>nur ein Absatz</p>");
  });

  test("links within the page stay in the frame, others are left to the blank base target", () => {
    const out = previewDocument(
      '<a href="#teil-2">Teil 2</a> <A class=x HREF=#top>oben</A> <a href="https://x.test">x</a> <a href="#a" target="_top">t</a>',
    );
    expect(out).toBe(
      HEAD + '<a href="#teil-2" target="_self">Teil 2</a> <A class=x HREF=#top target="_self">oben</A> ' +
        '<a href="https://x.test">x</a> <a href="#a" target="_top">t</a>',
    );
  });
});

test("isHtml", () => {
  expect(isHtml("text/html", "uebersicht.html")).toBe(true);
  expect(isHtml("text/plain", "page.HTM")).toBe(true);
  expect(isHtml("text/plain", "notes.txt")).toBe(false);
  expect(isHtml("text/markdown", "README.md")).toBe(false);
});
