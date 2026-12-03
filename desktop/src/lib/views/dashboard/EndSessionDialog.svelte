<script lang="ts">
  // „Sitzung beenden?“ for the session menu of Inbox and Übersicht (sessionMenu.svelte.ts sets `ending.ref`).
  import * as api from "$lib/api";
  import { t } from "$lib/i18n";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import { endSession, ending } from "./sessionMenu.svelte";
  import { refTitle } from "./util";
</script>

{#if ending.ref}
  {@const r = ending.ref}
  <ConfirmDialog title={t("Sitzung beenden?")} confirmLabel={t("Sitzung beenden")}
    message={`${t("„{title}“ wird in herdr geschlossen und {agent} beendet.", { title: refTitle(r), agent: r.pane.agent ?? "Shell" })}${api.lastPaneOf(r.workspace) ? ` ${t("Der Space bleibt – mit einem leeren Terminal.")}` : ""}`}
    onConfirm={() => endSession(r)} onClose={() => (ending.ref = null)} />
{/if}
