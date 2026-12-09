// Every machine of the user, from any one of them: the tools of `hollr mcp` and the CLI take `machine` and then run
// their gate command on that machine over ssh (mcp.ts runTool), the way the apps do it.
//
// Linking: this hollr has its own device key (<state>/remote/id_ed25519) and enrolls it on the other machine with a
// one-time pairing link – as an app pairs, but as a peer key: there it runs `hollr gate --peer`, which does what tools
// do and nothing an app alone does (mcptools.ts peerRefuses), shows in `hollr devices` and goes with `hollr revoke`.
// The link comes from the user (`hollr pair --link` on that machine, link_machine {link}) or from the user's apps:
// this machine writes a pairing `request` for the other one into its own device list, an app paired with both answers
// it with an `invite` (machines.ts), and the next linking call here takes it. Only link_machine and writing tools
// link; reading tools and list_machines use the links there are. Every read and change of the device list goes
// through this machine's own `hollr gate machines`, like every other tool.
//
// The other machine's host key is checked against the fingerprint the pairing carries and pinned in
// <state>/remote/known_hosts; ssh never accepts a key it has not seen. One ssh connection per machine and address is
// kept for a minute after its last use (ControlPersist), so polling tools do not log in every second.
import { createHash, createPrivateKey, createPublicKey, randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createConnection } from "node:net";
import { hostname, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { type GateChildResult, gateChild, gateErrorOf } from "./gatechild";
import { stateDir } from "./hiddenspaces";
import { log } from "./log";
import type { Machine } from "./machines";
import { GateError } from "./mcptools";
import { isTailscaleIp } from "./network";
import {
  detectAddresses,
  fingerprintOfLine,
  hostKeyFingerprint,
  newBootstrapKey,
  type PairingPayload,
  parsePayloadUrl,
  sshString,
} from "./pairing";
import { withStateLock } from "./shared";

/** This machine's link to another one: what enrolling there gave, and how it was reached last. */
export interface Link {
  /** the other machine's host key fingerprint, checked when linking */
  fp: string;
  /** the fingerprint the apps' list still has for it, when it got a new host key (linked again with a new link) */
  replaces?: string;
  label: string;
  /** the device id there (`hollr devices`, `hollr revoke <id>`) */
  device: string;
  user: string;
  port: number;
  addresses: string[];
  /** the address that answered last: tried first */
  address?: string;
  /** its host name (`gate hello`) */
  host?: string;
  linkedAt: number;
}

/** A machine of the user as the tools see it: this one, every machine of the apps' list, every linked one. */
export interface KnownMachine {
  fp: string;
  label: string;
  addresses: string[];
  port: number;
  user: string;
  self: boolean;
}

/** This machine's own `hollr gate` (mcp.ts gateCall): the device list is read and changed through it. */
export type LocalGate = (
  command: string,
  body?: unknown,
  opts?: { timeoutMs?: number },
) => Promise<unknown>;

/** The device list as `gate machines get` gives it to this hollr. */
export interface MachinesView {
  machines: Machine[];
  /** machines this hollr asked the apps for */
  requested: string[];
  /** machines an invite waits for, for this hollr */
  invited: string[];
}

const dir = () => join(stateDir(), "remote");
const keyFile = () => join(dir(), "id_ed25519");
const knownHostsFile = () => join(dir(), "known_hosts");
const linksFile = () => join(dir(), "links.json");
const LOCK_BUSY =
  "Die Verbindungen zu den anderen Rechnern sind gerade gesperrt – bitte gleich noch einmal";

function ensureDir() {
  mkdirSync(dir(), { recursive: true, mode: 0o700 });
  chmodSync(dir(), 0o700);
}

function writePrivate(file: string, text: string) {
  ensureDir();
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode: 0o600 });
  renameSync(tmp, file);
}

/** One writer at a time for the key, the links and the pinned host keys (processes of `hollr mcp`, the CLI). */
const locked = <T>(fn: () => T): T => withStateLock("remote", LOCK_BUSY, fn);

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** A text field of a gate reply, if it has one. */
const textOf = (reply: unknown, key: string): string | undefined => {
  if (!reply || typeof reply !== "object" || !(key in reply)) return undefined;
  const value: unknown = Reflect.get(reply, key);
  return isStr(value) ? value : undefined;
};

const listOf = (reply: unknown, key: string): unknown[] => {
  if (!reply || typeof reply !== "object" || !(key in reply)) return [];
  const value: unknown = Reflect.get(reply, key);
  return Array.isArray(value) ? value : [];
};

// ---- names ----

/** A stable short form of a host key fingerprint: the first 8 hex digits of its hash. */
export function shortId(fp: string): string {
  const b64 = fp.startsWith("SHA256:") ? fp.slice(7) : "";
  const raw = b64 ? Buffer.from(b64, "base64") : createHash("sha256").update(fp).digest();
  return Buffer.from(raw).toString("hex").slice(0, 8);
}

/** The name ssh pins a machine's host key under, whatever address reaches it. */
const hostAlias = (fp: string) => `hollr-${shortId(fp)}`;

/** This machine's identity; undefined without an SSH host key (then no app can pair it either). */
export function ownFingerprint(): string | undefined {
  try {
    return hostKeyFingerprint();
  } catch {
    return undefined;
  }
}

