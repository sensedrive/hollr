import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir, platform, userInfo } from "node:os";
import { join } from "node:path";
import { herdrBin } from "./herdr";
import { MAC_SETUP, MIC_DEVICE, macAudioMissing, SPEAKER_DEVICE } from "./macaudio";
import { tailscaleInfo, tailscaleSteps } from "./network";
import { authorizedKeysPath, hostKeyFingerprint, listDevices } from "./pairing";
import { probeMcp } from "./mcp";
import { pulseAvailable } from "./pulse";

interface Check {
  name: string;
  ok: boolean;
  detail: string;
  fix?: string;
  /** the app's one-click fix (SetupChecklist) */
  action?: string;
}

function which(cmd: string): string | undefined {
  const local = join(homedir(), ".local", "bin", cmd);
  if (existsSync(local)) return local;
  const res = Bun.spawnSync(["sh", "-c", `command -v ${cmd}`]);
  return res.exitCode === 0 ? res.stdout.toString().trim() : undefined;
}

function version(cmd: string, ...args: string[]): string {
  try {
    const res = Bun.spawnSync([cmd, ...args]);
    return (res.stdout.toString() || res.stderr.toString()).trim().split("\n")[0] ?? "";
  } catch {
    return "";
  }
}

const mac = platform() === "darwin";

type Run = (
  cmd: string[],
  stdin?: string,
  env?: Record<string, string>,
) => Promise<{ ok: boolean; out: string; err: string }>;

const runCmd: Run = async (cmd, stdin, env) => {
  try {
    const proc = Bun.spawn(cmd, {
      stdin: stdin === undefined ? "ignore" : new TextEncoder().encode(stdin),
      stdout: "pipe",
      stderr: "pipe",
      env: { ...Bun.env, ...env },
    });
    const timer = setTimeout(() => proc.kill(), 15_000);
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    clearTimeout(timer);
    return { ok: code === 0, out, err };
  } catch (e) {
    return { ok: false, out: "", err: String(e) };
  }
};

const firstLine = (s: string) => s.trim().split("\n")[0] ?? "";
// SecKeychain's errSecInteractionNotAllowed: the login keychain of an SSH session stays locked
const KEYCHAIN_LOCKED = /-25308|interaction is not allowed/i;

