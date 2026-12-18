#!/usr/bin/env bun
/**
 * hollr – talk to omp /live on a remote herdr server from your iPhone.
 *
 * Admin commands (run on the server):
 *   hollr pair [--name LABEL] [--host ADDR]... [--port N]   QR code to pair a phone
 *   hollr devices                                           list paired phones
 *   hollr revoke <id|name>                                  remove a phone
 *   hollr doctor                                            check the server setup
 *   hollr mcp [--read-only]                                 MCP server (stdio) for other tools
 *   hollr mcp config [--read-only]                          client entries (Claude Code, Cursor …)
 *   hollr tools [group] [--json]                            what an agent can do from outside (the MCP catalog)
 *   hollr <tool> [value …] [--option value …]               runs one of those tools (toolcli.ts), --machine X: on X
 *   hollr machines                                          the user's machines (hollr list_machines --probe)
 *   hollr version
 *
 * Called by sshd for paired phones (forced command):
 *   hollr gate      → hello | agents | live <pane> | prompt <pane> | keys <pane> <key>... | brain
 *   hollr gate --peer → the same for another machine's hollr (link_machine): tools only (mcptools.ts peerRefuses)
 *   hollr enroll ID → pairing handshake
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import QRCode from "qrcode";
import { type AskPick, answerAsk, answerWithText } from "./ask";
import { closePane } from "./close";
import { listChats, newChatInChats, type OpenChatRequest, resumeChat } from "./chats";
import { listDirs } from "./dirs";
import { runDoctor } from "./doctor";
import { jobDetail } from "./jobs";
import { listSkills } from "./skills";
import { cut, wireJson } from "./wire";
import { isGateCommand } from "./gatecommands";
import { mcpConfigText, runMcp } from "./mcp";
import { miniLines } from "./minimap";
import { runEvents } from "./events";
import { CHUNK_LIMIT, paneContext, readChunk, readPath } from "./file";
import { type ForkRequest, forkPane } from "./fork";
import { pruneHidden, setHidden } from "./hiddenspaces";
import { markLingering } from "./lingering";
import { labelOrigin, pruneOrigins } from "./spaceorigins";
import { loadShared, patchShared, type SharedChange, stampPanes } from "./shared";
import { type MachinesRequest, machines } from "./machines";
import {
  execHerdr,
  Herdr,
  HerdrError,
  installedKinds,
  type NewChatRequest,
  newChat,
  promptWhenReady,
} from "./herdr";
import { toLang } from "./i18n";
import { runLive } from "./live";
import { linksForCwd, paneCwd } from "./links";
import { LOG_FILE, log } from "./log";
import {
  availableModels,
  listModels,
  type ModelList,
  ompConfig,
  sessionModel,
  switchCommand,
} from "./models";
import { type SettingsRequest, settings } from "./settings";
import { peerChecksBody, peerRefuses } from "./mcptools";
import { findTool, type ToolCliIo, toolCommand, toolsCommand } from "./toolcli";
import {
  addressesFor,
  IPHONE_TAILSCALE_HINT,
  isTailscaleIp,
  lanAddresses,
  type NetworkMode,
  type TailscaleInfo,
  tailscaleAddresses,
  tailscaleInfo,
  tailscaleSteps,
} from "./network";
import { OTP_PORT, type OtpServer, serveCode } from "./otp";
import {
  addBootstrap,
  answerRequest,
  awaitConfirmation,
  buildPayload,
  endConfirmation,
  enroll,
  installedHollr,
  listDevices,
  newBootstrapKey,
  PAIRING_TTL_SEC,
  payloadUrl,
  pendingRequest,
  removeBootstrap,
  requireConfirmation,
  revokeDevice,
  upgradeDeviceKeys,
} from "./pairing";
import { webPorts } from "./ports";
import { runFollow } from "./follow";
import { runAttach, runShell } from "./shell";
import { parseStartScreen } from "./startscreen";
import { runTerm } from "./term";
import { saveDiag, saveUpload, UPLOAD_LIMIT } from "./uploads";
import { runBrain } from "./voicebrain";
import { wrapVoiceRequest } from "./voicerequest";
import {
  pushConfig,
  pushDevices,
  pushDir,
  registerDevice,
  sendNotice,
  setActivityToken,
  setupPush,
  setupPushKey,
  unregisterDevice,
} from "./push";
import { readHistory } from "./sessionlog";
import {
  type FsRequest,
  listCheckouts,
  listSpaces,
  manageSpace,
  parseFooter,
  type SpaceRequest,
  spaceFs,
  statusLine,
  usageLimits,
} from "./spaces";
import { type SandcastleRequest, sandcastle, scheduleTidy } from "./sandcastle";
import { CHECKOUT_OPS, sandcastleCheckout } from "./sandcastlecheckout";
import { SETUP_OPS, sandcastleSetup } from "./sandcastlesetup";
import { sandcastleUpkeep, UPKEEP_OPS } from "./sandcastleupkeep";
import { type SecretsRequest, secrets } from "./secrets";
import { type SummarizeRequest, summarize } from "./summarize";
import { restartWatcher, sysinfo } from "./sysinfo";
import { ompLive, readTimeline } from "./timeline";
import { claudeFooter, paneTimeline, readClaudeHistory } from "./claudelog";
import { latestVersions, startTool, TOOL_NAMES, type ToolName, toolStates } from "./tools";
import {
  linkPlugin,
  listPlugins,
  loadRegistry,
  openPlugin,
  pluginApi,
  pluginUpdates,
  runningPid,
  stopPlugin,
  unlinkPlugin,
  updatePlugin,
} from "./plugins";
import { usageHistory } from "./usagehistory";
import { runWatch } from "./watch";
import { rectoCli } from "./recto";
import { type ArtifactsRequest, artifacts } from "./artifacts";
import { type CachesRequest, cachesGate } from "./caches";
import { type DockerRequest, dockerGate } from "./docker";
import { type GitCleanRequest, gitclean } from "./gitclean";
import { type ProcsRequest, procs } from "./procs";
import { type JobsRequest, serverJobs } from "./serverjobs";
import { TRACK_CLEAN_OPS, trackClean, trackCleanups } from "./trackclean";
import { type WorktreesRequest, worktrees } from "./worktrees";

export const VERSION = "0.76.1";

/** The providers' limits now (omp usage, cached 2 min); none when omp can't say. */
const usage = () => usageLimits().then((r) => r.limits, () => []);

/** omp's models a picker offers: only those whose quota lasts (models.ts availableModels). */
async function usableModels(list: ModelList): Promise<ModelList> {
  return list.kind === "omp" ? { ...list, models: availableModels(list.models, await usage()) } : list;
}

const PANE_RE = /^[\w-]+:[\w-]+$/;

let pendingOutput: Promise<unknown> = Promise.resolve();

/** Queues text for stdout; flushed completely before the process exits (pipes would truncate otherwise). */
function write(text: string) {
  pendingOutput = pendingOutput.then(() => Bun.write(Bun.stdout, text));
}

/** Queues a JSON line. */
const json = (data: unknown) => write(`${wireJson(data)}\n`);

/** A line `gate --peer` read already to check the request (handed to the command's own read). */
let readAhead: string | undefined;

/** Reads the first line from stdin (clients cannot always send EOF on an SSH channel). */
async function readStdinLine(limit = 64 * 1024): Promise<string> {
  if (readAhead !== undefined) {
    const line = readAhead;
    readAhead = undefined;
    return line;
  }
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of Bun.stdin.stream()) {
    text += decoder.decode(chunk, { stream: true });
    const nl = text.indexOf("\n");
    if (nl !== -1) return text.slice(0, nl).trim();
    if (text.length > limit) break;
  }
  return text.trim();
}

