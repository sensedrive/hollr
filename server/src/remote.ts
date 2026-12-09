// Every machine of the user, from any one of them: the tools of `hollr mcp` and the CLI take `machine` and then run
// their gate command on that machine over ssh (mcp.ts runTool), the way the apps do it.
//
// Linking: this hollr has its own device key (<state>/remote/id_ed25519) and enrolls it on the other machine with a
// one-time pairing link – exactly as an app pairs –, so the key there runs `hollr gate` and nothing else, shows in
// `hollr devices` as „hollr auf <host>“ and goes with `hollr revoke`. The link comes from the user (`hollr pair --link`
// on that machine, link_machine {link}) or from the user's apps: this machine writes a pairing `request` for the
// other one into its own machines.json, and an app paired with both answers it with an `invite` (machines.ts), which
// the next call here takes. The other machine's host key is checked against the fingerprint the pairing carries and
// pinned in <state>/remote/known_hosts; ssh never accepts a key it has not seen.
import { createPrivateKey, createPublicKey, randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createConnection } from "node:net";
import { hostname, userInfo } from "node:os";
import { join } from "node:path";
import { type GateChildResult, gateChild, gateErrorOf } from "./gatechild";
import { stateDir } from "./hiddenspaces";
import { log } from "./log";
import { loadMachines, machines } from "./machines";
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

