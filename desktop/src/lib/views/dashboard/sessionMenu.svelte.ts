// The session actions of the Inbox (start tab): open (chat, terminal, git, browser), the right-click menu and
// ending a session (asks first – EndSessionDialog shows the question).
import { alertAsk } from "$lib/ask.svelte";
import * as api from "$lib/api";
import { portsIn, projectOf } from "$lib/dashboard";
import { hiddenSpaces } from "$lib/hiddenSpaces.svelte";
import { t } from "$lib/i18n";
import { app, go, mySessions, nav, refresh, type AgentOpen, type PaneRef } from "$lib/store.svelte";
import { ejectSpace } from "../spaces/spaces";
import { sessionCtx } from "./context.svelte";
import type { MenuItem } from "./util";

/** the session whose „Sitzung beenden?“ question is open */
export const ending = $state({ ref: null as PaneRef | null });

export const openSession = (r: PaneRef, how?: AgentOpen, url?: string) =>
  go({ view: "agent", server: r.server.id, pane: r.pane.pane, ...(how ? { open: how } : {}), ...(url ? { url } : {}) });

/** dev servers in the session's project */
export function portsOf(r: PaneRef) {
  const project = projectOf(r.server.id, r.workspace, r.pane.cwd, app.spaces[r.server.id], sessionCtx.byId[r.id]);
  return portsIn(project.root, sessionCtx.ports[r.server.id]);
}

/** leave a view that shows this session for the start page */
function leave(r: PaneRef) {
  const route = nav.route;
  if (route.view === "agent" && route.server === r.server.id && route.pane === r.pane.pane) go({ view: "inbox" });
}

const fail = (e: unknown) => void alertAsk(t("Fehler"), e instanceof Error ? e.message : String(e));

/** The right-click menu of a session; `first`: what the view adds on top (mark seen / unread …). */
export function sessionMenu(r: PaneRef, first: MenuItem[] = []): MenuItem[] {
  const mine = mySessions.ids.includes(r.id);
  return [
    ...first,
    { sep: first.length > 0, label: t("Chat öffnen"), icon: "↗", action: () => openSession(r) },
    { label: t("Terminal öffnen"), icon: ">_", action: () => openSession(r, "terminal") },
    { label: t("Git & Dateien"), icon: "⑂", action: () => openSession(r, "git") },
    ...portsOf(r).map((p) => ({
      label: t("Im Browser öffnen") + ` :${p.port}`, icon: "◍", action: () => openSession(r, "browser", `http://localhost:${p.port}`),
    })),
    // a plain shell shows in the Inbox only while it is one of „my sessions“
    ...(mine && !r.pane.agent ? [{ label: t("Aus der Inbox nehmen"), icon: "◌", action: () => mySessions.remove(r.id) }] : []),
    // a Sandcastle run's or grill's space can't be hidden (hiddenSpaces.svelte.ts)
    ...(hiddenSpaces.canHide(r.server.id, r.workspace.id) ? [{
      sep: true, label: t("Space verstecken"), icon: "◌",
      action: () => { leave(r); hiddenSpaces.hide(r.server.id, r.workspace.id).catch(fail); },
    }] : []),
    { label: t("Space beenden"), hint: t("Tabs und Agenten enden, Dateien und Branch bleiben"), icon: "⏹", danger: true, action: () => void ejectWorkspace(r) },
    { label: t("Sitzung beenden"), icon: "✕", danger: true, action: () => (ending.ref = r) },
  ];
}

async function ejectWorkspace(r: PaneRef) {
  try {
    // the close runs in the background: the space spins in the sidebar until it is gone
    if (await ejectSpace(r.server.id, r.workspace.id, r.workspace.label)) leave(r);
  } catch (e) {
    fail(e);
  }
}

export async function endSession(r: PaneRef) {
  await api.closePane(r.server.id, r.pane.pane);
  mySessions.remove(r.id);
  ending.ref = null;
  await refresh(r.server.id);
}
