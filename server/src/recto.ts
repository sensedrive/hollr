/**
 * Recto from hollr: open a design at the right place on this machine. A Recto link names the repo (`owner/name`)
 * and the file relative to it, never a local path, so the same link works on every machine whose hollr knows the
 * repo – wherever its checkout lies there:
 *
 *   http://127.0.0.1:47811/recto/<owner>/<name>/<path in the repo>?node=<data-node-id>
 *
 * `hollr watch` answers such links on the loopback (rectoLinkResponse); `hollr recto …` does the same from the
 * terminal and prints links for local files. Recto itself is asked through its own MCP tools – the running app's
 * port from its `open.json`, else the `recto-mcp` it ships, which starts Recto. Nothing here writes a design file.
 */
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { githubSlug } from "./links";
import { projectCache } from "./sandcastle";

/** Fixed, so a link written on one machine opens on every other. */
export const RECTO_LINK_PORT = 47811;
export const RECTO_LINK_BASE = `http://127.0.0.1:${RECTO_LINK_PORT}/recto/`;

// ── Recto's own files ──────────────────────────────────────────────────────────────────────────────────────

/** Recto's install folder: `open.json` (which projects are open, on which port) and `bin/recto-mcp`. */
export function rectoAppDir(): string {
  if (Bun.env.HOLLR_RECTO_DIR) return Bun.env.HOLLR_RECTO_DIR;
  if (process.platform === "darwin")
    return join(homedir(), "Library", "Application Support", "design.recto.app");
  return join(Bun.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "design.recto.app");
}

interface Registry {
  focused?: string;
  projects?: Record<string, { port?: number }>;
  engines?: Record<string, { port?: number }>;
}

export function readRegistry(): Registry {
  try {
    return JSON.parse(readFileSync(join(rectoAppDir(), "open.json"), "utf8")) as Registry;
  } catch {
    return {};
  }
}

/** The projects Recto has open in a window, the one in front first. */
export function openWindows(
  reg = readRegistry(),
): { root: string; front: boolean; gone: boolean }[] {
  return Object.keys(reg.projects ?? {})
    .map((root) => ({ root, front: root === reg.focused, gone: !existsSync(root) }))
    .sort((a, b) => Number(b.front) - Number(a.front));
}

export type RectoCall = (tool: string, args: Record<string, unknown>) => Promise<RectoResult>;

/** A tool's answer: its structured content, and the pictures it sent. */
export interface RectoResult {
  content: Record<string, unknown>;
  images: { data: string; mimeType: string }[];
}

function resultOf(answer: { result?: unknown; error?: { message?: string } }): RectoResult {
  if (answer.error)
    throw new Error(answer.error.message ?? "Recto hat mit einem Fehler geantwortet.");
  const r = (answer.result ?? {}) as { structuredContent?: unknown; content?: unknown };
  const images = (Array.isArray(r.content) ? r.content : [])
    .filter(
      (c): c is { type: string; data: string; mimeType?: string } =>
        c?.type === "image" && typeof c.data === "string",
    )
    .map((c) => ({ data: c.data, mimeType: c.mimeType ?? "image/png" }));
  const content =
    r.structuredContent && typeof r.structuredContent === "object" ? r.structuredContent : {};
  return { content: content as Record<string, unknown>, images };
}

const rpc = (tool: string, args: Record<string, unknown>) => ({
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: tool, arguments: args },
});

/** One tool call: on a running Recto's port (any instance answers about any project), else on `recto-mcp`. */
export const callRecto: RectoCall = async (tool, args) => {
  const reg = readRegistry();
  const ports = [
    ...Object.values(reg.projects ?? {}).map((p) => p.port),
    ...Object.values(reg.engines ?? {}).map((e) => e.port),
  ].filter((p): p is number => Number.isInteger(p));
  for (const port of new Set(ports)) {
    let res: Response;
    try {
      res = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(rpc(tool, args)),
        signal: AbortSignal.timeout(180_000),
      });
    } catch {
      continue; // an instance that ended without clearing its entry
    }
    return resultOf((await res.json()) as Parameters<typeof resultOf>[0]);
  }
  return callStdio(tool, args);
};