/** This machine's link to another one: what enrolling there gave, and how it was reached last. */
export interface Link {
  /** the other machine's host key fingerprint, checked when linking */
  fp: string;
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

const dir = () => join(stateDir(), "remote");
const keyFile = () => join(dir(), "id_ed25519");
const knownHostsFile = () => join(dir(), "known_hosts");
const linksFile = () => join(dir(), "links.json");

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

// ---- names ----

/** A stable short form of a host key fingerprint: the first 8 hex digits of its hash. */
export function shortId(fp: string): string {
  const b64 = fp.startsWith("SHA256:") ? fp.slice(7) : "";
  const raw = b64 ? Buffer.from(b64, "base64") : new Bun.CryptoHasher("sha256").update(fp).digest();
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

export function knownMachines(links: Link[] = loadLinks()): KnownMachine[] {
  const own = ownFingerprint();
  const list = loadMachines().machines;
  const removed = new Set(list.filter((m) => m.removed).map((m) => m.fp));
  const live = list.filter((m) => !m.removed);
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
  const extra = links
    .filter((l) => l.fp !== own && !removed.has(l.fp) && !live.some((m) => m.fp === l.fp))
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
  const all = known.map((k) => ({
    k,
    names: namesOf(
      k,
      links.find((l) => l.fp === k.fp),
    ),
  }));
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
    Buffer.from("openssh-key-v1\0"),
    str("none"),
    str("none"),
    str(""),
    count,
    str(blob),
    str(Buffer.concat([secret, pad])),
  ]);
  const lines = body.toString("base64").match(/.{1,70}/g) ?? [];
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${lines.join("\n")}\n-----END OPENSSH PRIVATE KEY-----\n`;
}

/** This hollr's own device key, made once. */
export function ownKey(): { file: string; publicLine: string } {
  const file = keyFile();
  if (!existsSync(file) || !existsSync(`${file}.pub`)) {
    const { seed, publicLine } = newBootstrapKey();
    writePrivate(file, openSshPrivateKey(seed, `hollr@${hostname()}`));
    writeFileSync(`${file}.pub`, `${publicLine} hollr@${hostname()}\n`, { mode: 0o644 });
  }
  return {
    file,
    publicLine: readFileSync(`${file}.pub`, "utf8").trim().split(/\s+/).slice(0, 2).join(" "),
  };
}

// ---- links ----

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** A text field of a gate reply, if it has one. */
const textOf = (reply: unknown, key: string): string | undefined => {
  if (!reply || typeof reply !== "object" || !(key in reply)) return undefined;
  const value: unknown = Reflect.get(reply, key);
  return isStr(value) ? value : undefined;
};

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

function saveLink(link: Link | { fp: string; drop: true }) {
  const rest = loadLinks().filter((l) => l.fp !== link.fp);
  writePrivate(
    linksFile(),
    `${JSON.stringify({ links: "drop" in link ? rest : [...rest, link] }, null, 2)}\n`,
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

/**
 * The ssh command for one gate call: this hollr's key only (no agent, no other identity – the other machine must
 * see this key, which only runs `hollr gate` there), no config file, the host key checked against the pinned one.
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
}): string[] {
  if (!HOST_RE.test(o.address))
    throw new GateError("bad_request", `Ungültige Adresse „${o.address}“.`);
  if (!USER_RE.test(o.user)) throw new GateError("bad_request", `Ungültiger Benutzer „${o.user}“.`);
  if (!COMMAND_RE.test(o.command))
    throw new GateError("bad_request", `Ungültiger Gate-Befehl „${o.command}“.`);
  if (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535)
    throw new GateError("bad_request", `Ungültiger Port ${o.port}.`);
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
    "-o",
    "ControlMaster=no",
    "-o",
    "ControlPath=none",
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

/** ssh failed before the command ran: tell the reasons apart (exit 255 is ssh's own). */
function sshFailure(stderr: string): "host_key" | "denied" | "connect" {
  if (/host key verification failed|remote host identification has changed/i.test(stderr))
    return "host_key";
  if (/permission denied/i.test(stderr)) return "denied";
  return "connect";
}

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

/** Pins the machine's host keys under its alias (replacing what was pinned for it before). */
function pinHostKeys(alias: string, keys: string[]) {
  let kept: string[] = [];
  try {
    kept = readFileSync(knownHostsFile(), "utf8")
      .split("\n")
      .filter((l) => l.trim() && !l.startsWith(`${alias} `));
  } catch {}
  writePrivate(knownHostsFile(), `${[...kept, ...keys.map((k) => `${alias} ${k}`)].join("\n")}\n`);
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

/**
 * Enrolls this hollr's key with a pairing link: checks the other machine's host key against the link's fingerprint
 * (and `expectFp`, the machine it should be), connects with the link's one-time key, hands over this hollr's public
 * key and records the link. `hollr pair --link` in a terminal there asks first: this waits for the answer.
 */
export async function enrollLink(
  url: string,
  opts: { expectFp?: string; signal?: AbortSignal } = {},
): Promise<Link> {
  const p = checkPayload(url);
  // the name the user's apps know it by, else the one it gave itself
  const label = loadMachines().machines.find((m) => m.fp === p.fp)?.label || p.l || p.fp;
  if (p.e * 1000 < Date.now())
    throw new GateError(
      "link_expired",
      `Der Kopplungs-Link für ${label} ist abgelaufen – dort neu: hollr pair --link`,
    );
  if (opts.expectFp && p.fp !== opts.expectFp)
    throw new GateError(
      "wrong_machine",
      `Der Kopplungs-Link gehört zu ${label} (${shortId(p.fp)}), nicht zum genannten Rechner.`,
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
        { pub: own.publicLine, name: `hollr auf ${hostname()}` },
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
      const link: Link = {
        fp: p.fp,
        label,
        device,
        user: p.u,
        port: p.p,
        addresses: p.a,
        address,
        linkedAt: Date.now(),
      };
      saveLink(link);
      log("remote", `linked ${label} (${shortId(p.fp)}) as device ${device} via ${address}`);
      const hello = await remoteGate(knownOf(link), link, "hello", undefined, {
        timeoutMs: 15_000,
        signal: opts.signal,
      }).catch(() => undefined);
      const host = textOf(hello, "host");
      if (host) {
        const named = { ...link, host };
        saveLink(named);
        return named;
      }
      return link;
    }
    if (reply !== undefined)
      throw new GateError(
        "link_failed",
        `Die Kopplung mit ${label} ${ENROLL_ERRORS[refused ?? ""] ?? `ist fehlgeschlagen: ${refused ?? "?"}`}${refused === "expired" || refused === "unknown_pairing" ? " – dort neu: hollr pair --link" : ""}.`,
      );
    if (code === 255 && sshFailure(stderr) === "denied")
      throw new GateError(
        "link_failed",
        `Der Kopplungs-Link für ${label} ist abgelaufen oder schon benutzt – dort neu: hollr pair --link`,
      );
    if (code !== 255)
      throw new GateError("link_failed", stderr.trim().slice(-500) || `exit ${code}`);
    tried.push(`${address}: ${stderr.trim().split("\n").at(-1) ?? "keine Verbindung"}`);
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

/** Takes the invites the user's apps left for this hollr and enrolls with each. */
export async function takeInvites(signal?: AbortSignal): Promise<Link[]> {
  const own = ownFingerprint();
  if (!own) return [];
  const { taken = [] } = machines({ op: "take", install: installId(own) });
  const linked: Link[] = [];
  for (const invite of taken)
    try {
      linked.push(await enrollLink(invite.url, { expectFp: invite.fp, signal }));
    } catch (err) {
      log(
        "remote",
        `invite for ${shortId(invite.fp)}: ${err instanceof Error ? err.message : err}`,
      );
    }
  return linked;
}

/** Asks the user's apps for a pairing link to machine `fp` (machines.ts `request`). */
function requestLink(fp: string) {
  const own = ownFingerprint();
  if (!own)
    throw new GateError(
      "no_host_key",
      "Dieser Rechner hat keinen SSH-Host-Key unter /etc/ssh – ohne ihn kann ihn keine App vermitteln.",
    );
  machines({ op: "request", fp, install: installId(own), name: `hollr auf ${hostname()}` });
}

const waitingText = (label: string) =>
  `Eine App, die mit ${label} gekoppelt ist (Desktop oder iPhone), vermittelt die Verbindung, sobald sie läuft; der nächste Aufruf mit machine ${label} nimmt sie an. Sofort geht es mit einem Link: auf ${label} \`hollr pair --link\`, hier \`hollr link_machine --link <Link>\`.`;

/** The link to `k`: recorded, or from an invite that has arrived; else the apps are asked and the call fails. */
async function linkFor(k: KnownMachine, signal?: AbortSignal): Promise<Link> {
  const have = loadLinks().find((l) => l.fp === k.fp);
  if (have) return have;
  await takeInvites(signal);
  const now = loadLinks().find((l) => l.fp === k.fp);
  if (now) return now;
  requestLink(k.fp);
  throw new GateError("not_linked", `Noch keine Verbindung zu ${k.label}. ${waitingText(k.label)}`);
}

// ---- the remote gate ----

/** One gate command on machine `k` over ssh: the reply, or a GateError like the local gate's. */
export async function remoteGate(
  k: KnownMachine,
  link: Link,
  command: string,
  body?: unknown,
  opts: { timeoutMs?: number; signal?: AbortSignal; connectTimeoutS?: number } = {},
): Promise<unknown> {
  const { file } = ownKey();
  const deadline = Date.now() + (opts.timeoutMs ?? 120_000);
  const tried: string[] = [];
  let why = "";
  for (const address of addressOrder([...link.addresses, ...k.addresses], link.address)) {
    const left = deadline - Date.now();
    if (left <= 0) throw new GateError("timeout");
    const { reply, code, stderr } = await gateChild(
      sshArgv({
        key: file,
        knownHosts: knownHostsFile(),
        alias: hostAlias(k.fp),
        user: link.user,
        address,
        port: link.port,
        connectTimeoutS: opts.connectTimeoutS ?? 8,
        command,
      }),
      Bun.env,
      body,
      { timeoutMs: left, signal: opts.signal },
    );
    if (reply !== undefined) {
      if (link.address !== address) saveLink({ ...link, address });
      const error = gateErrorOf(reply);
      // an older hollr there does not know the command
      if (error === "not_allowed" && !command.startsWith("hello"))
        throw await tooOld(k, { ...link, address });
      if (error) throw new GateError(error);
      return reply;
    }
    if (code !== 255)
      throw new GateError("gate_failed", stderr.trim().slice(-500) || `exit ${code}`);
    const failure = sshFailure(stderr);
    if (failure === "host_key")
      throw new GateError(
        "host_key_changed",
        `Der Host-Key von ${k.label} passt nicht mehr zu dem beim Verbinden geprüften – die Verbindung bleibt zu. Ist das gewollt (neu aufgesetzt): hollr link_machine --machine ${k.label}`,
      );
    if (failure === "denied") {
      saveLink({ fp: k.fp, drop: true });
      log("remote", `${k.label}: key refused, link dropped`);
      throw new GateError(
        "not_linked",
        `${k.label} lässt den Schlüssel dieses Rechners nicht mehr zu (dort widerrufen?) – neu verbinden: hollr link_machine --machine ${k.label}`,
      );
    }
    tried.push(address);
    why = stderr.trim().split("\n").at(-1) ?? "";
  }
  throw new GateError(
    "unreachable",
    `${k.label} ist nicht erreichbar (${tried.join(", ") || "keine Adresse"})${why ? `: ${why}` : ""}.`,
  );
}

async function tooOld(k: KnownMachine, link: Link): Promise<GateError> {
  const hello = await remoteGate(k, link, "hello", undefined, { timeoutMs: 15_000 }).catch(
    () => undefined,
  );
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

/** The machine `name` names, ready for gate calls – undefined when it is this one. Links it first if it can. */
export async function remoteTarget(
  name: string,
  signal?: AbortSignal,
): Promise<RemoteGate | undefined> {
  const links = loadLinks();
  const k = resolveMachine(name, knownMachines(links), links);
  if (k.self) return undefined;
  const link = await linkFor(k, signal);
  return {
    label: k.label,
    gate: (command, body, opts) => remoteGate(k, link, command, body, opts),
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
  /** this machine asked the user's apps for a link and waits for one */
  waiting?: boolean;
  user: string;
  addresses: string[];
  host?: string;
  online?: boolean;
  version?: string | null;
  error?: string;
}

/** list_machines: this machine and every other of the user's; with `probe`, who answers and with which hollr. */
export async function listMachines(o: {
  probe: boolean;
  localHello(): Promise<unknown>;
  signal?: AbortSignal;
}): Promise<{ machines: MachineRow[] }> {
  await takeInvites(o.signal);
  const links = loadLinks();
  const own = ownFingerprint();
  const asked = new Set(
    own
      ? loadMachines()
          .requests.filter((r) => r.install === installId(own))
          .map((r) => r.fp)
      : [],
  );
  const rows = knownMachines(links).map((k) => {
    const link = links.find((l) => l.fp === k.fp);
    const row: MachineRow = {
      name: k.label,
      id: shortId(k.fp),
      self: k.self,
      linked: k.self || !!link,
      ...(!k.self && !link && asked.has(k.fp) ? { waiting: true } : {}),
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
        return { ...row, online: true, version: textOf(await o.localHello(), "hollr") ?? null };
      if (link) {
        const hello = await remoteGate(k, link, "hello", undefined, {
          timeoutMs: PROBE_MS,
          connectTimeoutS: 3,
          signal: o.signal,
        });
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

/** link_machine: with a pairing link at once; without, the user's apps are asked for one. */
export async function linkMachine(
  a: { machine?: string; link?: string },
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const links = loadLinks();
  const target = a.machine ? resolveMachine(a.machine, knownMachines(links), links) : undefined;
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
  if (a.link) return done(await enrollLink(a.link, { expectFp: target?.fp, signal }));
  if (!target)
    throw new GateError(
      "bad_request",
      "machine (Name oder Kennung aus list_machines) oder link (von hollr pair --link) angeben.",
    );
  const have = links.find((l) => l.fp === target.fp);
  if (have) return done(have, true);
  const taken = (await takeInvites(signal)).find((l) => l.fp === target.fp);
  if (taken) return done(taken);
  requestLink(target.fp);
  return {
    linked: false,
    waiting: true,
    machine: target.label,
    id: shortId(target.fp),
    next: waitingText(target.label),
  };
}