function flag(args: string[], name: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < args.length; i++)
    if (args[i] === name && args[i + 1]) values.push(args[++i] ?? "");
  return values;
}

/** argv that runs this hollr again: the compiled binary alone, `bun src/cli.ts` in development. */
function hollrCli(): string[] {
  return Bun.argv[1]?.startsWith("/$bunfs/")
    ? [process.execPath]
    : [process.execPath, Bun.argv[1] ?? ""];
}

/** Output and input of `hollr tools` / `hollr <tool>` (toolcli.ts). */
function toolIo(): ToolCliIo {
  return {
    cli: hollrCli(),
    out: (text) => write(`${text}\n`),
    err: (text) => console.error(text),
    read: (source) => readFileSync(source === "stdin" ? "/dev/stdin" : source.file, "utf8"),
  };
}

/** `hollr session new …`: a new herdr workspace with an agent, optionally sent a first prompt. */
async function sessionNew(args: string[]): Promise<number> {
  const kind = flag(args, "--kind")[0] ?? "";
  const cwd = flag(args, "--cwd")[0];
  const label = flag(args, "--label")[0];
  const prompt = flag(args, "--prompt")[0];
  if (!kind || !cwd || !label) {
    console.error(
      "hollr session new --kind omp|claude|codex|shell --cwd <dir> --label <text> [--prompt <text>]",
    );
    return 2;
  }
  const kinds: string[] = installedKinds();
  if (!kinds.includes(kind))
    throw new Error(`Agent ${kind} ist nicht installiert (${kinds.join(", ")})`);
  if (!existsSync(cwd)) throw new Error(`Ordner ${cwd} gibt es nicht`);
  const herdr = new Herdr();
  const pane = await newChat(herdr, execHerdr, {
    kind: kind as NewChatRequest["kind"],
    cwd,
    label,
  });
  if (prompt) await promptWhenReady(herdr, pane, prompt);
  console.log(JSON.stringify({ pane }));
  return 0;
}

async function pluginCmd(args: string[]): Promise<number> {
  const [sub = "", arg = ""] = args;
  if (sub === "link" && arg) {
    const m = linkPlugin(arg);
    console.log(
      `Plugin ${m.name} (${m.id}) verknüpft: ${loadRegistry().find((e) => e.id === m.id)?.dir}`,
    );
    return 0;
  }
  if (sub === "unlink" && arg) {
    const ok = unlinkPlugin(arg);
    console.log(ok ? `Plugin ${arg} entfernt.` : `Plugin ${arg} ist nicht verknüpft.`);
    return ok ? 0 : 1;
  }
  if (sub === "stop" && arg) {
    const ok = stopPlugin(arg);
    console.log(ok ? `Plugin ${arg} gestoppt.` : `Plugin ${arg} lief nicht.`);
    return 0;
  }
  if (sub === "update" && arg) {
    const u = await updatePlugin(arg);
    console.log(`Plugin ${arg} aktualisiert auf ${u.version} (${u.source}).`);
    return 0;
  }
  if (sub === "list") {
    const infos = new Map(listPlugins().map((p) => [p.id, p]));
    const reg = loadRegistry();
    if (!reg.length) console.log("Keine Plugins. → hollr plugin link <ordner>");
    for (const e of reg) {
      const info = infos.get(e.id);
      const extra = info?.error ? `  (${info.error})` : runningPid(e.id) ? "  [läuft]" : "";
      console.log(`${e.id}  ${info?.name ?? e.id}  ${e.dir}${extra}`);
    }
    return 0;
  }
  console.log("hollr plugin link <ordner> | unlink <id> | list | stop <id> | update <id>");
  return 2;
}

/** The pane's agent, or undefined after answering {"error": …} (a closed pane is "not_found"). */
async function agentOrError(herdr: Herdr, pane: string) {
  try {
    return await herdr.agent(pane);
  } catch (err) {
    const gone = err instanceof HerdrError && err.code !== "herdr_failed";
    json({ error: gone ? "not_found" : err instanceof Error ? err.message : String(err) });
    return undefined;
  }
}

/** `{pane}` of a freshly created session, after sending it `prompt` (if any) once it takes prompts; the session
 *  stays when the prompt fails – `{pane, promptError}` says why. */
async function withFirstPrompt(herdr: Herdr, pane: string, prompt: unknown) {
  if (typeof prompt !== "string" || !prompt) return { pane };
  try {
    await promptWhenReady(herdr, pane, prompt);
    return { pane };
  } catch (err) {
    const promptError =
      err instanceof HerdrError ? err.code : err instanceof Error ? err.message : String(err);
    log("gate", `first prompt ${pane} failed: ${promptError}`);
    return { pane, promptError };
  }
}

/** The PATH with the places installers use (Homebrew on macOS included) when one of them exists but is missing –
 *  forced SSH commands and `ssh host hollr mcp` start with a minimal PATH; undefined when nothing is missing. */
function installerPath(): string | undefined {
  const home = Bun.env.HOME ?? "";
  const want = [`${home}/.local/bin`, `${home}/.bun/bin`, "/opt/homebrew/bin", "/usr/local/bin"];
  const path = (Bun.env.PATH ?? "/usr/bin:/bin").split(":");
  return want.some((d) => !path.includes(d) && existsSync(d))
    ? [...want, ...path].join(":")
    : undefined;
}

