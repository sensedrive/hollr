<script lang="ts">
  // „… beenden?“ – names exactly what ends: PID, name, project/space, ports and the memory it frees, the biggest of its
  // processes below. SIGTERM first; an agent of an open session says so loudly (its button too). `kill`: the second
  // confirmation after SIGTERM was not enough – SIGKILL, with what that leaves behind. Confirming closes it at once:
  // the server ends it in the background and the row shows it (AGENTS.md).
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import type { ProcEntry } from "./procs";

  let { e, kill = false, onClose, onConfirm, onSpace }: {
    e: ProcEntry;
    kill?: boolean;
    onClose: () => void;
    onConfirm: () => void;
    /** „Lieber im Space selbst beenden?“ */
    onSpace?: () => void;
  } = $props();

  const title = $derived(kill ? t("Hart beenden?")
    : e.session ? t("Agent einer offenen Sitzung beenden?")
    : e.group === "dev" ? t("Dev-Server beenden?")
    : e.group === "browser" ? t("Test-Browser beenden?")
    : e.group === "agents" ? t("Agent beenden?") : t("Prozess beenden?"));
  const where = $derived([
    e.session && e.title ? `${e.space?.label ?? e.project ?? ""}${e.space || e.project ? ", " : ""}${t("Sitzung „{title}“", { title: e.title })}` : (e.project ?? e.space?.label ?? ""),
    e.ports.length ? (e.ports.length === 1 ? t("Port {ports}", { ports: e.ports[0]! }) : t("Ports {ports}", { ports: portList(e.ports) })) : "",
  ].filter(Boolean).join(", "));
  const left = $derived(kill ? (e.job?.left?.length ?? e.count) : e.count);
  const shown = $derived(e.members.slice(0, 5));
  const pids = $derived((kill && e.job?.left?.length ? e.job.left : [e.pid, ...e.members.map((m) => m.pid).filter((p) => p !== e.pid)]).slice(0, 3));

  function portList(ports: number[]): string {
    return ports.length > 3 ? `${ports.slice(0, 2).join(", ")} + ${ports.length - 2}` : ports.join(", ");
  }
</script>

<Modal icon="stop" tone="danger" place="center" width={560} {title} {onClose}>
  <div class="who">
    {#if kill}
      {e.name} · {t("{n} Prozesse laufen nach SIGTERM weiter", { n: left })}, {bytes(e.rss)}
    {:else if where}
      {t("Beendet PID {pid} {name} ({where}), {size}", { pid: e.pid, name: e.name, where, size: bytes(e.rss) })}
    {:else}
      {t("Beendet PID {pid} {name}, {size}", { pid: e.pid, name: e.name, size: bytes(e.rss) })}
    {/if}
  </div>

  {#if kill}
    <div class="loud">
      <div class="lhead"><Icon name="alert" size={14} />{t("SIGKILL lässt keine Zeit zum Aufräumen")}</div>
      <div>{t("Offene Dateien, Sperren und temporäre Profile bleiben liegen. Für einen verwaisten Test-Browser ist das in Ordnung – für eine Datenbank nicht.")}</div>
    </div>
  {:else}
    {#if e.session}
      <div class="loud">
        <div class="lhead"><Icon name="alert" size={14} />{t("Das ist der Agent hinter einer offenen Sitzung")}</div>
        <div>{t("Was er gerade tut, bricht ab. Der Space {space} bleibt offen, das Pane zeigt danach nur noch die Shell.", { space: e.space?.label ?? "" })}</div>
      </div>
      {#if onSpace}
        <p class="muted alt">{t("Lieber im Space selbst beenden?")}
          <button class="btn ghost small" onclick={onSpace}><Icon name="layers" size={14} />{t("Space öffnen")}</button></p>
      {/if}
    {/if}
    <p class="muted">
      {#if e.count > 1}{e.group === "dev" ? t("Der ganze Stack endet: {n} Prozesse.", { n: e.count }) : t("{n} Prozesse enden mit ihm.", { n: e.count })}{/if}
      {#if e.service}{t("Gestartet als omp-Dienst {name}.", { name: e.service })}{/if}
      {t("Erst freundlich (SIGTERM) – was nach 10 s noch läuft, zeigt Hollr dir an.")}
    </p>
    {#if e.count > 1}
      <div class="members mono">
        {#each shown as m (m.pid)}
          <div class="m"><span class="pid">{m.pid}</span><span class="mb">{bytes(m.rss)}</span><span class="n">{m.name}</span></div>
        {/each}
        {#if e.count > shown.length}<div class="dim">{t("… und {n} weitere", { n: e.count - shown.length })}</div>{/if}
      </div>
    {/if}
    <div class="free"><Icon name="cpu" size={15} />{t("Wird frei:")} <b class="mono">{bytes(e.rss)}</b>
      {#if e.ports.length}<span class="dim">· {t("die Ports {ports} werden frei", { ports: portList(e.ports) })}</span>{/if}</div>
  {/if}

  <div class="buttons">
    <span class="cmd mono">kill -{kill ? "KILL" : "TERM"} {pids.join(" ")}{left > pids.length ? " …" : ""}</span>
    <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
    <button class="btn solid-danger" onclick={onConfirm}><Icon name="stop" size={14} />
      {kill ? t("Hart beenden") : e.session ? t("Agent trotzdem beenden") : t("Beenden")}</button>
  </div>
</Modal>

<style>
  .who { font-size: 12.5px; color: var(--muted); margin-top: -4px; user-select: text; }
  p { margin: 12px 0; font-size: 13px; }
  .alt { display: flex; align-items: center; gap: 8px; }
  .loud { display: grid; gap: 6px; padding: 12px 14px; margin-top: 14px; border-radius: var(--r-row); font-size: 12.5px; color: var(--muted);
    background: color-mix(in srgb, var(--red) 10%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--red) 38%, transparent); }
  .lhead { display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 650; color: var(--red); }
  .members { display: grid; gap: 4px; padding: 10px 12px; border-radius: var(--r-row); background: var(--raised); font-size: 11.5px; color: var(--muted); }
  .m { display: flex; gap: 10px; min-width: 0; }
  .pid { width: 52px; color: var(--dim); flex: none; }
  .mb { width: 62px; text-align: right; flex: none; }
  .n { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .dim { color: var(--dim); }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; color: var(--muted); }
  .free b { color: var(--fg); font-size: 12.5px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { margin-right: auto; font-size: 11.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .solid-danger { background: var(--red); border-color: var(--red); color: #fff; }
</style>