function readText(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

/** GitHub as Hollr's sessions see it – on a Mac over SSH, where the login keychain stays locked: gh's token and
 *  git's https credentials have to come from files (Settings › Zugänge puts them there), Docker's too. */
export async function githubChecks(
  run: Run = runCmd,
  find: (name: string) => string | undefined = which,
  onMac = mac,
  home = homedir(),
): Promise<Check[]> {
  const checks: Check[] = [];
  const gh = find("gh");
  let ghOk = false;
  if (!gh) {
    checks.push({
      name: "GitHub (gh)",
      ok: false,
      detail: "gh fehlt",
      fix: onMac ? "brew install gh" : "sudo apt-get install -y gh",
    });
  } else {
    const token = await run([gh, "auth", "token", "--hostname", "github.com"]);
    ghOk = token.ok && token.out.trim() !== "";
    // gh knows the host but can't read its token: it is in the keychain
    const known = /^github\.com:/m.test(
      readText(join(Bun.env.GH_CONFIG_DIR ?? join(home, ".config", "gh"), "hosts.yml")),
    );
    checks.push({
      name: "GitHub (gh)",
      ok: ghOk,
      detail: ghOk
        ? "Token lesbar"
        : onMac && known
          ? "Token liegt im macOS-Schlüsselbund – über SSH nicht lesbar"
          : "nicht angemeldet",
      fix: "Hollr › Einstellungen › Zugänge › GitHub",
      action: "access",
    });
  }
  // what git push/fetch over https would get – asked without network and without prompting
  const cred = await run(["git", "credential", "fill"], "protocol=https\nhost=github.com\n\n", {
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
  });
  const credOk = cred.ok && /^password=./m.test(cred.out);
  checks.push({
    name: "git → GitHub",
    ok: credOk,
    detail: credOk
      ? "Zugangsdaten für https://github.com"
      : KEYCHAIN_LOCKED.test(cred.err)
        ? "git fragt den macOS-Schlüsselbund – über SSH gesperrt"
        : "keine Zugangsdaten für https://github.com",
    fix: "gh auth setup-git --hostname github.com",
    // the fix hands git to gh – only worth it once gh itself has a token
    ...(ghOk ? { action: "setup-git" } : {}),
  });
  if (onMac && find("docker")) {
    let store = "";
    try {
      store = String(
        JSON.parse(readText(join(home, ".docker", "config.json")) || "{}").credsStore ?? "",
      );
    } catch {}
    const helper = store ? find(`docker-credential-${store}`) : undefined;
    if (helper) {
      const listed = await run([helper, "list"]);
      checks.push({
        name: "Docker-Zugangsdaten",
        ok: listed.ok,
        detail: listed.ok
          ? store
          : KEYCHAIN_LOCKED.test(listed.err)
            ? "Docker fragt den macOS-Schlüsselbund – über SSH gesperrt, auch öffentliche Images laden nicht"
            : `docker-credential-${store}: ${firstLine(listed.err)}`,
        fix: "jq 'del(.credsStore)' ~/.docker/config.json > ~/.docker/c.json && mv ~/.docker/c.json ~/.docker/config.json",
      });
    }
  }
  return checks;
}

export async function collectChecks(): Promise<Check[]> {
  const checks: Check[] = [];
  const herdr = herdrBin();
  const herdrOk = herdr !== "herdr" || Boolean(which("herdr"));
  checks.push({
    name: "herdr",
    ok: herdrOk,
    detail: herdrOk ? version(herdr, "--version") : "nicht gefunden",
    fix: "curl -fsSL https://herdr.dev/install.sh | sh",
  });
  const omp = which("omp");
  checks.push({
    name: "omp",
    ok: Boolean(omp),
    detail: omp ? version(omp, "--version") : "nicht gefunden",
    fix: "curl -fsSL https://omp.sh/install | sh",
  });
  if (!mac) {
    for (const tool of ["pactl", "pacat"]) {
      const path = which(tool);
      checks.push({
        name: tool,
        ok: Boolean(path),
        detail: path ?? "nicht gefunden",
        fix: mac
          ? "brew install pulseaudio"
          : "sudo apt-get install -y pulseaudio pulseaudio-utils",
      });
    }
    const pulse = await pulseAvailable();
    checks.push({
      name: "PulseAudio läuft",
      ok: pulse,
      detail: pulse ? "ja" : "nein",
      fix: mac
        ? 'launchctl kickstart -k "gui/$(id -u)/app.hollr.pulseaudio"  (oder Installer erneut ausführen)'
        : "systemctl --user enable --now pulseaudio.socket pulseaudio.service",
    });
  }
  if (mac) {
    const missing = macAudioMissing();
    checks.push({
      name: "Live-Audio (BlackHole)",
      ok: missing.length === 0,
      detail: missing.length ? `fehlt: ${missing.join(", ")}` : `${MIC_DEVICE} · ${SPEAKER_DEVICE}`,
      fix: MAC_SETUP,
    });
    const ssh = await sshListening();
    checks.push({
      name: "SSH (Entfernte Anmeldung)",
      ok: ssh,
      detail: ssh ? "Port 22 offen" : "aus",
      fix: "Systemeinstellungen → Allgemein → Teilen → Entfernte Anmeldung",
    });
  } else {
    const linger = Bun.spawnSync([
      "loginctl",
      "show-user",
      userInfo().username,
      "-p",
      "Linger",
    ]).stdout.toString();
    checks.push({
      name: "Dienste ohne Login (linger)",
      ok: linger.includes("Linger=yes"),
      detail: linger.trim() || "unbekannt",
      fix: `sudo loginctl enable-linger ${userInfo().username}`,
    });
  }
  // remote access (optional): Tailscale reaches this machine from anywhere without open ports
  const ts = tailscaleInfo();
  checks.push({
    name: "Tailscale (Fernzugriff)",
    ok: true,
    detail: !ts.installed
      ? "nicht installiert (optional)"
      : ts.state === "Running"
        ? `läuft · ${ts.dnsName ?? ts.ips[0] ?? ""}`
        : `${ts.state ?? "?"} – ${tailscaleSteps(ts)[0] ?? ""}`,
  });
  let fp = "";
  try {
    fp = hostKeyFingerprint();
  } catch {}
  checks.push({
    name: "SSH-Host-Key",
    ok: Boolean(fp),
    detail: fp || "fehlt",
    fix: "sudo ssh-keygen -A",
  });
  const ak = authorizedKeysPath();
  const akMode = existsSync(ak) ? (statSync(ak).mode & 0o777).toString(8) : "fehlt";
  checks.push({
    name: "authorized_keys",
    // sshd only refuses keys files others can write to
    ok: akMode === "fehlt" || (Number.parseInt(akMode, 8) & 0o022) === 0,
    detail: `${ak} (${akMode})`,
    fix: `chmod 600 ${ak}`,
  });
  checks.push({ name: "Gekoppelte Geräte", ok: true, detail: String(listDevices().length) });
  checks.push(...(await githubChecks()));
  return checks;
}

async function sshListening(): Promise<boolean> {
  try {
    const socket = await Bun.connect({
      hostname: "127.0.0.1",
      port: 22,
      socket: { data() {} },
    });
    socket.end();
    return true;
  } catch {
    return false;
  }
}

export async function runDoctor(cli: string[]): Promise<number> {
  const checks = await collectChecks();
  // not in collectChecks: sysinfo.ts calls that on every app poll, a spawn costs too much there
  const probe = await probeMcp(cli);
  checks.push({
    name: "MCP (hollr mcp)",
    ok: "tools" in probe,
    detail: "tools" in probe ? `${probe.tools} Werkzeuge (nur lesend geprüft)` : probe.error,
    fix: "hollr mcp config",
  });
  let failed = 0;
  for (const c of checks) {
    console.log(`${c.ok ? "✅" : "❌"} ${c.name.padEnd(28)} ${c.detail}`);
    if (!c.ok) {
      failed++;
      if (c.fix) console.log(`   → ${c.fix}`);
    }
  }
  console.log(
    failed ? `\n${failed} Problem(e) gefunden.` : "\nAlles bereit. Weiter mit: hollr pair",
  );
  return failed ? 1 : 0;
}
