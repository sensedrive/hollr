// In-app updates, as the backend runs them (src-tauri/src/updater.rs: hourly check, background download and
// install – there, because WebKit suspends a hidden window's page and its timers). The webview mirrors the state
// for the sidebar pill and Settings › Über and sends the setting "Updates automatisch installieren".
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { settings } from "./settings.svelte";

interface UpdateStatus {
  phase: "idle" | "checking" | "available" | "downloading" | "ready";
  /** the newer version found */
  version: string;
  /** download progress 0…1, null while the size is unknown */
  progress: number | null;
  /** the last check's or install's error, cleared by the next success */
  error: string;
  /** when the last check got an answer (ms) */
  checkedAt: number;
}

export const updater = $state<UpdateStatus>({ phase: "idle", version: "", progress: null, error: "", checkedAt: 0 });

/** `tauri dev` and the browser bridge run no installed app: the backend doesn't update them */
export const updatesEnabled = !import.meta.env.DEV;

export const checkForUpdate = () => invoke("updater_check");
export const installUpdate = () => invoke("updater_install");

/** CI's build of the newest main (`dev` prerelease) – looked for and installed only on request. */
export interface DevBuild {
  version: string;
  /** the commit it was built from */
  notes: string | null;
}
/** null: none newer than this app */
export const findDevBuild = () => invoke<DevBuild | null>("updater_dev_check");
export const installDevBuild = () => invoke("updater_dev_install");

/** From the app shell: follows the backend's state and hands it the setting. Returns the stop. */
export function startUpdater(): () => void {
  if (!updatesEnabled) return () => {};
  let unlisten = () => {};
  let stopped = false;
  listen<UpdateStatus>("updater", (e) => Object.assign(updater, e.payload))
    .then((off) => (stopped ? off() : (unlisten = off)))
    .catch(() => {});
  invoke<UpdateStatus>("updater_status").then((s) => Object.assign(updater, s), () => {});
  const stopAuto = $effect.root(() => {
    $effect(() => void invoke("updater_set_auto", { on: settings.autoUpdate }).catch(() => {}));
  });
  return () => {
    stopped = true;
    unlisten();
    stopAuto();
  };
}