/** How this hollr asks the apps for a pairing link (machines.ts `request` / `take`). */
const installId = (own: string) => `hollr-server:${own}`;

/** The device list through this machine's gate, with what this hollr asked for and what waits for it. */
export async function machinesView(gate: LocalGate): Promise<MachinesView> {
  const own = ownFingerprint();
  const reply = await gate(
    "machines",
    own ? { op: "get", install: installId(own) } : { op: "get" },
  );
  const fps = (key: string) => listOf(reply, key).filter(isStr);
  return {
    machines: listOf(reply, "machines").filter(
      (m): m is Machine => !!m && typeof m === "object" && isStr(Reflect.get(m, "fp")),
    ),
    requested: own
      ? listOf(reply, "requests")
          .filter((r) => textOf(r, "install") === installId(own))
          .map((r) => textOf(r, "fp"))
          .filter(isStr)
      : [],
    invited: fps("invited"),
  };
}

/** The link that reaches machine `k` – by its fingerprint, or the one that replaced it. */
const linkOf = (k: { fp: string }, links: Link[]) =>
  links.find((l) => l.fp === k.fp) ?? links.find((l) => l.replaces === k.fp);

export function knownMachines(view: MachinesView, links: Link[]): KnownMachine[] {
  const own = ownFingerprint();
  const removed = new Set(view.machines.filter((m) => m.removed).map((m) => m.fp));
  const live = view.machines.filter((m) => !m.removed);
  const mine = live.find((m) => m.fp === own);
  const of = (m: Omit<KnownMachine, "self">, self: boolean): KnownMachine => ({
    fp: m.fp,
    label: m.label,
    addresses: m.addresses,
    port: m.port,
    user: m.user,
    self,
  });
  const self = mine
    ? of(mine, true)
    : {
        fp: own ?? "",
        label: hostname(),
        addresses: detectAddresses(),
        port: 22,
        user: userInfo().username,
        self: true,
      };
  const others = live.filter((m) => m !== mine).map((m) => of(m, false));
  // linked with a link of its own, not (yet) in the apps' list
  const listed = (fp?: string) => !!fp && (removed.has(fp) || live.some((m) => m.fp === fp));
  const extra = links
    .filter((l) => l.fp !== own && !listed(l.fp) && !listed(l.replaces))
    .map((l) => of(l, false));
  return [self, ...others, ...extra];
}

const isIp = (a: string) => /^[\d.]+$/.test(a) || a.includes(":");

function namesOf(k: KnownMachine, link?: Link): string[] {
  const hosts = [
    ...k.addresses,
    ...(link?.addresses ?? []),
    ...(link?.host ? [link.host] : []),
    ...(k.self ? [hostname()] : []),
  ];
  const short = hosts.filter((h) => !isIp(h)).map((h) => h.split(".")[0] ?? h);
  return [
    ...new Set([k.label, shortId(k.fp), k.fp, ...hosts, ...short].map((n) => n.toLowerCase())),
  ];
}

const named = (ks: KnownMachine[]) => ks.map((k) => `${k.label} (${shortId(k.fp)})`).join(", ");

/** The machine `name` means: its label, a host name or address, its short id – exactly, else a unique prefix;
 *  case-insensitive. Ambiguous or unknown: an error naming the candidates. */
export function resolveMachine(
  name: string,
  known: KnownMachine[],
  links: Link[] = [],
): KnownMachine {
  const q = name.trim().toLowerCase();
  const all = known.map((k) => ({ k, names: namesOf(k, linkOf(k, links)) }));
  const exact = all.filter((x) => x.names.includes(q));
  const hits = exact.length ? exact : all.filter((x) => q && x.names.some((n) => n.startsWith(q)));
  const [hit] = hits;
  if (hit && hits.length === 1) return hit.k;
  if (hits.length)
    throw new GateError(
      "ambiguous_machine",
      `„${name}“ passt auf mehrere Rechner: ${named(hits.map((x) => x.k))} – Name oder Kennung genauer angeben (list_machines).`,
    );
  throw new GateError(
    "unknown_machine",
    `Kein Rechner „${name}“ – bekannt: ${named(known)} (list_machines).`,
  );
}

// ---- keys ----

const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");

function publicOfSeed(seed: Buffer): Buffer {
  const key = createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519, seed]),
    format: "der",
    type: "pkcs8",
  });
  return Buffer.from(createPublicKey(key).export({ format: "jwk" }).x as string, "base64url");
}

const PEM_BEGIN = "-----BEGIN OPENSSH PRIVATE KEY-----";
const PEM_END = "-----END OPENSSH PRIVATE KEY-----";
const MAGIC = "openssh-key-v1\0";

/** An Ed25519 seed as the private key file `ssh -i` reads (openssh-key-v1, unencrypted). */
export function openSshPrivateKey(seed: Buffer, comment: string): string {
  const str = (s: string | Uint8Array) => sshString(typeof s === "string" ? Buffer.from(s) : s);
  const pub = publicOfSeed(seed);
  const blob = Buffer.concat([str("ssh-ed25519"), str(pub)]);
  const check = randomBytes(4);
  const secret = Buffer.concat([
    check,
    check,
    str("ssh-ed25519"),
    str(pub),
    str(Buffer.concat([seed, pub])),
    str(comment),
  ]);
  const pad = Buffer.from(Array.from({ length: (8 - (secret.length % 8)) % 8 }, (_, i) => i + 1));
  const count = Buffer.alloc(4);
  count.writeUInt32BE(1);
  const body = Buffer.concat([
    Buffer.from(MAGIC),
    str("none"),
    str("none"),
    str(""),
    count,
    str(blob),
    str(Buffer.concat([secret, pad])),
  ]);
  const lines = body.toString("base64").match(/.{1,70}/g) ?? [];
  return `${PEM_BEGIN}\n${lines.join("\n")}\n${PEM_END}\n`;
}