async function callStdio(tool: string, args: Record<string, unknown>): Promise<RectoResult> {
  const bin = join(rectoAppDir(), "bin", "recto-mcp");
  if (!existsSync(bin))
    throw new Error("Recto ist auf diesem Rechner nicht installiert (kein recto-mcp).");
  const lines = [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "hollr", version: "1" },
      },
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    rpc(tool, args),
  ];
  const proc = Bun.spawn([bin], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  proc.stdin.write(lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
  await proc.stdin.end();
  const timer = setTimeout(() => proc.kill(), 180_000);
  const out = await new Response(proc.stdout).text();
  clearTimeout(timer);
  for (const line of out.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    const msg = JSON.parse(line) as { id?: number };
    if (msg.id === 2) return resultOf(msg as Parameters<typeof resultOf>[0]);
  }
  throw new Error(
    `recto-mcp hat nicht geantwortet. ${(await new Response(proc.stderr).text()).trim()}`,
  );
}

// ── projects and files ─────────────────────────────────────────────────────────────────────────────────────

export function isRectoProject(dir: string): boolean {
  return (
    existsSync(join(dir, "recto.config.json")) ||
    existsSync(join(dir, ".recto")) ||
    (existsSync(join(dir, "theme.css")) && existsSync(join(dir, "pages")))
  );
}

const isDir = (p: string) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/**
 * The Recto project a path belongs to, and the file in it: the path itself, a folder above it, or – for a repo –
 * its `design/recto`. Null when there is none.
 */
export function findRectoProject(path: string): { root: string; file: string | null } | null {
  const abs = resolve(path);
  if (isDir(abs)) {
    if (isRectoProject(abs)) return { root: abs, file: null };
    const nested = join(abs, "design", "recto");
    if (isDir(nested) && isRectoProject(nested)) return { root: nested, file: null };
  }
  for (let d = isDir(abs) ? abs : dirname(abs); ; d = dirname(d)) {
    if (isRectoProject(d)) return { root: d, file: isDir(abs) ? null : relative(d, abs) };
    if (dirname(d) === d) return null;
  }
}

// ── links ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface RectoLink {
  /** `owner/name` on GitHub */
  slug: string;
  /** relative to the repo root, `/`-separated; empty: the repo's Recto project */
  path: string;
  node: string | null;
}

const OWNER = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const NAME = /^[\w.-]+$/;
const NODE = /^[A-Za-z0-9_-]{1,64}$/;

/** A Recto link (whole URL or its `/recto/…` path) read strictly; null when it is not one. */
export function parseRectoLink(link: string): RectoLink | null {
  let url: URL;
  try {
    url = new URL(link, RECTO_LINK_BASE);
  } catch {
    return null;
  }
  const parts = url.pathname.split("/").slice(1);
  if (parts[0] !== "recto") return null;
  let segments: string[];
  try {
    segments = parts.slice(1).map(decodeURIComponent);
  } catch {
    return null;
  }
  const [owner = "", name = "", ...rest] = segments;
  if (!OWNER.test(owner) || !NAME.test(name) || name.startsWith(".")) return null;
  while (rest.at(-1) === "") rest.pop(); // a trailing slash
  if (rest.some((s) => s === "" || s === "." || s === ".." || /[\\/\0]/.test(s))) return null;
  const node = url.searchParams.get("node");
  if (node !== null && !NODE.test(node)) return null;
  return { slug: `${owner}/${name}`, path: rest.join("/"), node };
}

export function rectoLinkOf(l: RectoLink): string {
  const path = [...l.slug.split("/"), ...(l.path ? l.path.split("/") : [])]
    .map(encodeURIComponent)
    .join("/");
  return `${RECTO_LINK_BASE}${path}${l.node ? `?node=${encodeURIComponent(l.node)}` : ""}`;
}

function git(cwd: string, ...args: string[]): string | null {
  const r = Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "ignore" });
  return r.exitCode === 0 ? r.stdout.toString().trim() : null;
}

