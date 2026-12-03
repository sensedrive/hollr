// App settings, persisted in the webview's localStorage (per device, like UserDefaults on iOS).
import { migrateLightTheme } from "./theme";

const KEY = "hollr.settings";
/** set once the Hollr Next light default was applied: a later deliberate "Catppuccin Latte" then sticks */
const MIGRATED_KEY = "hollr.nextThemeMigrated";

export interface Settings {
  /** theme: fixed palette, or dark/light following the system */
  followSystem: boolean;
  theme: string;
  darkTheme: string;
  lightTheme: string;
  /** UI zoom factor (0.7 … 1.6), the desktop "Ansicht skalieren" */
  zoom: number;
  /** "system" | "de" | "en" */
  lang: string;
  /** desktop notifications when an agent waits / finishes / fails */
  notify: boolean;
  /** show plain shells in session lists */
  showShells: boolean;
  /** last build the "Neuigkeiten" were seen for */
  seenNotes: number;
  /** app lock: Touch ID / password on start and after more than 30 s away (iOS "security.faceID") */
  appLock: boolean;
  /** a session's chat or terminal view – the last choice made, for sessions that have none of their own yet (viewPrefs) */
  viewMode: "chat" | "terminal";
  /** omp /live with headphones: no echo gate, the mic stays open while omp speaks */
  liveHeadphones: boolean;
  /** Settings › Live: "local" = the conversation on this computer where it can run (docs/live-local), "omp" = omp /live */
  liveMode: "local" | "omp";
  /** local Live: progress sentences while omp works (the still-working filler stays) */
  liveNarration: boolean;
  /** local Live: the spoken summary when omp is done – short 1–3 sentences, medium 4–6 */
  liveSummary: "short" | "medium";
  /** local Live: an acknowledgement ("Okay, mach ich.") right after each utterance */
  liveFillers: boolean;
  /** the chat's overview ruler at its right edge (⋯ menu "Übersicht") */
  chatOverview: boolean;
  /** prompt snippets (chips) above the composer */
  composerChips: boolean;
  /** plugins pinned to the sidebar's top navigation (server + plugin id; name as shown when pinned) */
  pinnedPlugins: { server: string; id: string; name: string }[];
  /** new versions are downloaded and installed in the background (updater.svelte.ts); off: the sidebar offers them */
  autoUpdate: boolean;
}

const defaults: Settings = {
  followSystem: false,
  theme: "Hollr",
  darkTheme: "Hollr",
  lightTheme: "Hollr Hell",
  zoom: 1,
  lang: "system",
  notify: true,
  showShells: false,
  seenNotes: 0,
  appLock: false,
  viewMode: "chat",
  liveHeadphones: false,
  liveMode: "local",
  liveNarration: false,
  liveSummary: "short",
  liveFillers: true,
  chatOverview: true,
  composerChips: false,
  pinnedPlugins: [],
  autoUpdate: true,
};

function load(): Settings {
  try {
    const saved = migrateLightTheme(JSON.parse(localStorage.getItem(KEY) ?? "{}"), localStorage.getItem(MIGRATED_KEY) !== null);
    localStorage.setItem(MIGRATED_KEY, "1");
    return { ...defaults, ...saved };
  } catch {
    return { ...defaults };
  }
}

export const settings = $state<Settings>(load());

$effect.root(() => {
  $effect(() => {
    const snapshot = JSON.stringify(settings);
    try {
      localStorage.setItem(KEY, snapshot);
    } catch {}
  });
});