/** The public key line of a key file openSshPrivateKey wrote: the public half is in its header. */
function publicLineOfKeyFile(text: string): string | undefined {
  const raw = Buffer.from(
    text.replace(PEM_BEGIN, "").replace(PEM_END, "").replace(/\s+/g, ""),
    "base64",
  );
  if (raw.subarray(0, MAGIC.length).toString() !== MAGIC) return undefined;
  let at = MAGIC.length;
  const next = () => {
    const len = raw.readUInt32BE(at);
    const value = raw.subarray(at + 4, at + 4 + len);
    at += 4 + len;
    return value;
  };
  try {
    next(); // cipher
    next(); // kdf
    next(); // kdf options
    at += 4; // number of keys
    return `ssh-ed25519 ${next().toString("base64")}`;
  } catch {
    return undefined;
  }
}

/** This hollr's own device key, made once under the lock; its public line read from the key itself. */
export function ownKey(): { file: string; publicLine: string } {
  const file = keyFile();
  const read = () => {
    try {
      return publicLineOfKeyFile(readFileSync(file, "utf8"));
    } catch {
      return undefined;
    }
  };
  const publicLine =
    read() ??
    locked(() => {
      const made = read();
      if (made) return made;
      const { seed, publicLine: line } = newBootstrapKey();
      writePrivate(file, openSshPrivateKey(seed, `hollr@${hostname()}`));
      return line;
    });
  return { file, publicLine };
}

// ---- links ----

export function loadLinks(): Link[] {
  try {
    const raw = JSON.parse(readFileSync(linksFile(), "utf8")) as { links?: Link[] };
    return (raw.links ?? []).filter(
      (l) =>
        isStr(l?.fp) &&
        isStr(l.device) &&
        isStr(l.user) &&
        Number.isInteger(l.port) &&
        Array.isArray(l.addresses),
    );
  } catch {
    return [];
  }
}

/** Changes the links under the lock: `edit` gets them and returns them changed. */
function editLinks(edit: (links: Link[]) => Link[]) {
  locked(() =>
    writePrivate(linksFile(), `${JSON.stringify({ links: edit(loadLinks()) }, null, 2)}\n`),
  );
}

// ---- ssh ----

const HOST_RE = /^[A-Za-z0-9][A-Za-z0-9.:%_-]{0,252}$/;
const USER_RE = /^[A-Za-z_][A-Za-z0-9._-]{0,63}$/;
/** a gate command line: the command and plain words (pane ids, numbers, key names) – nothing a shell would read */
const COMMAND_RE = /^[a-z]+( [\w:.@+,=/-]+)*$/;

const isTailscale = (a: string) =>
  isTailscaleIp(a) || /\.ts\.net$/i.test(a) || /^fd7a:115c:a1e0:/i.test(a);

/** The order to try a machine's addresses: the one that answered last, Tailscale, then the rest as listed. */
export function addressOrder(addresses: string[], last?: string): string[] {
  const usable = [...new Set(addresses)].filter((a) => HOST_RE.test(a));
  return [
    ...new Set([
      ...(last && usable.includes(last) ? [last] : []),
      ...usable.filter(isTailscale),
      ...usable,
    ]),
  ];
}

/** `-o` value: ssh splits them at blanks unless quoted. */
const optPath = (p: string) => (/\s/.test(p) ? `"${p}"` : p);

/** A folder only this user can use (a socket there is a login to another machine). */
function privateDir(path: string): boolean {
  try {
    mkdirSync(path, { recursive: true, mode: 0o700 });
    const s = lstatSync(path);
    if (!s.isDirectory() || s.uid !== process.getuid?.()) return false;
    if (s.mode & 0o077) chmodSync(path, 0o700);
    return true;
  } catch {
    return false;
  }
}

/** ssh binds `<path>.<16 random characters>` first; a socket path must stay below ~104 bytes (macOS) */
const SOCKET_ROOM = 100 - 17;

/**
 * Where the shared ssh connection to one machine address lives: under the state dir, or – when that path is too
 * long for a socket – in a private folder under the temp dir; undefined (no sharing) when neither fits.
 */
export function controlPath(alias: string, user: string, address: string, port: number) {
  const name = createHash("sha256")
    .update(`${alias} ${user} ${address} ${port}`)
    .digest("hex")
    .slice(0, 16);
  for (const base of [join(dir(), "cm"), join(tmpdir(), `hollr-cm-${process.getuid?.() ?? 0}`)]) {
    const path = join(base, name);
    if (Buffer.byteLength(path) < SOCKET_ROOM && privateDir(base)) return path;
  }
  return undefined;
}

/**
 * The ssh command for one gate call: this hollr's key only (no agent, no other identity – the other machine must
 * see this key, which only runs `hollr gate --peer` there), no config file, the host key checked against the pinned
 * one. `controlPath`: share one connection per machine address, kept a minute after its last use; without, none.
 * No shell reads it here; on the other side sshd hands the command line to `hollr gate` as SSH_ORIGINAL_COMMAND, and
 * it is checked to hold nothing but plain words in case it ever met a shell.
 */