/** The link for a local file or folder: its repo's GitHub slug and its path in the repo. */
export function linkForPath(path: string, node: string | null = null): string {
  const abs = resolve(path);
  if (!existsSync(abs)) throw new Error(`${path} gibt es nicht.`);
  const cwd = isDir(abs) ? abs : dirname(abs);
  const top = git(cwd, "rev-parse", "--show-toplevel");
  if (!top) throw new Error(`${path} liegt in keinem Git-Repo.`);
  const slug = githubSlug(git(top, "remote", "get-url", "origin") ?? "");
  if (!slug) throw new Error(`Das Repo von ${path} hat keinen GitHub-Remote „origin“.`);
  if (node !== null && !NODE.test(node)) throw new Error(`„${node}“ ist keine data-node-id.`);
  const rel = relative(realpathSync(top), realpathSync(abs)).split(sep).join("/");
  return rectoLinkOf({ slug, path: rel, node });
}

/** This machine's checkout of a repo: hollr's project list (repos with `.lul-workr.json`), main checkout first. */
export type CheckoutOf = (slug: string) => Promise<string | null>;

export const checkoutOf: CheckoutOf = async (slug) => {
  const cache = await projectCache({});
  const main = cache.projects.find((p) => p.slug === slug);
  if (main && existsSync(main.root)) return main.root;
  return cache.checkouts.find((c) => c.slug === slug && existsSync(c.root))?.root ?? null;
};

/** What a link points at on this machine: the Recto project and the file in it. */
export async function resolveRectoLink(
  link: RectoLink,
  find: CheckoutOf = checkoutOf,
): Promise<{ root: string; file: string | null; repo: string }> {
  const repo = await find(link.slug);
  if (!repo)
    throw new Error(
      `Das Repo ${link.slug} gibt es auf diesem Rechner nicht (oder hollr kennt es nicht).`,
    );
  const repoReal = realpathSync(repo);
  const target = join(repoReal, ...(link.path ? link.path.split("/") : []));
  if (!existsSync(target))
    throw new Error(`${link.path || link.slug} gibt es in ${repo} nicht – fehlt ein git pull?`);
  const real = realpathSync(target);
  if (real !== repoReal && !real.startsWith(repoReal + sep))
    throw new Error(`${link.path} zeigt aus dem Repo hinaus.`);
  const project = findRectoProject(real);
  if (!project || (project.root !== repoReal && !project.root.startsWith(repoReal + sep)))
    throw new Error(`${link.path || link.slug} gehört zu keinem Recto-Projekt im Repo.`);
  return { ...project, repo };
}

// ── opening ────────────────────────────────────────────────────────────────────────────────────────────────

export interface Opened {
  ok: boolean;
  /** Recto's answer: opened, alreadyOpen, noFreeWindow, busy, refused … */
  result: string;
  reason: string;
  root: string;
  file: string | null;
}

export async function openInRecto(
  target: { root: string; file: string | null; node?: string | null; create?: boolean },
  call: RectoCall = callRecto,
): Promise<Opened> {
  const args: Record<string, unknown> = { project: target.root };
  if (target.file) args.file = target.file;
  if (target.node) args.node = target.node;
  if (target.create) args.create = true;
  const { content } = await call("open_in_recto", args);
  const result = String(content.result ?? "");
  return {
    ok: result === "opened" || result === "alreadyOpen",
    result,
    reason: String(content.reason ?? ""),
    root: target.root,
    file: target.file,
  };
}

/** One sentence for a refusal, in German: what to do about it. */
export function refusalText(o: Opened): string {
  if (o.result === "noFreeWindow") {
    const gone = openWindows().filter((w) => w.gone).length;
    return `Recto hat schon so viele Fenster offen, wie es annimmt. Schließe eins${gone ? ` – ${gone === 1 ? "eins zeigt" : `${gone} zeigen`} einen Ordner, den es nicht mehr gibt` : ""}.`;
  }
  return o.reason || `Recto hat „${o.result}“ geantwortet.`;
}

// ── the loopback page `hollr watch` serves ─────────────────────────────────────────────────────────────────

/** The loopback under any port: Hollr apps before 0.68.8 reached this port through their SSH tunnel's local port. */
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost):\d{1,5}$/i;

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

function page(status: number, title: string, body: string): Response {
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:15px/1.5 -apple-system,system-ui,sans-serif;max-width:640px;margin:15vh auto;padding:0 24px}
h1{font-size:20px;margin:0 0 8px}p{margin:6px 0;color:color-mix(in srgb,CanvasText 75%,Canvas)}
code{font-size:13px;word-break:break-all}ul{padding-left:20px}</style></head>
<body><h1>${esc(title)}</h1>${body}</body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