/** `peer`: called with another machine's hollr key (link_machine) – tools only (mcptools.ts peerRefuses). */
async function gate(peer = false): Promise<number> {
  // Bun hands children the PATH it started with: restart once with the installers' places
  const PATH = Bun.env.HOLLR_GATE_PATH ? undefined : installerPath();
  if (PATH) {
    // compiled binary: execPath is hollr itself; `bun src/cli.ts`: execPath is bun + the script
    const script = Bun.argv[1]?.startsWith("/$bunfs/") ? [] : [Bun.argv[1] ?? ""];
    const child = Bun.spawn([process.execPath, ...script, ...Bun.argv.slice(2)], {
      env: { ...Bun.env, PATH, HOLLR_GATE_PATH: "1" },
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    });
    return await child.exited;
  }
  const original = (Bun.env.SSH_ORIGINAL_COMMAND ?? "").trim();
  const [cmd = "", pane = "", ...rest] = original.split(/\s+/);
  const herdr = new Herdr();
  if (
    ![
      "tree",
      "agents",
      "history",
      "screen",
      "timeline",
      "spaces",
      "fs",
      "file",
      "usage",
      "ports",
      "tools",
      "sysinfo",
      "models",
      "events",
      "dirs",
      "follow",
      // the voice conversation's model channel: it logs its own open/close, never what is said
      "brain",
      "scrollinfo",
      "scrollmap",
      "job",
      "skills",
      "plugins",
      // polled per open session (terminal and chat)
      "links",
      // polled by every open Sandcastle board; start/release/queue-set are logged below
      "sandcastle",
      // the chats list is polled by both apps; new / resume are logged below
      "chats",
      "shared",
      "diag",
      "machines",
      // stdin carries tokens: only the op and name are logged below
      "secrets",
      // read whenever a start form or the settings open; a change is logged below
      "settings",
      // polled by the open „Worktrees“ page while it scans; remove / prune log themselves (worktrees.ts)
      "worktrees",
      // polled by the open „Aufräumen“ tabs; removals and clearing log themselves (docker.ts, caches.ts)
      "docker",
      "caches",
      // asked by the Build-Ordner dialog; removals log themselves (artifacts.ts)
      "artifacts",
      // polled every few seconds by the open „Prozesse“ tab; ending a process logs itself (procs.ts)
      "procs",
      // polled by the open „Git“ tab; every delete logs itself (gitclean.ts)
      "gitclean",
      // read by `hollr mcp` (hollr_status, list_jobs); retry / dismiss are logged below
      "jobs",
    ].includes(cmd)
  )
    log("gate", original);
  if (pane && !["usage", "models", "sysinfo"].includes(cmd) && !PANE_RE.test(pane)) {
    json({ error: "bad_pane" });
    return 2;
  }
  // keys paired with older versions get the current options (browser forwarding);
  // only reads authorized_keys unless something is stale
  try {
    const n = upgradeDeviceKeys();
    if (n) log("gate", `upgraded ${n} device key(s)`);
  } catch (err) {
    log("gate", `key upgrade failed: ${err}`);
  }
  // the switch is typed with the gate's command list: a case that is not in GATE_COMMANDS does not compile, and
  // neither does a listed command without a case (gatecommands.ts)
  if (!isGateCommand(cmd)) {
    json({
      error: "not_allowed",
      hint: "hello | events | tree | kinds | new | chats | close <pane> | fork <pane> | rename <tab> | ports | history <pane> | live <pane> | prompt <pane> | answer <pane> | keys <pane> <key>... | summarize | brain | plugins | links | secrets | settings | sandcastle | shared | machines | pairlink",
    });
    return 2;
  }
  if (peer) {
    let body: Record<string, unknown> = {};
    if (peerChecksBody(cmd)) {
      readAhead = await readStdinLine(2 * 1024 * 1024);
      try {
        const parsed: unknown = JSON.parse(readAhead || "{}");
        if (parsed && typeof parsed === "object") body = { ...parsed };
      } catch {}
    }
    if (peerRefuses(cmd, body)) {
      log("gate", `peer refused: ${cmd}${typeof body.op === "string" ? ` ${body.op}` : ""}`);
      json({ error: "peer_refused" });
      return 2;
    }
  }
  switch (cmd) {
    case "hello": {
      // the app shows how it is connected and can switch between LAN and Tailscale
      const ts = tailscaleInfo();
      json({
        hollr: VERSION,
        host: (await import("node:os")).hostname(),
        network: {
          lan: lanAddresses(),
          tailscale: {
            installed: ts.installed,
            state: ts.state ?? null,
            addresses: tailscaleAddresses(ts),
          },
        },
      });
      return 0;
    }
    case "agents":
      json({ agents: await herdr.agents() });
      return 0;
    case "tree": {
      const workspaces = await herdr.tree();
      // `since` per pane: both apps key seen / dismissed results with it (shared.ts); a run's session that
      // outlived its run carries `lingering` (lingering.ts)
      stampPanes(workspaces);
      markLingering(workspaces);
      json({ workspaces });
      return 0;
    }
    case "shared": {
      // what both apps share about this server: {"op":"get"} or {"op":"patch","changes":[{path,value}]}
      const req = JSON.parse((await readStdinLine()) || "{}") as {
        op?: string;
        changes?: SharedChange[];
      };
      try {
        if (req.op === "patch") {
          if (!Array.isArray(req.changes)) throw new Error("changes fehlt");
          json({ shared: patchShared(req.changes) });
        } else json({ shared: loadShared() });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "kinds":
      json({ kinds: installedKinds() });
      return 0;
    case "new": {
      // {"prompt"} (optional): the first prompt, sent once the agent takes prompts
      const req = JSON.parse((await readStdinLine()) || "{}") as NewChatRequest & {
        prompt?: string;
      };
      if (!installedKinds().includes(req.kind)) {
        json({ error: `${req.kind} ist auf diesem Server nicht installiert.` });
        return 2;
      }
      let pane: string;
      try {
        pane = await newChat(herdr, execHerdr, req);
      } catch (err) {
        // an answer either way: an empty reply reads as "no pane" in the apps
        log("gate", `new failed: ${err}`);
        json({ error: err instanceof Error ? err.message : String(err) });
        return 0;
      }
      json(await withFirstPrompt(herdr, pane, req.prompt));
      return 0;
    }
    case "chats": {
      // chats without a project (chats.ts): {"op":"list"} · {"op":"new", model?, level?, label?, focus?, prompt?} ·
      // {"op":"resume", "id", focus?} → {workspace?, chats} / {pane, promptError?} / {error}
      const req = JSON.parse((await readStdinLine()) || "{}") as OpenChatRequest & {
        op?: string;
        id?: string;
        prompt?: string;
      };
      try {
        if (req.op === "new") {
          log("gate", "chats new");
          json(
            await withFirstPrompt(herdr, await newChatInChats(herdr, execHerdr, req), req.prompt),
          );
        } else if (req.op === "resume") {
          log("gate", `chats resume ${req.id ?? ""}`);
          json({ pane: await resumeChat(herdr, execHerdr, String(req.id ?? ""), req) });
        } else {
          const { workspace, chats } = await listChats(herdr, execHerdr);
          json({ ...(workspace ? { workspace } : {}), chats: chats.map(({ file: _, ...c }) => c) });
        }
      } catch (err) {
        log("gate", `chats ${req.op ?? "list"} failed: ${err}`);
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "scrollinfo": {
      // herdr's scrollback of the pane (the desktop's terminal overview scrolls it with wheel events)
      const res = (await execHerdr(["pane", "get", pane])) as {
        pane?: {
          scroll?: {
            max_offset_from_bottom?: number;
            offset_from_bottom?: number;
            viewport_rows?: number;
          };
        };
      };
      const s = res.pane?.scroll ?? {};
      json({
        max: s.max_offset_from_bottom ?? 0,
        offset: s.offset_from_bottom ?? 0,
        rows: s.viewport_rows ?? 0,
      });
      return 0;
    }
    case "scrollmap": {
      // the pane's scrollback in miniature (desktop terminal overview): per line its length and first colour,
      // as far as herdr keeps text (the newest ~1000 lines), aligned to the bottom of `total` lines
      const [info, text] = await Promise.all([
        execHerdr(["pane", "get", pane]) as Promise<{
          pane?: {
            scroll?: {
              max_offset_from_bottom?: number;
              offset_from_bottom?: number;
              viewport_rows?: number;
            };
          };
        }>,
        execHerdr(["pane", "read", pane, "--source", "recent", "--lines", "5000", "--ansi"]),
      ]);
      const s = info.pane?.scroll ?? {};
      const rows = s.viewport_rows ?? 0;
      json({
        total: (s.max_offset_from_bottom ?? 0) + rows,
        offset: s.offset_from_bottom ?? 0,
        rows,
        lines: miniLines(typeof text === "string" ? text : ""),
      });
      return 0;
    }
    case "screen": {
      const lines = Math.min(Number(rest[0] ?? 40) || 40, 200);
      const text = await execHerdr([
        "pane",
        "read",
        pane,
        "--source",
        "visible",
        "--lines",
        String(lines),
      ]);
      json({ text: typeof text === "string" ? text.replace(/\s+$/g, "") : "" });
      return 0;
    }
    case "close":
      // the space stays (close.ts); a refusal answers as {"error"} – the app reads only stdout
      try {
        const { placeholder } = await closePane(execHerdr, pane);
        if (placeholder)
          log("gate", `close ${pane}: last pane, terminal ${placeholder} keeps the space`);
        json({ ok: true, ...(placeholder ? { placeholder } : {}) });
      } catch (err) {
        log("gate", `close ${pane} failed: ${err instanceof Error ? err.message : err}`);
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    case "fork": {
      // a new chat with <pane>'s session history: {"label?","replace?"} → {"pane","tab","kind","at"} (fork.ts)
      const req = JSON.parse((await readStdinLine()) || "{}") as ForkRequest;
      const agent = await agentOrError(herdr, pane);
      if (!agent) return 0;
      try {
        const fork = await forkPane(execHerdr, agent, req);
        log(
          "gate",
          `fork ${pane} → ${fork.pane} (${fork.kind})${req.replace ? ` replacing ${req.replace}` : ""}`,
        );
        json({ pane: fork.pane, tab: fork.tab, kind: fork.kind, at: fork.at });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "follow":
      // the chat as a stream (only changes) – replaces polling `timeline`
      return runFollow(
        new Herdr(),
        pane,
        Number(rest[0] ?? 150) || 150,
        (cwd, screen, model, fromLog) => statusLine(cwd, fromLog ?? parseFooter(screen), model),
      );
    case "brain":
      // SPEC §8.5: one channel per voice conversation, until the device closes stdin
      return runBrain();
    case "timeline": {
      // a pane that is gone: an answer the app understands, not empty output
      const agent = await agentOrError(herdr, pane);
      if (!agent) return 0;
      let full: Record<string, unknown>;
      if (agent.kind === "claude") {
        // Claude's transcript; its dialogs come from the screen, model/context/cost from the log
        const { timeline, usage } = await paneTimeline(herdr, agent, Number(rest[0] ?? 150));
        // nothing said yet: its banner (version, model, plan) is the chat's start
        const start = timeline.items.length
          ? undefined
          : parseStartScreen("claude", await herdr.screen(pane, 80).catch(() => ""));
        full = {
          ...timeline,
          status: agent.status,
          line: statusLine(agent.cwd, claudeFooter(usage), timeline.model),
          ...(start ? { start } : {}),
        };
      } else {
        const file = agent.sessionFile;
        const timeline = ompLive(
          file
            ? await readTimeline(file, Number(rest[0] ?? 150))
            : { items: [], jobs: [], running: false, waiting: false },
          agent.status,
        );
        // the footer; while nothing is said yet the whole screen – omp's start (version, tip, MCP, update)
        const fresh = timeline.items.length === 0;
        const read = await execHerdr([
          "agent",
          "read",
          pane,
          "--source",
          "visible",
          "--lines",
          fresh ? "80" : "4",
        ]).catch(() => "");
        const screen = typeof read === "string" ? read : "";
        const start = fresh ? parseStartScreen("omp", screen) : undefined;
        full = {
          ...timeline,
          status: agent.status,
          line: statusLine(agent.cwd, parseFooter(screen), (timeline as { model?: string }).model),
          ...(start ? { start } : {}),
        };
      }
      // the app polls often: with its last etag, an unchanged timeline is a few bytes, not ~100 KB
      const etag = createHash("sha1").update(JSON.stringify(full)).digest("base64url").slice(0, 16);
      if (rest[1] && rest[1] === etag) json({ same: true, etag });
      else json({ ...full, etag });
      return 0;
    }
    case "ports":
      json({ ports: await webPorts() });
      return 0;
    case "sysinfo":
      // pane slot carries the language: sysinfo en
      json(await sysinfo(VERSION, toLang(pane)));
      return 0;
    case "models":
      // pane slot carries the kind here: models omp [refresh]
      try {
        json(await usableModels(listModels(pane, rest[0] === "refresh")));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    case "model": {
      const req = JSON.parse((await readStdinLine()) || "{}") as { model?: string; level?: string };
      try {
        const agent = await herdr.agent(pane);
        await herdr.prompt(pane, switchCommand(agent.kind, req.model ?? "", req.level));
        log("gate", `model ${pane} ${req.model}${req.level ? `:${req.level}` : ""}`);
        json({ ok: true });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "tools": {
      const req = JSON.parse((await readStdinLine()) || "{}") as {
        op?: string;
        name?: string;
        lang?: string;
      };
      try {
        if (req.op === "restart-watch") {
          log("gate", "tools restart-watch");
          json({ ok: restartWatcher() });
          return 0;
        }
        if (req.op === "run") {
          if (!TOOL_NAMES.includes(req.name as ToolName)) throw new Error("unbekanntes Werkzeug");
          log("gate", `tools run ${req.name}`);
          startTool(req.name as ToolName, VERSION);
        }
        const latest = await latestVersions(req.op === "check");
        json({ tools: toolStates(VERSION, latest, toLang(req.lang)) });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "links": {
      // which repo / JIRA site the pane's ticket keys and #n point at (read-only, cached per folder)
      const req = JSON.parse((await readStdinLine()) || "{}") as { pane?: string };
      const target = typeof req.pane === "string" ? req.pane : "";
      if (!PANE_RE.test(target)) {
        json({ error: "bad_pane" });
        return 2;
      }
      try {
        json(linksForCwd(await paneCwd(execHerdr, target)));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "plugins": {
      // {"op": list (default) | open | api | updates | update}
      const req = JSON.parse((await readStdinLine()) || "{}") as {
        op?: string;
        id?: string;
        path?: string;
        method?: string;
      };
      try {
        if (req.op === "open") {
          log("gate", `plugins open ${req.id}`);
          json(await openPlugin(req.id ?? "", hollrCli()));
        } else if (req.op === "api") {
          // read-only proxy to the plugin's /api (not logged: the palette asks per keystroke)
          if ((req.method ?? "GET") !== "GET") throw new Error("Nur GET ist erlaubt");
          json(await pluginApi(req.id ?? "", req.path ?? "", hollrCli()));
        } else if (req.op === "updates") {
          json({ updates: await pluginUpdates() });
        } else if (req.op === "update") {
          log("gate", `plugins update ${req.id}`);
          json({ update: await updatePlugin(req.id ?? "") });
        } else json({ plugins: listPlugins() });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "secrets": {
      const req = JSON.parse((await readStdinLine()) || "{}") as SecretsRequest;
      if (req.op === "set") log("gate", `secrets set ${req.name} ${req.email ?? ""}`);
      else if (req.op === "delete") log("gate", `secrets delete ${req.name}`);
      try {
        json(await secrets(req));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "settings": {
      // this machine's settings (settings.ts): {"op": "get", "omp"?: true} | {"op": "set", "models"?: {…}, "advisor"?: …}
      try {
        const req = JSON.parse((await readStdinLine()) || "{}") as SettingsRequest;
        if (req.op === "set")
          log(
            "gate",
            `settings set ${[...Object.keys(req.models ?? {}), ...(req.advisor !== undefined ? ["advisor"] : [])].join(",")}`,
          );
        if (req.op === "get" && req.omp === true) {
          // the pickers offer only models whose quota lasts; `auto`: what a session without a model starts with
          const raw = listModels("omp");
          const omp = await usableModels(raw);
          const reply = settings(req, () => omp);
          json({ ...reply, auto: sessionModel(raw, await usage(), null, ompConfig().defaultModel).model ?? null });
        } else json(settings(req));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "sandcastle": {
      // Sandcastle runs on this machine for the board plugin: {"op": projects|status|log|queue|queues|queue-set|queue-add|queue-remove|preview|start|advance|track-stop|track-cleanup(-check|-retry|-dismiss)|release|stop|grill-start|ticket-create|setup-*|branch-checkout(s)|upkeep-*}
      try {
        const req = JSON.parse((await readStdinLine(256 * 1024)) || "{}") as SandcastleRequest;
        // op and slug only: setup-files-read answers and setup-files-write carries file contents (env secrets)
        if (
          [
            "start",
            "advance",
            "track-stop",
            "track-cleanup",
            "track-cleanup-retry",
            "track-cleanup-dismiss",
            "release",
            "stop",
            "queue-set",
            "queue-add",
            "queue-remove",
            "grill-start",
            "ticket-create",
            "setup-clone",
            "setup-files-read",
            "setup-files-write",
            "setup-install",
            "branch-checkout",
            "upkeep-migrate",
            "upkeep-pull",
            "upkeep-image",
          ].includes(req.op ?? "")
        )
          log(
            "gate",
            `sandcastle ${req.op}${req.slug ? ` ${req.slug}` : ""}${req.op === "grill-start" ? ` ${req.n !== undefined && req.n !== null ? `#${String(req.n)}` : String(req.key ?? "")}` : ""}${typeof req.track === "string" ? ` Spur ${req.track}` : ""}${req.op === "advance" && req.force === true ? " force" : ""}${req.op === "branch-checkout" && typeof req.branch === "string" ? ` ${req.branch}` : ""}`,
          );
        const op = req.op ?? "";
        const handler = (TRACK_CLEAN_OPS as readonly string[]).includes(op)
          ? trackClean
          : (SETUP_OPS as readonly string[]).includes(op)
            ? sandcastleSetup
            : (CHECKOUT_OPS as readonly string[]).includes(op)
              ? sandcastleCheckout
              : (UPKEEP_OPS as readonly string[]).includes(op)
                ? sandcastleUpkeep
                : sandcastle;
        const cli = hollrCli();
        // the tracks' cleanup jobs for `status` and `log` (trackclean.ts)
        const deps = { cli, cleanups: () => trackCleanups({ cli }) };
        json(await handler(req, deps));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "push": {
      const req = JSON.parse((await readStdinLine()) || "{}") as {
        op?: string;
        token?: string;
        key?: string;
        keyId?: string;
        teamId?: string;
        bundleId?: string;
        env?: "sandbox" | "production";
        name?: string;
        prefs?: Record<string, boolean>;
        pane?: string;
        activity?: string | null;
      };
      try {
        if (req.op === "setup") {
          // the app installs the team's APNs key it keeps in its keychain
          if (!pushConfig()) {
            setupPushKey(req.key ?? "", req.keyId ?? "", req.teamId ?? "", req.bundleId);
            log("gate", "push key installed from app");
          }
        } else if (req.op === "register") registerDevice(req as never);
        else if (req.op === "activity")
          // a Live Activity started on the phone: its update token (null = ended)
          setActivityToken(req.token ?? "", req.pane ?? "", req.activity ?? null);
        else if (req.op === "unregister") unregisterDevice(req.token ?? "");
        else if (req.op === "export") {
          // the app copies the team's APNs key to another paired computer (asks you first)
          const config = pushConfig();
          if (!config) throw new Error("Auf diesem Rechner ist kein Push-Schlüssel eingerichtet");
          log("gate", "push key exported to a paired device");
          json({ ...config, key: readFileSync(join(pushDir(), "apns.p8"), "utf8") });
          return 0;
        } else if (req.op === "test") {
          const sent = await sendNotice({
            title: "Hollr",
            subtitle: (await import("node:os")).hostname(),
            body: "Test-Mitteilung – Push funktioniert.",
            thread: "hollr-test",
            kind: "done",
            data: {},
          });
          json({ configured: Boolean(pushConfig()), sent });
          return 0;
        }
        json({ configured: Boolean(pushConfig()), devices: pushDevices().length });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "spaces": {
      const spaces = await listSpaces();
      // hidden on this server, so the desktop app and the phone show the same list; spaces Hollr opened for a
      // Sandcastle run or a grill carry their origin (spaceorigins.ts), a run's spaces its pull request
      const ids = spaces.map((s) => s.id);
      const hidden = pruneHidden(ids);
      const { origins, prs, runs } = pruneOrigins(ids);
      json({
        spaces: spaces.map((s) => {
          const origin = origins.get(s.id) ?? labelOrigin(s.label);
          const pr = prs.get(s.id);
          // a run's session and worktree share `run.id`: the apps show them as one entry
          const run = runs.get(s.id);
          return {
            ...s,
            ...(hidden.has(s.id) ? { hidden: true } : {}),
            ...(origin ? { origin } : {}),
            ...(pr ? { pr } : {}),
            ...(run ? { run } : {}),
          };
        }),
      });
      // the apps ask for this list all the time: at most once a minute, in the background, finished grills close,
      // run spaces get linked and named after tickets and PR, merged runs tidy up (spacetidy.ts)
      scheduleTidy(hollrCli());
      return 0;
    }
    case "attach":
      // the pane's real terminal, sized to the phone (Heeler-style native view)
      return runAttach(pane, Number(rest[0]), Number(rest[1]));
    case "shell":
      // the phone's own shell (PTY) in the pane's folder, sized to the phone
      return runShell(pane, Number(rest[0]), Number(rest[1]));
    case "term":
      // live terminal: screen out, typing in (runs until the app closes the channel)
      return runTerm(pane);
    case "machines": {
      // the user's machines, shared by every app (machines.ts)
      const req = JSON.parse((await readStdinLine(256 * 1024)) || "{}") as MachinesRequest;
      try {
        json(machines(req));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "pairlink": {
      // a paired app asks for a one-time pairing link for another of the user's apps (machines.ts invites):
      // the same bootstrap key as `hollr pair`, 10 minutes, one use – no terminal question, the asking app is trusted
      try {
        const { seed, publicLine } = newBootstrapKey();
        const { id, exp } = addBootstrap(publicLine);
        const payload = buildPayload({
          seed,
          exp,
          addresses: addressesFor("auto", tailscaleInfo()),
          network: "auto",
        });
        log("gate", `pairlink ${id}: invite for another app of this user`);
        json({ url: payloadUrl(payload) });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "diag": {
      // the phone's breadcrumbs (lifecycle, errors, MetricKit hangs) – read them here when something went wrong
      const req = JSON.parse((await readStdinLine(2 * 1024 * 1024)) || "{}") as {
        device?: string;
        app?: string;
        text?: string;
      };
      try {
        saveDiag(req.device ?? "", req.app ?? "", req.text ?? "");
        json({ ok: true });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "upload": {
      // a photo / file from the phone for the agent: stored outside the repo, the path goes into the prompt
      const req = JSON.parse((await readStdinLine(UPLOAD_LIMIT * 1.4)) || "{}") as {
        name?: string;
        data?: string;
      };
      try {
        json({ path: saveUpload(req.name ?? "", req.data ?? "") });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "fs": {
      const req = JSON.parse((await readStdinLine()) || "{}") as FsRequest;
      try {
        json(await spaceFs(req));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "file": {
      // a path the agent mentioned, for the app's preview: {"path"} → file.ts (a gone pane: relative to home);
      // with an offset one piece of its bytes (a video, a file the app hands to the system)
      const req = JSON.parse((await readStdinLine()) || "{}") as {
        path?: string;
        offset?: number;
        length?: number;
      };
      try {
        const ctx = await paneContext(pane).catch(() => ({}));
        json(
          typeof req.offset === "number"
            ? readChunk(req.path ?? "", req.offset, req.length ?? CHUNK_LIMIT, ctx)
            : readPath(req.path ?? "", ctx),
        );
      } catch (err) {
        // FileRefused's message is its code (not_found / outside / secret / unreadable)
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "space": {
      const req = JSON.parse((await readStdinLine()) || "{}") as SpaceRequest;
      try {
        if (req.op === "hide" || req.op === "unhide") {
          if (!req.ws) throw new Error("Space fehlt");
          json({ hidden: setHidden([req.ws], req.op === "hide") });
          return 0;
        }
        const result =
          req.op === "worktrees"
            ? { worktrees: await listCheckouts(req.ws ?? "") }
            : await manageSpace(req);
        // a closed space is no longer hidden: herdr may hand its id to a new one
        if (req.op === "close" && req.ws) setHidden([req.ws], false);
        json(result);
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "usage":
      if (pane === "history") json(usageHistory(Number(rest[0] ?? 7)));
      else json(await usageLimits(pane === "refresh"));
      return 0;
    case "skills": {
      // what "/" suggests in the composer: the skills the pane's agent can call from its folder
      const agent = await herdr.agent(pane).catch(() => undefined);
      const cwd =
        agent?.cwd ||
        (await herdr.tree())
          .flatMap((w) => w.tabs.flatMap((t) => t.panes))
          .find((p) => p.pane === pane)?.cwd;
      json({ skills: cwd ? listSkills(cwd) : [] });
      return 0;
    }
    case "job": {
      // one background job of the pane's omp session: its start and, once done, its output
      const agent = await agentOrError(herdr, pane);
      if (!agent) return 0;
      if (!agent.sessionFile) {
        json({ error: "no_session" });
        return 0;
      }
      try {
        json(jobDetail(agent.sessionFile, rest[0] ?? ""));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "history": {
      const agent = await agentOrError(herdr, pane);
      if (!agent) return 0;
      const file = agent.sessionFile;
      json({
        events: file
          ? await (agent.kind === "claude" ? readClaudeHistory : readHistory)(
              file,
              Number(rest[0] ?? 60),
            )
          : [],
        status: agent.status,
      });
      return 0;
    }
    case "events":
      return await runEvents();
    case "dirs": {
      const req = JSON.parse((await readStdinLine()) || "{}") as { path?: string };
      try {
        json(listDirs(req.path));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "worktrees": {
      // every worktree on this machine with its size (worktrees.ts): scanned in the background, removed only on request
      const req = JSON.parse((await readStdinLine()) || "{}") as WorktreesRequest;
      try {
        json(await worktrees(req, { cli: hollrCli() }));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "artifacts": {
      // build/dependency folders of a checkout the Worktrees scan knows (artifacts.ts): checked, removed as a job
      const req = JSON.parse((await readStdinLine()) || "{}") as ArtifactsRequest;
      try {
        json(await artifacts(req, { cli: hollrCli() }));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "docker":
    case "caches": {
      // „Aufräumen“: Docker's images/containers/volumes/stacks and the tools' caches – scanned in the background,
      // removed only on request, each removal a background job
      const req = JSON.parse((await readStdinLine()) || "{}") as DockerRequest & CachesRequest;
      try {
        json(
          cmd === "docker"
            ? await dockerGate(req as DockerRequest, { cli: hollrCli() })
            : await cachesGate(req as CachesRequest, { cli: hollrCli() }),
        );
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "procs": {
      // „Aufräumen · Prozesse“: memory and the processes that take it (procs.ts); ending one is a background job
      const req = JSON.parse((await readStdinLine()) || "{}") as ProcsRequest;
      try {
        json(await procs(req, { cli: hollrCli() }));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "gitclean": {
      // „Aufräumen · Git“: remote/local branches, stashes, .git, Actions storage, stale PRs per repo (gitclean.ts) –
      // scanned in the background, every delete confirmed and run as a background job
      const req = JSON.parse((await readStdinLine()) || "{}") as GitCleanRequest;
      try {
        json(await gitclean(req, { cli: hollrCli() }));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "trackclean": {
      // the worker of the tracks' cleanup jobs (trackclean.ts) and the job list's retry / dismiss: {"op": work|retry|dismiss, "key": "<slug>#<track>"}
      const req = JSON.parse((await readStdinLine()) || "{}") as SandcastleRequest;
      try {
        if (req.op !== "work") log("gate", `trackclean ${req.op} ${String(req.key ?? "")}`);
        json(await trackClean(req, { cli: hollrCli() }));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "jobs": {
      // every background job of this machine in one list (serverjobs.ts): {"op": list (default) | output | retry | dismiss}
      const req = JSON.parse((await readStdinLine()) || "{}") as JobsRequest;
      if (req.op === "retry" || req.op === "dismiss")
        log("gate", `jobs ${req.op} ${req.kind ?? ""} ${req.id ?? ""}`);
      try {
        json(await serverJobs(req, { cli: hollrCli() }));
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "live":
      await runLive(pane, herdr, {
        input: Bun.stdin.stream() as unknown as AsyncIterable<Uint8Array>,
        write: (bytes) => process.stdout.write(bytes),
      });
      return 0;
    case "prompt": {
      // voice: a request spoken in the conversation – omp learns that its answer is read aloud (like /live)
      const { text, voice } = JSON.parse((await readStdinLine()) || "{}") as {
        text?: string;
        voice?: boolean;
      };
      if (!text) return 2;
      try {
        await herdr.prompt(pane, voice === true ? wrapVoiceRequest(text) : text);
      } catch (err) {
        // herdr's refusal as a code (agent_not_ready, not_found …) – the apps say it in their language
        if (!(err instanceof HerdrError && err.code === "agent_blocked")) {
          json({
            error:
              err instanceof HerdrError
                ? err.code
                : err instanceof Error
                  ? err.message
                  : String(err),
          });
          return 1;
        }
        // herdr refuses prompts while the agent waits – omp's open question takes the text as its answer
        try {
          await answerWithText(herdr, pane, text);
        } catch (e) {
          // codes (agent_blocked, several_questions …): the app says it in its language
          json({ error: e instanceof HerdrError ? e.code : String(e) });
          return 1;
        }
      }
      json({ ok: true });
      return 0;
    }
    case "answer": {
      // {"id":"<ask call>","picks":[{"options":[1]},{"text":"…"}]} – one pick per question
      const req = JSON.parse((await readStdinLine()) || "{}") as { id?: string; picks?: AskPick[] };
      try {
        await answerAsk(herdr, pane, {
          id: req.id,
          picks: Array.isArray(req.picks) ? req.picks : [],
        });
        json({ ok: true });
        return 0;
      } catch (err) {
        json({ error: err instanceof HerdrError ? err.code : String(err) });
        return 1;
      }
    }
    case "keys":
      await herdr.sendKeys(pane, rest.slice(0, 10));
      json({ ok: true });
      return 0;
    case "rename": {
      // a herdr tab gets a name: rename <tab id>, {"label":"…"} on stdin
      const { label = "" } = JSON.parse((await readStdinLine()) || "{}") as { label?: string };
      const name = cut(label.replace(/\s+/g, " ").trim(), 80);
      if (!name) {
        json({ error: "empty_label" });
        return 2;
      }
      try {
        await execHerdr(["tab", "rename", pane, name]);
        json({ ok: true });
      } catch (err) {
        json({ error: err instanceof Error ? err.message : String(err) });
      }
      return 0;
    }
    case "summarize": {
      // a spoken summary for the app's read aloud: {"text","model?","lang","length?"} → {summary, model}
      const req = JSON.parse((await readStdinLine(1024 * 1024)) || "{}") as SummarizeRequest;
      json(await summarize(req));
      return 0;
    }
    default:
      return cmd satisfies never;
  }
}

async function enrollCmd(id: string): Promise<number> {
  let asked = false;
  try {
    const input = JSON.parse(await readStdinLine()) as {
      pub?: string;
      name?: string;
      kind?: string;
    };
    // `hollr pair` in a terminal asks first: a scanned code alone is not enough
    asked = await awaitConfirmation(id, input.name ?? "iPhone");
    const device = enroll(
      id,
      input.pub ?? "",
      input.name ?? "iPhone",
      input.kind === "peer" ? "peer" : "app",
    );
    json({
      ok: true,
      device: device.id,
      name: device.name,
      user: (await import("node:os")).userInfo().username,
    });
    return 0;
  } catch (err) {
    // a confirmed code that still failed is spent too (never enrolls later without a yes)
    if (asked) removeBootstrap(id);
    json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    return 1;
  } finally {
    if (asked) endConfirmation(id);
  }
}

const MODE_LABEL: Record<NetworkMode, string> = {
  lan: "Lokales Netzwerk",
  tailscale: "Tailscale / Fernzugriff",
  auto: "Automatisch (alle Adressen)",
};

const ask = (question: string, fallback = "") => (prompt(question) ?? fallback).trim();
const yes = (question: string) => !/^n/i.test(ask(`${question} [J/n] `));

/** Interactive: which connection the phone should use. */
function chooseMode(ts: TailscaleInfo): NetworkMode {
  const tsState = !ts.installed
    ? "nicht installiert"
    : ts.state === "Running"
      ? `läuft – ${ts.dnsName ?? ts.ips[0] ?? ""}`
      : ts.state === "NeedsLogin"
        ? "nicht angemeldet"
        : "gestoppt";
  console.log("Wie soll sich das iPhone verbinden?\n");
  console.log(
    "  1) Lokales Netzwerk        – iPhone und Rechner im selben WLAN, kein Zusatzdienst",
  );
  console.log(
    `  2) Tailscale / Fernzugriff – auch von unterwegs, ohne offene Ports (Tailscale: ${tsState})\n`,
  );
  return ask("Auswahl [1]: ", "1") === "2" ? "tailscale" : "lan";
}

/** Makes Tailscale usable here (start / log in), guiding through what can't be automated. */
async function ensureTailscale(interactive: boolean): Promise<TailscaleInfo | undefined> {
  let ts = tailscaleInfo();
  if (ts.state === "Running" && tailscaleAddresses(ts).length) return ts;
  console.log("\nTailscale ist hier noch nicht bereit:");
  for (const step of tailscaleSteps(ts)) console.log(`  • ${step}`);
  if (!interactive || !ts.installed || !ts.cli) return undefined;
  if (!yes("\nJetzt „tailscale up“ ausführen (startet die Verbindung, ggf. mit Anmelde-Link)?"))
    return undefined;
  const up = Bun.spawn([ts.cli, "up"], { stdin: "inherit", stdout: "inherit", stderr: "inherit" });
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    await Bun.sleep(1500);
    ts = tailscaleInfo();
    if (ts.state === "Running" && tailscaleAddresses(ts).length) break;
  }
  up.kill();
  return ts.state === "Running" ? ts : undefined;
}

async function pair(args: string[]): Promise<number> {
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`hollr pair [--lan|--tailscale] [--code] [--name LABEL] [--host ADDR] [--port N] [--link] [--yes]

  Koppelt ein Gerät: zeigt einen QR-Code (und einen Einmalcode), gültig 10 Minuten, einmal nutzbar.
  --lan / --tailscale   Verbindungsart (sonst Auswahl)
  --code                nur den Einmalcode zeigen
  --link                den Kopplungs-Link ausgeben (für die Mac-/Desktop-App)
  --yes                 ohne Rückfrage bestätigen`);
    return 0;
  }
  const interactive =
    Boolean(process.stdin.isTTY && process.stdout.isTTY) && !args.includes("--yes");
  const hosts = flag(args, "--host");
  let ts = tailscaleInfo();
  const requested = flag(args, "--network")[0];
  let mode: NetworkMode = args.includes("--tailscale")
    ? "tailscale"
    : args.includes("--lan")
      ? "lan"
      : requested === "lan" || requested === "tailscale" || requested === "auto"
        ? requested
        : hosts.length || !interactive
          ? "auto"
          : chooseMode(ts);
  if (mode === "tailscale" && !hosts.length) {
    const ready = await ensureTailscale(interactive);
    if (ready) ts = ready;
    else if (interactive && yes("\nStattdessen über das lokale Netzwerk koppeln?")) mode = "lan";
    else {
      console.log("\nDanach erneut:  hollr pair --tailscale");
      return 1;
    }
  }
  const addresses = hosts.length ? hosts : addressesFor(mode, ts);
  const wantCode = interactive || args.includes("--code");
  // the code carries one IPv4: Tailscale's when remote, the LAN one otherwise
  const codeIp =
    (mode !== "lan" ? ts.ips[0] : undefined) ??
    addresses.find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a) && !isTailscaleIp(a)) ??
    addresses.find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a));

  /** One pairing: bootstrap key, QR code and (optionally) the one-time code for the same payload. */
  const issue = async () => {
    const { seed, publicLine } = newBootstrapKey();
    const { id, exp } = addBootstrap(publicLine);
    if (interactive && !args.includes("--no-confirm")) requireConfirmation(id);
    const payload = buildPayload({
      seed,
      exp,
      addresses,
      port: Number(flag(args, "--port")[0] ?? 22),
      label: flag(args, "--name")[0],
      network: mode,
    });
    const url = payloadUrl(payload);
    console.log(await QRCode.toString(url, { type: "utf8", errorCorrectionLevel: "L", margin: 2 }));
    let otp: OtpServer | undefined;
    if (wantCode && codeIp) {
      try {
        otp = serveCode(codeIp, JSON.stringify(payload), exp);
      } catch (err) {
        console.log(
          `(Kein Code: Port ${OTP_PORT} auf ${codeIp} belegt – ${err instanceof Error ? err.message : err})`,
        );
      }
    }
    const until = new Date(exp * 1000).toLocaleTimeString("de-DE", {
      hour: "2-digit",
      minute: "2-digit",
    });
    console.log(`Mit der iPhone-Kamera oder in Hollr scannen – oder in Hollr „Code eingeben“:`);
    if (otp) console.log(`\n      Code:  ${otp.code}\n`);
    console.log(`Gültig bis ${until} (${PAIRING_TTL_SEC / 60} Min.), einmal nutzbar.`);
    console.log(
      `Verbindung: ${MODE_LABEL[mode]} · ${payload.u}@${payload.a.join(" / ")}:${payload.p}`,
    );
    console.log(`Host-Key: ${payload.fp}`);
    if (mode === "tailscale") console.log(IPHONE_TAILSCALE_HINT);
    if (args.includes("--link")) console.log(`\nLink (wie ein Passwort behandeln):\n${url}`);
    return { id, exp, otp };
  };

  let current = await issue();
  if (!interactive && !current.otp) return 0;
  // Strg+C, closed terminal: the one-time key must not outlive this command
  const abort = () => {
    current.otp?.stop();
    removeBootstrap(current.id);
    process.exit(130);
  };
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, abort);

  // wait for the phone: confirm here, "n" = new code, then report the result
  const lines: string[] = [];
  if (interactive) {
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk: string) =>
      lines.push(...chunk.split("\n").filter((_, i, a) => i < a.length - 1 || _)),
    );
  }
  console.log(
    interactive
      ? "\nWarte auf das iPhone … („n“ + Enter = neuer Code, Strg+C = Abbrechen)"
      : "\nWarte auf das iPhone …",
  );
  const before = new Set(listDevices().map((d) => d.id));
  try {
    while (Date.now() / 1000 < current.exp) {
      const request = pendingRequest(current.id);
      if (request) {
        process.stdout.write(
          `\n„${request.name}“ möchte sich mit diesem Rechner koppeln. Erlauben? [J/n] `,
        );
        lines.length = 0;
        while (!lines.length) await Bun.sleep(100);
        const allow = !/^n/i.test(lines.shift()?.trim() ?? "");
        answerRequest(current.id, allow);
        if (!allow) {
          removeBootstrap(current.id);
          console.log("Abgelehnt – der Code ist damit verbraucht.");
          return 1;
        }
      } else if (lines.length) {
        const line = lines.shift()?.trim().toLowerCase();
        if (line === "n") {
          current.otp?.stop();
          removeBootstrap(current.id);
          console.log("\nNeuer Code:\n");
          current = await issue();
        }
      }
      const added = listDevices().find((d) => !before.has(d.id));
      if (added) {
        console.log(
          `\n✓ ${added.name} ist gekoppelt (Gerät ${added.id}). Entfernen jederzeit mit: hollr revoke ${added.id}`,
        );
        return 0;
      }
      await Bun.sleep(400);
    }
    console.log("\nDer Code ist abgelaufen. Neu:  hollr pair");
    return 1;
  } finally {
    current.otp?.stop();
    // nothing paired (expired, rejected, aborted): drop the one-time key now, not only at expiry
    if (!listDevices().some((d) => !before.has(d.id))) removeBootstrap(current.id);
    for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.off(sig, abort);
    process.stdin.pause();
  }
}

async function main(argv: string[]): Promise<number> {
  const [cmd = "help", ...args] = argv;
  switch (cmd) {
    case "gate":
      return gate(args.includes("--peer"));
    case "enroll":
      return enrollCmd(args[0] ?? "");
    case "pair":
      return pair(args);
    case "devices": {
      const devices = listDevices();
      if (devices.length === 0) console.log("Noch keine Geräte gekoppelt. → hollr pair");
      for (const d of devices)
        console.log(
          `${d.id}  ${d.name.padEnd(24)}  ${d.fingerprint}${d.kind === "peer" ? "  hollr eines anderen Rechners (nur Werkzeuge)" : ""}`,
        );
      return 0;
    }
    case "revoke": {
      const removed = revokeDevice(args[0] ?? "");
      console.log(
        removed.length
          ? `Entfernt: ${removed.map((d) => d.name || d.id).join(", ")}`
          : "Nichts gefunden.",
      );
      return removed.length ? 0 : 1;
    }
    case "doctor":
      return runDoctor(hollrCli());
    case "mcp": {
      const readOnly = args.includes("--read-only");
      if (args[0] === "config") {
        const os = await import("node:os");
        const ts = tailscaleInfo();
        // clients keep this entry: the installed hollr, which updates keep current – not a build that runs it once
        const installed = installedHollr();
        console.log(
          mcpConfigText({
            cli: installed ? [installed] : hollrCli(),
            user: os.userInfo().username,
            host:
              ts.state === "Running" && ts.dnsName ? ts.dnsName.replace(/\.$/, "") : os.hostname(),
            readOnly,
          }),
        );
        return 0;
      }
      // `ssh host hollr mcp` starts with a minimal PATH; the gate children inherit this one
      process.env.PATH = installerPath() ?? process.env.PATH;
      return runMcp({ cli: hollrCli(), version: VERSION, readOnly });
    }
    case "watch":
      return runWatch();
    case "push": {
      const [sub = "status", ...rest] = args;
      if (sub === "setup") {
        const [file = "", keyId = "", teamId = ""] = rest;
        if (!file) {
          console.log("hollr push setup <AuthKey_XXXX.p8> <KEY_ID> <TEAM_ID>");
          return 2;
        }
        setupPush(file, keyId, teamId, flag(rest, "--bundle")[0]);
        console.log("APNs-Schlüssel gespeichert. Test: hollr push test");
        return 0;
      }
      if (sub === "test") {
        const sent = await sendNotice({
          title: "Hollr",
          subtitle: (await import("node:os")).hostname(),
          body: "Test-Mitteilung – Push funktioniert.",
          thread: "hollr-test",
          kind: "done",
          data: {},
        });
        console.log(`An ${sent} von ${pushDevices().length} Gerät(en) gesendet.`);
        return sent ? 0 : 1;
      }
      const config = pushConfig();
      console.log(
        config
          ? `APNs: Key ${config.keyId}, Team ${config.teamId}, ${config.bundleId}`
          : "APNs: nicht eingerichtet (hollr push setup)",
      );
      for (const d of pushDevices())
        console.log(`  ${d.name.padEnd(20)} ${d.env.padEnd(10)} …${d.token.slice(-8)}`);
      return 0;
    }
    case "logs": {
      const n = Number(args[0] ?? 60);
      const res = Bun.spawnSync(["tail", "-n", String(n), LOG_FILE]);
      process.stdout.write(res.stdout.toString() || "(noch keine Logs)\n");
      return 0;
    }
    case "recto":
      return rectoCli(args);
    case "plugin":
      return pluginCmd(args);
    case "session":
      if (args[0] === "new") return sessionNew(args.slice(1));
      console.log("hollr session new --kind K --cwd D --label L [--prompt T]");
      return 2;
    case "agents":
      json(await new Herdr().agents());
      return 0;
    case "tree": {
      const workspaces = await new Herdr().tree();
      stampPanes(workspaces);
      markLingering(workspaces);
      json(workspaces);
      return 0;
    }
    case "version":
    case "--version":
      console.log(VERSION);
      return 0;
    case "tools":
      return toolsCommand(args, toolIo());
    default: {
      // every tool of `hollr mcp` is a command of the same name (toolcli.ts); `hollr machines` is list_machines
      // that also asks every machine whether it answers
      const tool = findTool(cmd === "machines" ? "list_machines" : cmd);
      if (tool) {
        // like `hollr mcp`: over ssh the PATH is minimal; the gate children inherit this one
        process.env.PATH = installerPath() ?? process.env.PATH;
        return toolCommand(tool, cmd === "machines" ? ["--probe", ...args] : args, toolIo());
      }
      console.log(`hollr ${VERSION}

  hollr pair [--name LABEL] [--host ADDR] [--port N] [--link]   iPhone koppeln (QR-Code)
  hollr devices                                                 gekoppelte Geräte
  hollr machines                                                deine Rechner: erreichbar? hollr-Version? (list_machines)
  hollr revoke <id|name>                                        Gerät entfernen
  hollr doctor                                                  Server-Setup prüfen
  hollr logs [n]                                                letzte Log-Zeilen
  hollr push setup <key.p8> <KEY_ID> <TEAM_ID>                  Push-Mitteilungen einrichten
  hollr push [status|test]                                      Push prüfen
  hollr watch                                                   Wächter (läuft als systemd-Dienst)
  hollr plugin link|unlink|list|stop|update …                   Plugins verwalten
  hollr session new --kind K --cwd D --label L [--prompt T]     neue Agent-Sitzung in herdr
  hollr mcp [--read-only]                                       MCP-Server (stdio) für andere Tools
  hollr mcp config [--read-only]                                Einträge für Claude Code, Cursor …
  hollr tools [gruppe] [--json]                                 was Agenten von außen sehen und tun können
  hollr <werkzeug> [wert …] [--option wert …]                   ein Werkzeug ausführen, dieselben wie über MCP (--help)
  hollr <werkzeug> … --machine NAME                             dasselbe auf einem anderen deiner Rechner
  hollr link_machine --machine NAME [--link LINK]               diesen Rechner mit einem anderen verbinden
  hollr recto [pfad|link] · link · bild · check · fenster       Recto öffnen, Links schreiben (hollr recto help)`);
      return cmd === "help" || cmd === "--help" ? 0 : 2;
    }
  }
}

if (import.meta.main) {
  main(Bun.argv.slice(2))
    // let large outputs (timeline) drain into the SSH channel before exiting
    .then(async (code) => {
      await pendingOutput;
      process.exit(code);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