export function sshArgv(o: {
  key: string;
  knownHosts: string;
  alias: string;
  user: string;
  address: string;
  port: number;
  connectTimeoutS: number;
  command: string;
  controlPath?: string;
}): string[] {
  if (!HOST_RE.test(o.address))
    throw new GateError("bad_request", `Ungültige Adresse „${o.address}“.`);
  if (!USER_RE.test(o.user)) throw new GateError("bad_request", `Ungültiger Benutzer „${o.user}“.`);
  if (!COMMAND_RE.test(o.command))
    throw new GateError("bad_request", `Ungültiger Gate-Befehl „${o.command}“.`);
  if (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535)
    throw new GateError("bad_request", `Ungültiger Port ${o.port}.`);
  const sharing = o.controlPath
    ? [
        "-o",
        "ControlMaster=auto",
        "-o",
        "ControlPersist=60",
        "-o",
        `ControlPath=${optPath(o.controlPath)}`,
      ]
    : ["-o", "ControlMaster=no", "-o", "ControlPath=none"];
  return [
    "ssh",
    "-F",
    "none",
    "-T",
    "-i",
    o.key,
    "-o",
    "IdentitiesOnly=yes",
    "-o",
    "IdentityAgent=none",
    "-o",
    "BatchMode=yes",
    "-o",
    `ConnectTimeout=${o.connectTimeoutS}`,
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    `UserKnownHostsFile=${optPath(o.knownHosts)}`,
    "-o",
    "GlobalKnownHostsFile=/dev/null",
    "-o",
    `HostKeyAlias=${o.alias}`,
    "-o",
    "UpdateHostKeys=no",
    ...sharing,
    "-o",
    "ClearAllForwardings=yes",
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "LogLevel=ERROR",
    "-p",
    String(o.port),
    "-l",
    o.user,
    o.address,
    o.command,
  ];
}

/** ssh never got a session: nothing ran there, another address may be tried */
const NO_SESSION_RE =
  /connect to host|could not resolve hostname|connection refused|operation timed out|connection timed out|banner exchange|kex_exchange_identification|no route to host|network is unreachable/i;

/** Why ssh itself failed (exit 255): the host key, the key refused, no session at all – or anything else, after
 *  which the command may have run and must not run again. */
export function sshFailure(stderr: string): "host_key" | "denied" | "no_session" | "other" {
  if (/host key verification failed|remote host identification has changed/i.test(stderr))
    return "host_key";
  if (/permission denied/i.test(stderr)) return "denied";
  if (NO_SESSION_RE.test(stderr)) return "no_session";
  return "other";
}

const lastLine = (stderr: string) => stderr.trim().split("\n").at(-1) ?? "";