export interface LinkDeps {
  find?: CheckoutOf;
  call?: RectoCall;
}

/**
 * The answer to a request on the loopback port. Opens only for a link a person followed: the Host must be the
 * loopback (no DNS rebinding) and a browser's request must be a top-level navigation – a page cannot open Recto
 * with an image or a fetch.
 */
export async function rectoLinkResponse(req: Request, deps: LinkDeps = {}): Promise<Response> {
  if (!LOOPBACK_HOST.test(req.headers.get("host") ?? ""))
    return new Response("Falscher Host.", { status: 421 });
  if (req.method !== "GET") return new Response("Nur GET.", { status: 405 });
  const url = new URL(req.url);
  if (url.pathname === "/" || url.pathname === "/recto" || url.pathname === "/recto/")
    return page(
      200,
      "hollr · Recto-Links",
      `<p>Hier öffnet hollr Links der Form <code>${esc(RECTO_LINK_BASE)}&lt;owner&gt;/&lt;repo&gt;/&lt;datei&gt;?node=&lt;id&gt;</code> in Recto. Einen Link zu einer Datei schreibt <code>hollr recto link &lt;datei&gt;</code>.</p>`,
    );
  const link = parseRectoLink(url.pathname + url.search);
  if (!link)
    return page(
      404,
      "Kein Recto-Link",
      `<p>Mit <code>${esc(url.pathname)}</code> kann hollr nichts anfangen.</p>`,
    );
  const mode = req.headers.get("sec-fetch-mode");
  if (mode !== null && mode !== "navigate")
    return new Response("Recto öffnet sich nur über einen angeklickten Link.", { status: 403 });
  // which machine answers: a link that went through an app's tunnel lands on the server, not on the computer clicked on
  const where = `<p><code>${esc(link.slug)}/${esc(link.path)}${link.node ? `#${esc(link.node)}` : ""}</code> · auf ${esc(hostname())}</p>`;
  try {
    const target = await resolveRectoLink(link, deps.find);
    const opened = await openInRecto({ ...target, node: link.node }, deps.call);
    if (opened.ok)
      return page(
        200,
        "In Recto geöffnet",
        `${where}<p>Recto zeigt die Stelle jetzt auf ${esc(hostname())}. Diesen Tab kannst du schließen.</p>`,
      );
    const windows = openWindows();
    const list = windows.length
      ? `<p>Offen sind:</p><ul>${windows.map((w) => `<li><code>${esc(w.root)}</code>${w.gone ? " – Ordner gibt es nicht mehr" : ""}</li>`).join("")}</ul>`
      : "";
    return page(
      409,
      `Recto auf ${hostname()} hat nicht geöffnet`,
      `${where}<p>${esc(refusalText(opened))}</p>${opened.result === "noFreeWindow" ? list : ""}<p>Danach den Link noch einmal anklicken.</p>`,
    );
  } catch (err) {
    return page(
      404,
      `Nicht gefunden auf ${hostname()}`,
      `${where}<p>${esc(err instanceof Error ? err.message : String(err))}</p>`,
    );
  }
}

