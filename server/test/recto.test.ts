import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  findRectoProject,
  linkForPath,
  parseRectoLink,
  RECTO_LINK_BASE,
  type RectoCall,
  rectoLinkOf,
  rectoLinkResponse,
  resolveRectoLink,
} from "../src/recto";

const root = realpathSync(mkdtempSync(join(tmpdir(), "hollr-recto-")));
const repo = join(root, "shop");
const design = join(repo, "design", "recto");
const frame = join(design, "pages", "kasse.frames", "über-uns.html");
const savedDir = Bun.env.HOLLR_RECTO_DIR;

function git(cwd: string, ...args: string[]) {
  const r = Bun.spawnSync(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
}

beforeAll(() => {
  // no real Recto: no open.json, no recto-mcp
  Bun.env.HOLLR_RECTO_DIR = join(root, "recto-app");
  mkdirSync(join(design, ".recto"), { recursive: true });
  mkdirSync(join(design, "pages", "kasse.frames"), { recursive: true });
  writeFileSync(frame, "<main></main>");
  writeFileSync(join(repo, "README.md"), "kein Entwurf");
  writeFileSync(join(root, "geheim.html"), "außerhalb");
  symlinkSync(join(root, "geheim.html"), join(design, "pages", "raus.html"));
  git(repo, "init", "-q", "-b", "main");
  git(repo, "remote", "add", "origin", "git@github.com:acme/shop.git");
});

afterAll(() => {
  if (savedDir === undefined) delete Bun.env.HOLLR_RECTO_DIR;
  else Bun.env.HOLLR_RECTO_DIR = savedDir;
  rmSync(root, { recursive: true, force: true });
});

const find = async (slug: string) => (slug === "acme/shop" ? repo : null);

describe("parseRectoLink", () => {
  test("a whole link, its path alone, a trailing slash", () => {
    expect(
      parseRectoLink(`${RECTO_LINK_BASE}acme/shop/design/recto/pages/a.html?node=ab12cd34ef`),
    ).toEqual({
      slug: "acme/shop",
      path: "design/recto/pages/a.html",
      node: "ab12cd34ef",
    });
    expect(parseRectoLink("/recto/acme/shop/design/recto/")).toEqual({
      slug: "acme/shop",
      path: "design/recto",
      node: null,
    });
    expect(parseRectoLink("/recto/acme/shop")).toEqual({ slug: "acme/shop", path: "", node: null });
  });

  test("refuses what could leave the repo or is no link", () => {
    expect(parseRectoLink("/recto/acme/shop/design/..%2F..%2Fetc/passwd")).toBeNull();
    expect(parseRectoLink("/recto/acme/shop/a%5Cb.html")).toBeNull();
    expect(parseRectoLink("/recto/acme/.git/config")).toBeNull();
    expect(parseRectoLink("/recto/-acme/shop")).toBeNull();
    expect(parseRectoLink("/recto/acme/shop/a.html?node=<x>")).toBeNull();
    expect(parseRectoLink("/andere/acme/shop")).toBeNull();
    expect(parseRectoLink("/recto/acme")).toBeNull();
  });

  test("a link written for a file reads back to the same place", () => {
    const l = {
      slug: "acme/shop",
      path: "design/recto/pages/kasse.frames/über uns.html",
      node: "n0de",
    };
    expect(parseRectoLink(rectoLinkOf(l))).toEqual(l);
  });
});

describe("files", () => {
  test("a repo, a folder in the project and a file find the project", () => {
    expect(findRectoProject(repo)).toEqual({ root: design, file: null });
    expect(findRectoProject(frame)).toEqual({
      root: design,
      file: "pages/kasse.frames/über-uns.html",
    });
    expect(findRectoProject(root)).toBeNull();
  });

  test("linkForPath names the GitHub repo, not the local folder", () => {
    expect(linkForPath(frame, "n0de")).toBe(
      `${RECTO_LINK_BASE}acme/shop/design/recto/pages/kasse.frames/%C3%BCber-uns.html?node=n0de`,
    );
    expect(() => linkForPath(join(root, "geheim.html"))).toThrow("keinem Git-Repo");
  });

  test("resolveRectoLink finds the file in this machine's checkout", async () => {
    const link = parseRectoLink(linkForPath(frame));
    if (!link) throw new Error("kein Link");
    expect(await resolveRectoLink(link, find)).toEqual({
      root: design,
      file: "pages/kasse.frames/über-uns.html",
      repo,
    });
  });

  test("resolveRectoLink says what is missing, and never follows a link out of the repo", async () => {
    const at = (path: string, slug = "acme/shop") =>
      resolveRectoLink({ slug, path, node: null }, find);
    await expect(at("", "acme/other")).rejects.toThrow("gibt es auf diesem Rechner nicht");
    await expect(at("design/recto/pages/fehlt.html")).rejects.toThrow("git pull");
    await expect(at("design/recto/pages/raus.html")).rejects.toThrow("aus dem Repo hinaus");
    await expect(at("README.md")).rejects.toThrow("keinem Recto-Projekt");
  });
});

describe("rectoLinkResponse", () => {
  const url = `${RECTO_LINK_BASE}acme/shop/design/recto/pages/kasse.frames/%C3%BCber-uns.html?node=n0de`;
  const request = (headers: Record<string, string> = {}, u = url) =>
    new Request(u, {
      headers: { host: "127.0.0.1:47811", "sec-fetch-mode": "navigate", ...headers },
    });
  const recorder = (answer: Record<string, unknown>) => {
    const calls: { tool: string; args: Record<string, unknown> }[] = [];
    const call: RectoCall = async (tool, args) => {
      calls.push({ tool, args });
      return { content: answer, images: [] };
    };
    return { calls, call };
  };

  test("a followed link opens the file at its node", async () => {
    const { calls, call } = recorder({ result: "opened" });
    const res = await rectoLinkResponse(request(), { find, call });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("In Recto geöffnet");
    expect(calls).toEqual([
      {
        tool: "open_in_recto",
        args: { project: design, file: "pages/kasse.frames/über-uns.html", node: "n0de" },
      },
    ]);
  });

  test("a link that came through an app's SSH tunnel (another loopback port) still opens", async () => {
    const { calls, call } = recorder({ result: "opened" });
    const res = await rectoLinkResponse(request({ host: "127.0.0.1:60923" }), { find, call });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  test("another site cannot open Recto: wrong host, or no navigation", async () => {
    const { calls, call } = recorder({ result: "opened" });
    expect(
      (await rectoLinkResponse(request({ host: "evil.example:47811" }), { find, call })).status,
    ).toBe(421);
    expect(
      (await rectoLinkResponse(request({ "sec-fetch-mode": "no-cors" }), { find, call })).status,
    ).toBe(403);
    expect(calls).toEqual([]);
  });

  test("a refusal and an unknown repo are explained", async () => {
    const full = recorder({ result: "noFreeWindow", reason: "Recto has 4 windows open." });
    const refused = await rectoLinkResponse(request(), { find, call: full.call });
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("Schließe eins");
    const unknown = await rectoLinkResponse(request({}, `${RECTO_LINK_BASE}acme/other/x.html`), {
      find,
      call: full.call,
    });
    expect(unknown.status).toBe(404);
    expect(await unknown.text()).toContain("acme/other gibt es auf diesem Rechner nicht");
  });
});
