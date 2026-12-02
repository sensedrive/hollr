// In-app updates: the newest GitHub release carries a latest.json whose packages CI signed
// (.github/workflows/desktop.yml, public key in tauri.conf.json). Checked shortly after start and every hour; a newer
// version is downloaded and installed in the background (Settings › Über) and runs from the next start on – the
// sidebar offers the restart. deb/rpm installs ask for the admin password (pkexec), so there they wait for a click.
import { BundleType, getBundleType } from "@tauri-apps/api/app";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { settings } from "./settings.svelte";

type UpdatePhase = "idle" | "checking" | "available" | "downloading" | "ready";

export const updater = $state({
  phase: "idle" as UpdatePhase,
  /** the newer version found */
  version: "",
  /** download progress 0…1, null while the size is unknown */
  progress: null as number | null,
  /** the last check's or install's error, cleared by the next success */
  error: "",
  /** when the last check got an answer (ms) */
  checkedAt: 0,
});

/** `tauri dev` and the browser bridge run no installed app: installing would replace the dev build */
export const updatesEnabled = !import.meta.env.DEV;

const FIRST_CHECK_MS = 15_000;
const CHECK_EVERY_MS = 60 * 60_000;

let pending: Update | null = null;

/** deb/rpm: installing runs `pkexec dpkg -i` / `rpm -U` – a password prompt out of nowhere, so only on a click */
let needsPassword: Promise<boolean> | undefined;
const asksPassword = () =>
  (needsPassword ??= getBundleType().then((b) => b === BundleType.Deb || b === BundleType.Rpm, () => false));

export async function checkForUpdate(): Promise<void> {
  // once installed, every check would find the same version again (the running one is still the old)
  if (!updatesEnabled || updater.phase === "checking" || updater.phase === "downloading" || updater.phase === "ready") return;
  updater.phase = "checking";
  let found: Update | null;
  try {
    found = await check();
  } catch (e) {
    updater.error = e instanceof Error ? e.message : String(e);
    updater.phase = pending ? "available" : "idle";
    return;
  }
  updater.checkedAt = Date.now();
  updater.error = "";
  if (pending && pending !== found) void pending.close().catch(() => {});
  pending = found;
  if (!found) {
    updater.version = "";
    updater.phase = "idle";
    return;
  }
  updater.version = found.version;
  updater.phase = "available";
  if (settings.autoUpdate && !(await asksPassword())) await installUpdate();
}

export async function installUpdate(): Promise<void> {
  const update = pending;
  if (!update || updater.phase !== "available") return;
  updater.phase = "downloading";
  updater.progress = null;
  updater.error = "";
  let total = 0;
  let got = 0;
  try {
    await update.downloadAndInstall((e) => {
      if (e.event === "Started") total = e.data.contentLength ?? 0;
      else if (e.event === "Progress" && total) {
        got += e.data.chunkLength;
        // whole percents: one state change per percent, not per chunk
        const p = Math.min(Math.floor((got / total) * 100), 100) / 100;
        if (p !== updater.progress) updater.progress = p;
      } else if (e.event === "Finished") updater.progress = 1;
    });
  } catch (e) {
    updater.error = e instanceof Error ? e.message : String(e);
    updater.phase = "available";
    return;
  }
  pending = null;
  void update.close().catch(() => {});
  updater.phase = "ready";
}

/** From the app shell: first check shortly after start, then every hour. Returns the stop. */
export function startUpdater(): () => void {
  if (!updatesEnabled) return () => {};
  const first = setTimeout(checkForUpdate, FIRST_CHECK_MS);
  const timer = setInterval(checkForUpdate, CHECK_EVERY_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