/** Answers Recto links on the loopback for `hollr watch`; a taken port is logged, not fatal. */
export function serveRectoLinks(log: (msg: string) => void): { stop(): void } | null {
  try {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: RECTO_LINK_PORT,
      fetch: (req) => rectoLinkResponse(req),
    });
    log(`Recto-Links auf ${RECTO_LINK_BASE}`);
    return { stop: () => server.stop(true) };
  } catch (err) {
    log(`Recto-Links nicht verfügbar: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

/** Absolute or relative to the current folder; `~` as typed in a shell that did not expand it. */
export function localPath(p: string): string {
  const expanded = p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
  return isAbsolute(expanded) ? expanded : resolve(expanded);
}

// ── `hollr recto` ──────────────────────────────────────────────────────────────────────────────────────────

export const RECTO_USAGE = `hollr recto [pfad|link] [--neu]           Projekt, Datei oder Recto-Link in Recto öffnen (ohne Pfad: dieser Ordner)
hollr recto link <datei> [knoten]          Recto-Link zu einer Datei, der auf jedem Rechner mit hollr öffnet
hollr recto bild <datei> [knoten] [-o f]   Bild eines Frames, so wie Recto ihn zeichnet
hollr recto check [seite] [--map]          recto-check-prototype für das Projekt dieses Ordners
hollr recto fenster                        welche Projekte Recto gerade offen hat`;

/** `-o <value>` taken out of args. */
function takeOption(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const [, value] = args.splice(i, 2);
  if (!value) throw new Error(`${name} braucht einen Wert.`);
  return value;
}

function projectOrThrow(path: string): { root: string; file: string | null } {
  const found = findRectoProject(localPath(path));
  if (!found) throw new Error(`${path} gehört zu keinem Recto-Projekt.`);
  return found;
}

function report(o: Opened): number {
  if (o.ok) {
    console.log(
      `${o.result === "opened" ? "Geöffnet" : "Schon offen, nach vorn geholt"}: ${o.root}${o.file ? ` → ${o.file}` : ""}`,
    );
    return 0;
  }
  console.error(refusalText(o));
  if (o.result === "noFreeWindow")
    for (const w of openWindows())
      console.error(`  ${w.root}${w.gone ? "  (Ordner gibt es nicht mehr)" : ""}`);
  return 2;
}

export async function rectoCli(argv: string[]): Promise<number> {
  const args = [...argv];
  const [sub] = args;
  if (sub === "help" || sub === "--help" || sub === "-h") {
    console.log(RECTO_USAGE);
    return 0;
  }
  if (sub === "fenster") {
    const windows = openWindows();
    if (!windows.length) console.log("Recto hat kein Projekt offen.");
    for (const w of windows) {
      const marks = [
        ...(w.front ? ["vorn"] : []),
        ...(w.gone ? ["Ordner gibt es nicht mehr"] : []),
      ];
      console.log(`${w.root}${marks.length ? `  (${marks.join(", ")})` : ""}`);
    }
    return 0;
  }
  if (sub === "link") {
    const [, path, node] = args;
    if (!path) throw new Error("Aufruf: hollr recto link <datei> [knoten]");
    console.log(linkForPath(localPath(path), node ?? null));
    return 0;
  }
  if (sub === "check") {
    const { root } = projectOrThrow(".");
    const bin = join(rectoAppDir(), "bin", "recto-check-prototype");
    if (!existsSync(bin)) throw new Error("recto-check-prototype fehlt – ist Recto installiert?");
    const proc = Bun.spawn([bin, root, ...args.slice(1)], { stdout: "inherit", stderr: "inherit" });
    return await proc.exited;
  }
  if (sub === "bild") {
    const out = takeOption(args, "-o");
    const [, path, node] = args;
    if (!path) throw new Error("Aufruf: hollr recto bild <datei> [knoten] [-o bild.png]");
    const { root, file } = projectOrThrow(path);
    if (!file) throw new Error(`${path} ist keine Datei im Recto-Projekt.`);
    const { content, images } = await callRecto("get_picture", {
      project: root,
      file,
      ...(node ? { node } : {}),
    });
    const [image] = images;
    if (!image) {
      const refused: Opened = {
        ok: false,
        result: String(content.result ?? ""),
        reason: String(content.reason ?? ""),
        root,
        file,
      };
      return report(refused);
    }
    const name = out ?? `${basename(file, extname(file))}${node ? `-${node}` : ""}.png`;
    writeFileSync(name, Buffer.from(image.data, "base64"));
    console.log(name);
    return 0;
  }
  // open: a Recto link, a path, or this folder
  const create = args.includes("--neu");
  const rest = args.filter((a) => a !== "--neu");
  const target = rest[0] ?? ".";
  const link =
    /^https?:\/\//.test(target) || target.startsWith("/recto/") ? parseRectoLink(target) : null;
  if (link)
    return report(await openInRecto({ ...(await resolveRectoLink(link)), node: link.node }));
  const found = findRectoProject(localPath(target));
  if (!found) {
    if (!create)
      throw new Error(`${target} ist kein Recto-Projekt. Mit --neu wird der Ordner eines.`);
    return report(await openInRecto({ root: localPath(target), file: null, create: true }));
  }
  return report(await openInRecto(found));
}