/** The machine's host keys ("type base64") as an address serves them; empty when it does not answer. */
async function scanHostKeys(
  address: string,
  port: number,
  signal?: AbortSignal,
): Promise<string[]> {
  const proc = Bun.spawn(
    ["ssh-keyscan", "-T", "5", "-p", String(port), "-t", "ed25519,ecdsa,rsa", address],
    { env: Bun.env, stdout: "pipe", stderr: "ignore", stdin: "ignore" },
  );
  const onAbort = () => proc.kill();
  signal?.addEventListener("abort", onAbort);
  try {
    const out = await new Response(proc.stdout).text();
    await proc.exited;
    return out
      .split("\n")
      .filter((l) => l.trim() && !l.startsWith("#"))
      .map((l) => l.trim().split(/\s+/).slice(1, 3).join(" "))
      .filter((l) => /^[\w@.-]+ [A-Za-z0-9+/=]+$/.test(l));
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Pins host keys under `alias` and drops what was pinned under `drop` (and before under `alias`). */
function pinHostKeys(alias: string, keys: string[], drop: string[] = []) {
  locked(() => {
    let kept: string[] = [];
    try {
      kept = readFileSync(knownHostsFile(), "utf8")
        .split("\n")
        .filter((l) => l.trim() && ![alias, ...drop].some((a) => l.startsWith(`${a} `)));
    } catch {}
    writePrivate(
      knownHostsFile(),
      `${[...kept, ...keys.map((k) => `${alias} ${k}`)].join("\n")}\n`,
    );
  });
}

/** Ends the shared connections to a link's addresses (a link replaced or dropped must not live on in them). */
export function closeConnections(link: Link) {
  for (const address of addressOrder(link.addresses, link.address)) {
    const path = controlPath(hostAlias(link.fp), link.user, address, link.port);
    if (!path || !existsSync(path)) continue;
    Bun.spawnSync(
      ["ssh", "-F", "none", "-o", `ControlPath=${optPath(path)}`, "-O", "exit", address],
      {
        env: Bun.env,
        stdout: "ignore",
        stderr: "ignore",
      },
    );
  }
}

// ---- linking ----

function checkPayload(url: string): PairingPayload {
  let p: PairingPayload;
  try {
    p = parsePayloadUrl(url);
  } catch {
    throw new GateError("bad_link", "Kein gültiger Kopplungs-Link (hollr://pair?c=…).");
  }
  const ok =
    p &&
    Array.isArray(p.a) &&
    p.a.every(isStr) &&
    Number.isInteger(p.p) &&
    isStr(p.u) &&
    USER_RE.test(p.u) &&
    isStr(p.fp) &&
    isStr(p.s) &&
    Buffer.from(p.s, "base64url").length === 32 &&
    typeof p.e === "number";
  if (!ok) throw new GateError("bad_link", "Der Kopplungs-Link ist unvollständig.");
  return p;
}

const ENROLL_ERRORS: Record<string, string> = {
  denied: "wurde dort abgelehnt",
  not_confirmed: "wurde dort nicht rechtzeitig bestätigt",
  busy: "wartet dort schon auf die Bestätigung einer anderen Kopplung",
  expired: "ist abgelaufen oder schon benutzt",
  unknown_pairing: "ist abgelaufen oder schon benutzt",
};

const relinkText = (label: string) =>
  `auf ${label} \`hollr pair --link\`, hier \`hollr link_machine --link <Link>\``;

/**
 * Enrolls this hollr's key with a pairing link as a peer key: checks the other machine's host key against the link's
 * fingerprint, connects with the link's one-time key, hands over this hollr's public key and records the link –
 * replacing an earlier link of the same machine (same fingerprint, the machine `named`, or the same host name),
 * its pin and its shared connections. `expectFp`: the machine an invite was for. `hollr pair --link` in a terminal
 * there asks first: this waits for the answer.
 */
export async function enrollLink(
  url: string,
  opts: {
    view: MachinesView;
    expectFp?: string;
    named?: KnownMachine;
    signal?: AbortSignal;
  },
): Promise<Link> {
  const p = checkPayload(url);
  // the name the user's apps know it by, else the one it gave itself
  const label =
    opts.named?.label ?? opts.view.machines.find((m) => m.fp === p.fp)?.label ?? (p.l || p.fp);
  if (p.e * 1000 < Date.now())
    throw new GateError(
      "link_expired",
      `Der Kopplungs-Link für ${label} ist abgelaufen – dort neu: hollr pair --link`,
    );
  if (opts.expectFp && p.fp !== opts.expectFp)
    throw new GateError(
      "wrong_machine",
      `Der Kopplungs-Link gehört zu ${p.l || p.fp} (${shortId(p.fp)}), nicht zum genannten Rechner.`,
    );
  const before = loadLinks();
  const named = opts.named;
  // a link with another fingerprint than the one the list has: the machine got a new host key – but only when the
  // link is the machine's own (it names itself by one of the names the machine is known by)
  if (
    named &&
    named.fp !== p.fp &&
    !namesOf(named, linkOf(named, before)).includes((p.l || "").toLowerCase())
  )
    throw new GateError(
      "wrong_machine",
      `Der Kopplungs-Link gehört zu ${p.l || p.fp} (${shortId(p.fp)}), nicht zu ${named.label}.`,
    );
  if (p.fp === ownFingerprint())
    throw new GateError("self", "Der Kopplungs-Link gehört zu diesem Rechner selbst.");
  const own = ownKey();
  const alias = hostAlias(p.fp);
  const tried: string[] = [];
  for (const address of addressOrder(p.a)) {
    const keys = await scanHostKeys(address, p.p, opts.signal);
    if (!keys.length) {
      tried.push(`${address}: keine Antwort`);
      continue;
    }
    const match = keys.filter((k) => fingerprintOfLine(k) === p.fp);
    if (!match.length) {
      // another machine (or someone in between) answers there: never connect to it
      tried.push(`${address}: anderer Host-Key`);
      continue;
    }
    pinHostKeys(alias, match);
    const boot = join(dir(), `boot-${randomBytes(6).toString("hex")}`);
    writePrivate(boot, openSshPrivateKey(Buffer.from(p.s, "base64url"), "hollr-link"));
    let result: GateChildResult;
    try {
      result = await gateChild(
        // the one-time key's own connection: never shared, never kept
        sshArgv({
          key: boot,
          knownHosts: knownHostsFile(),
          alias,
          user: p.u,
          address,
          port: p.p,
          connectTimeoutS: 8,
          command: "enroll",
        }),
        Bun.env,
        { pub: own.publicLine, name: `hollr auf ${hostname()}`, kind: "peer" },
        // a terminal there may ask the user first (up to two minutes)
        { timeoutMs: 150_000, signal: opts.signal },
      );
    } finally {
      rmSync(boot, { force: true });
    }
    const { reply, code, stderr } = result;
    const device = textOf(reply, "device");
    const refused = textOf(reply, "error");
    if (reply && typeof reply === "object" && "ok" in reply && reply.ok === true && device) {
      const replaced = before.filter(
        (l) =>
          l.fp === p.fp ||
          (named && linkOf(named, [l])) ||
          (!!l.host && !!p.l && l.host.toLowerCase() === p.l.toLowerCase()),
      );
      const listFp =
        named && named.fp !== p.fp ? named.fp : replaced.find((l) => l.fp !== p.fp)?.fp;
      const link: Link = {
        fp: p.fp,
        ...(listFp ? { replaces: replaced.find((l) => l.fp === listFp)?.replaces ?? listFp } : {}),
        label,
        device,
        user: p.u,
        port: p.p,
        addresses: p.a,
        address,
        linkedAt: Date.now(),
      };
      for (const old of replaced) closeConnections(old);
      editLinks((links) => [...links.filter((l) => !replaced.some((r) => r.fp === l.fp)), link]);
      pinHostKeys(
        alias,
        match,
        replaced.filter((l) => l.fp !== p.fp).map((l) => hostAlias(l.fp)),
      );
      log("remote", `linked ${label} (${shortId(p.fp)}) as device ${device} via ${address}`);
      const session: Session = { address, saved: address };
      const hello = await remoteGate(knownOf(link), link, session, "hello", undefined, {
        timeoutMs: 15_000,
        signal: opts.signal,
      }).catch(() => undefined);
      const host = textOf(hello, "host");
      if (!host) return link;
      const withHost = { ...link, host };
      editLinks((links) => links.map((l) => (l.fp === link.fp ? withHost : l)));
      return withHost;
    }
    if (reply !== undefined)
      throw new GateError(
        "link_failed",
        `Die Kopplung mit ${label} ${ENROLL_ERRORS[refused ?? ""] ?? `ist fehlgeschlagen: ${refused ?? "?"}`}${refused === "expired" || refused === "unknown_pairing" ? " – dort neu: hollr pair --link" : ""}.`,
      );
    const failure = code === 255 ? sshFailure(stderr) : "other";
    if (failure === "denied")
      throw new GateError(
        "link_failed",
        `Der Kopplungs-Link für ${label} ist abgelaufen oder schon benutzt – dort neu: hollr pair --link`,
      );
    if (failure !== "no_session")
      throw new GateError("link_failed", stderr.trim().slice(-500) || `exit ${code}`);
    tried.push(`${address}: ${lastLine(stderr) || "keine Verbindung"}`);
  }
  throw new GateError("unreachable", `${label} ist nicht erreichbar – ${tried.join("; ")}`);
}

const knownOf = (l: Link): KnownMachine => ({
  fp: l.fp,
  label: l.label,
  addresses: l.addresses,
  port: l.port,
  user: l.user,
  self: false,
});

/** This hollr no longer waits for machine `fp`: its request (and an invite left for it) goes. */
async function withdraw(gate: LocalGate, fp: string) {
  const own = ownFingerprint();
  if (own) await gate("machines", { op: "withdraw", fp, install: installId(own) });
}

/** Takes the invites the user's apps left for this hollr: enrolls with one per machine not linked yet, drops the
 *  rest (a machine linked meanwhile is never enrolled twice). */
export async function takeInvites(
  gate: LocalGate,
  view: MachinesView,
  signal?: AbortSignal,
): Promise<Link[]> {
  const own = ownFingerprint();
  if (!own) return [];
  const taken = listOf(await gate("machines", { op: "take", install: installId(own) }), "taken");
  const linked: Link[] = [];
  const done = new Set<string>();
  for (const invite of taken) {
    const fp = textOf(invite, "fp");
    const url = textOf(invite, "url");
    if (!fp || !url) continue;
    if (done.has(fp) || linkOf({ fp }, loadLinks())) {
      log("remote", `invite for ${shortId(fp)}: linked already – dropped`);
    } else {
      done.add(fp);
      try {
        linked.push(await enrollLink(url, { view, expectFp: fp, signal }));
      } catch (err) {
        log("remote", `invite for ${shortId(fp)}: ${err instanceof Error ? err.message : err}`);
        continue;
      }
    }
    await withdraw(gate, fp);
  }
  return linked;
}

/** Asks the user's apps for a pairing link to machine `fp` (machines.ts `request`). */
async function requestLink(gate: LocalGate, fp: string) {
  const own = ownFingerprint();
  if (!own)
    throw new GateError(
      "no_host_key",
      "Dieser Rechner hat keinen SSH-Host-Key unter /etc/ssh – ohne ihn kann ihn keine App vermitteln.",
    );
  await gate("machines", {
    op: "request",
    fp,
    install: installId(own),
    name: `hollr auf ${hostname()}`,
  });
}

const waitingText = (label: string) =>
  `Eine App, die mit ${label} gekoppelt ist (Desktop oder iPhone), vermittelt die Verbindung, sobald sie läuft; link_machine oder der nächste schreibende Aufruf mit machine ${label} nimmt sie an. Sofort geht es mit einem Link: ${relinkText(label)}.`;

/** What a call that may not link says about a machine that is not linked yet. */
function notLinkedReadOnly(k: KnownMachine, view: MachinesView): GateError {
  const state = view.invited.includes(k.fp)
    ? " Eine Einladung liegt bereit:"
    : view.requested.includes(k.fp)
      ? " Die Apps sind schon gefragt; danach:"
      : "";
  return new GateError(
    "not_linked",
    `Noch keine Verbindung zu ${k.label} – ein lesender Aufruf verbindet nicht.${state} hollr link_machine --machine ${k.label} verbindet (oder sofort mit einem Link: ${relinkText(k.label)}).`,
  );
}

/** The link to `k`: recorded, or – when the call may link – from an invite that has arrived; else the apps are asked
 *  and the call fails saying what happens next. */
async function linkFor(
  k: KnownMachine,
  o: { gate: LocalGate; view: MachinesView; mayLink: boolean; signal?: AbortSignal },
): Promise<Link> {
  const have = linkOf(k, loadLinks());
  if (have) return have;
  if (!o.mayLink) throw notLinkedReadOnly(k, o.view);
  await takeInvites(o.gate, o.view, o.signal);
  const now = linkOf(k, loadLinks());
  if (now) return now;
  await requestLink(o.gate, k.fp);
  throw new GateError("not_linked", `Noch keine Verbindung zu ${k.label}. ${waitingText(k.label)}`);
}

// ---- the remote gate ----

/** The address that answered in this run, and the one links.json has (written only when they differ). */
interface Session {
  address?: string;
  saved?: string;
}

/** One gate command on machine `k` over ssh: the reply, or a GateError like the local gate's. Tries the next address
 *  only when ssh never got a session on this one: a command must never run twice. */
export async function remoteGate(
  k: KnownMachine,
  link: Link,
  session: Session,
  command: string,
  body?: unknown,
  opts: { timeoutMs?: number; signal?: AbortSignal; connectTimeoutS?: number } = {},
): Promise<unknown> {
  const { file } = ownKey();
  const alias = hostAlias(link.fp);
  const deadline = Date.now() + (opts.timeoutMs ?? 120_000);
  const tried: string[] = [];
  const otherKey: string[] = [];
  let why = "";
  for (const address of addressOrder([...link.addresses, ...k.addresses], session.address)) {
    const left = deadline - Date.now();
    if (left <= 0) throw new GateError("timeout");
    const { reply, code, stderr } = await gateChild(
      sshArgv({
        key: file,
        knownHosts: knownHostsFile(),
        alias,
        user: link.user,
        address,
        port: link.port,
        connectTimeoutS: opts.connectTimeoutS ?? 8,
        command,
        controlPath: controlPath(alias, link.user, address, link.port),
      }),
      Bun.env,
      body,
      { timeoutMs: left, signal: opts.signal },
    );
    if (reply !== undefined) {
      session.address = address;
      if (session.saved !== address) {
        session.saved = address;
        editLinks((links) => links.map((l) => (l.fp === link.fp ? { ...l, address } : l)));
      }
      const error = gateErrorOf(reply);
      // an older hollr there does not know the command
      if (error === "not_allowed" && !command.startsWith("hello"))
        throw await tooOld(k, link, session);
      if (error) throw new GateError(error);
      return reply;
    }
    if (code !== 255)
      throw new GateError("gate_failed", stderr.trim().slice(-500) || `exit ${code}`);
    const failure = sshFailure(stderr);
    if (failure === "denied") {
      editLinks((links) => links.filter((l) => l.fp !== link.fp));
      log("remote", `${k.label}: key refused, link dropped`);
      throw new GateError(
        "not_linked",
        `${k.label} lässt den Schlüssel dieses Rechners nicht mehr zu (dort widerrufen?) – neu verbinden: hollr link_machine --machine ${k.label}`,
      );
    }
    if (failure === "other")
      // the session may have started: the command must not run a second time on another address
      throw new GateError(
        "unreachable",
        `${k.label} (${address}): ${lastLine(stderr) || `ssh exit ${code}`}`,
      );
    // another key at this address (another machine, or someone in between): never there, maybe at the next one
    if (failure === "host_key") otherKey.push(address);
    else {
      tried.push(address);
      why = lastLine(stderr);
    }
  }
  if (otherKey.length)
    throw new GateError(
      "host_key_changed",
      `Unter ${otherKey.join(", ")} antwortet ${k.label} mit einem anderen Host-Key als beim Verbinden geprüft – die Verbindung bleibt zu${tried.length ? `, ${tried.join(", ")} antwortet nicht` : ""}. Ist ${k.label} neu aufgesetzt: ${relinkText(k.label)}.`,
    );
  throw new GateError(
    "unreachable",
    `${k.label} ist nicht erreichbar (${tried.join(", ") || "keine Adresse"})${why ? `: ${why}` : ""}.`,
  );
}

async function tooOld(k: KnownMachine, link: Link, session: Session): Promise<GateError> {
  const hello = await remoteGate(k, link, session, "hello", undefined, {
    timeoutMs: 15_000,
  }).catch(() => undefined);
  const known = textOf(hello, "hollr");
  return new GateError(
    "too_old",
    `hollr auf ${k.label} ist zu alt${known ? ` (Version ${known})` : ""} für diesen Befehl – aktualisieren: hollr update_tool hollr --machine ${k.label}`,
  );
}

/** Another machine's gate, as runTool hands it to a tool. */
export interface RemoteGate {
  label: string;
  gate(
    command: string,
    body?: unknown,
    opts?: { timeoutMs?: number; signal?: AbortSignal },
  ): Promise<unknown>;
}

/**
 * The machine `name` names, ready for gate calls – undefined when it is this one. `mayLink` (a writing call on a
 * server that is not read-only): takes an invite the apps left, or asks them for one. The address that answers is
 * kept for the whole run.
 */
export async function remoteTarget(
  name: string,
  o: { gate: LocalGate; mayLink: boolean; signal?: AbortSignal },
): Promise<RemoteGate | undefined> {
  const view = await machinesView(o.gate);
  const links = loadLinks();
  const k = resolveMachine(name, knownMachines(view, links), links);
  if (k.self) return undefined;
  const link = await linkFor(k, { ...o, view });
  const session: Session = { address: link.address, saved: link.address };
  return {
    label: k.label,
    gate: (command, body, opts) => remoteGate(k, link, session, command, body, opts),
  };
}

// ---- the two tools of their own ----

/** Some address of the machine accepts TCP on its ssh port (for machines not linked: no gate to ask). */
function answers(addresses: string[], port: number, timeoutMs: number): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const usable = addresses.filter((a) => HOST_RE.test(a));
  let open = usable.length;
  const done = (ok: boolean) => {
    clearTimeout(timer);
    for (const s of sockets) s.destroy();
    resolve(ok);
  };
  const timer = setTimeout(() => done(false), timeoutMs);
  const sockets = usable.map((host) =>
    createConnection({ host, port })
      .once("connect", () => done(true))
      .once("error", () => {
        if (--open === 0) done(false);
      }),
  );
  if (!open) done(false);
  return promise;
}

const PROBE_MS = 6000;

export interface MachineRow {
  name: string;
  id: string;
  self: boolean;
  /** tools can run there (this machine always) */
  linked: boolean;
  /** this hollr asked the user's apps for a link and waits for one */
  requested?: boolean;
  /** an app left a link for it: link_machine (or a writing call with machine) takes it */
  invited?: boolean;
  user: string;
  addresses: string[];
  host?: string;
  online?: boolean;
  version?: string | null;
  error?: string;
}

/** list_machines: this machine and every other of the user's; with `probe`, who answers and with which hollr.
 *  Reads only: an invite waiting stays where it is. */
export async function listMachines(o: {
  probe: boolean;
  gate: LocalGate;
  signal?: AbortSignal;
}): Promise<{ machines: MachineRow[] }> {
  const view = await machinesView(o.gate);
  const links = loadLinks();
  const rows = knownMachines(view, links).map((k) => {
    const link = linkOf(k, links);
    const waiting = !k.self && !link;
    const row: MachineRow = {
      name: k.label,
      id: shortId(k.fp),
      self: k.self,
      linked: k.self || !!link,
      ...(waiting && view.requested.includes(k.fp) ? { requested: true } : {}),
      ...(waiting && view.invited.includes(k.fp) ? { invited: true } : {}),
      user: link?.user ?? k.user,
      addresses: k.addresses,
      ...(link?.host ? { host: link.host } : {}),
    };
    return { k, link, row };
  });
  if (!o.probe) return { machines: rows.map((r) => r.row) };
  const probe = async ({ k, link, row }: (typeof rows)[number]): Promise<MachineRow> => {
    try {
      if (k.self)
        return {
          ...row,
          online: true,
          version: textOf(await o.gate("hello", undefined, { timeoutMs: 10_000 }), "hollr") ?? null,
        };
      if (link) {
        const hello = await remoteGate(
          k,
          link,
          { address: link.address, saved: link.address },
          "hello",
          undefined,
          { timeoutMs: PROBE_MS, connectTimeoutS: 3, signal: o.signal },
        );
        const host = textOf(hello, "host");
        return {
          ...row,
          online: true,
          version: textOf(hello, "hollr") ?? null,
          ...(host ? { host } : {}),
        };
      }
      return { ...row, online: await answers(k.addresses, k.port, 3000), version: null };
    } catch (err) {
      const offline = err instanceof GateError && ["unreachable", "timeout"].includes(err.code);
      return {
        ...row,
        online: !offline,
        version: null,
        ...(offline ? {} : { error: err instanceof Error ? err.message : String(err) }),
        ...(err instanceof GateError && err.code === "not_linked" ? { linked: false } : {}),
      };
    }
  };
  return { machines: await Promise.all(rows.map(probe)) };
}

/** link_machine: with a pairing link at once (replacing an earlier link of that machine); without, an invite the
 *  apps left, else the apps are asked for one. A machine linked either way is no longer asked for. */
export async function linkMachine(
  a: { machine?: string; link?: string },
  o: { gate: LocalGate; signal?: AbortSignal },
): Promise<Record<string, unknown>> {
  const view = await machinesView(o.gate);
  const links = loadLinks();
  const target = a.machine
    ? resolveMachine(a.machine, knownMachines(view, links), links)
    : undefined;
  if (target?.self)
    throw new GateError(
      "self",
      `${target.label} ist dieser Rechner – Werkzeuge ohne machine laufen hier.`,
    );
  const done = (l: Link, already = false) => ({
    linked: true,
    ...(already ? { already: true } : {}),
    machine: l.label,
    id: shortId(l.fp),
    device: l.device,
    address: l.address,
    revoke: `auf ${l.label}: hollr revoke ${l.device}`,
  });
  if (a.link) {
    const link = await enrollLink(a.link, { view, named: target, signal: o.signal });
    for (const fp of new Set([link.fp, link.replaces, target?.fp].filter(isStr)))
      await withdraw(o.gate, fp);
    return done(link);
  }
  if (!target)
    throw new GateError(
      "bad_request",
      "machine (Name oder Kennung aus list_machines) oder link (von hollr pair --link) angeben.",
    );
  const have = linkOf(target, links);
  if (have) {
    // a request left from before the link (an older hollr kept it) goes too
    if (view.requested.includes(target.fp)) await withdraw(o.gate, target.fp);
    return done(have, true);
  }
  const taken = linkOf(target, await takeInvites(o.gate, view, o.signal));
  if (taken) return done(taken);
  await requestLink(o.gate, target.fp);
  return {
    linked: false,
    requested: true,
    machine: target.label,
    id: shortId(target.fp),
    next: waitingText(target.label),
  };
}
