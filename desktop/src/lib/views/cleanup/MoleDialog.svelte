<script lang="ts">
  // The confirmation before Mole runs: purge lists exactly the preview's candidates (kind, size) and says it is final
  // – Mole deletes directly, no Trash, no undo; clean shows the preview's groups and says that it empties the Trash
  // (unless protected in `mo clean --whitelist`) and skips system-level parts (no sudo); install names the Homebrew
  // command. Confirming closes at once: the server runs it as a job (AGENTS.md).
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import { type MoleJobId, type MoleState, purgeTargets } from "./cleanup";

  let { id, mole, onClose, onConfirm }: { id: MoleJobId; mole: MoleState; onClose: () => void; onConfirm: () => void } = $props();

  const targets = $derived(purgeTargets(mole));
  const deps = $derived(targets.filter((i) => i.kind === "deps").reduce((n, i) => n + (i.size ?? 0), 0));
  const build = $derived(targets.filter((i) => i.kind === "build").reduce((n, i) => n + (i.size ?? 0), 0));
  const clean = $derived(mole.clean);
  const title = $derived(
    id === "mole-install" ? t("Mole installieren?")
    : id === "mole-purge" ? t("{n} Projekt-Artefakte mit Mole entfernen?", { n: targets.length })
    : t("Mit Mole aufräumen?"));
</script>

<Modal icon={id === "mole-install" ? "download" : "trash"} tone={id === "mole-install" ? "default" : "danger"} place="center" width={620} {title} {onClose}>
  {#if id === "mole-install"}
    <p class="muted">{t("Homebrew installiert Mole (tw93/Mole, GPL) – nur die Kommandozeile „mo“. Danach zeigt Hollr Moles Vorschau; aufgeräumt wird nur auf deinen Klick.")}</p>
    <div class="cmdbox mono">$ brew install mole</div>
  {:else if id === "mole-purge"}
    <p class="muted">{t("Genau diese Liste aus Moles Vorschau. Findet Mole beim Lauf etwas Neues dazu, bricht Hollr ab und zeigt die neue Vorschau. Abhängigkeiten brauchen einen Download, Build-Ausgabe baut sich offline neu.")}</p>
    <div class="list">
      {#each targets as i (i.path)}
        <div class="item"><span class="nm mono">{i.path}</span>
          <span class="pill {i.kind}">{i.kind === "deps" ? t("Abhängigkeiten") : t("Build-Ausgabe")}</span>
          <span class="size mono">{i.size === null ? "?" : bytes(i.size)}</span></div>
      {/each}
    </div>
    <div class="box orange"><Icon name="alert" size={14} /><span>{t("Endgültig – Mole löscht sie direkt, ohne Papierkorb und ohne Rückgängig.")}</span></div>
    <div class="free"><Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(deps + build)}</b>
      <span class="dim">· {t("Abhängigkeiten {size} (Download)", { size: bytes(deps) })} · {t("Build-Ausgabe {size}", { size: bytes(build) })}</span></div>
  {:else if clean}
    <p class="muted">{t("Mole sucht beim Lauf neu – die Gruppen sind seine letzte Vorschau (die ganze Liste: ~/.config/mole/clean-list.txt). Was Mole entfernt, ist endgültig weg.")}</p>
    <div class="list">
      {#each clean.preview.sections as s (s.name)}
        <div class="item"><span class="nm">{s.name}</span><span class="dim small">{t("{n} Einträge", { n: s.items })}</span><span class="size mono">{bytes(s.size)}</span></div>
      {/each}
    </div>
    {#if clean.preview.trash}
      <div class="box orange"><Icon name="trash" size={14} /><span>{t("Der Papierkorb wird geleert ({n} Einträge) – außer du schützt ihn in „mo clean --whitelist“.", { n: clean.preview.trash.items })}</span></div>
    {:else}
      <div class="box muted"><Icon name="trash" size={14} /><span>{t("mo clean leert den Papierkorb, wenn er nicht in „mo clean --whitelist“ geschützt ist – in dieser Vorschau ist er nicht dabei.")}</span></div>
    {/if}
    <div class="box muted"><Icon name="lock" size={14} /><span>{t("Systemweite Caches lässt Mole aus: sie bräuchten Administrator-Rechte, und Hollr ruft Mole nie mit sudo auf.")}</span></div>
    <div class="free"><Icon name="drive" size={15} />{t("Wird frei: etwa")} <b class="mono">{bytes(clean.preview.total)}</b></div>
  {/if}
  <div class="buttons">
    <span class="cmd mono">{id === "mole-install" ? "brew install mole" : id === "mole-purge" ? "mo purge --yes" : "mo clean"}</span>
    <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
    <button class="btn primary" class:danger-fill={id !== "mole-install"} onclick={onConfirm}>
      <Icon name={id === "mole-install" ? "download" : "trash"} size={14} />
      {id === "mole-install" ? t("Installieren") : id === "mole-purge" ? t("{n} endgültig entfernen", { n: targets.length }) : t("Mit Mole aufräumen")}</button>
  </div>
</Modal>

<style>
  p { margin: 0 0 12px; font-size: 13px; }
  .list { display: grid; padding: 6px 12px; border-radius: var(--r-row); background: var(--raised); max-height: 280px; overflow-y: auto; }
  .item { display: flex; align-items: center; gap: 10px; min-height: 32px; }
  .item + .item { box-shadow: inset 0 1px 0 var(--border); }
  .nm { flex: 1; min-width: 0; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .size { width: 64px; text-align: right; font-size: 12px; font-weight: 600; flex: none; }
  .pill { display: inline-flex; align-items: center; height: 18px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 550; white-space: nowrap; flex: none; }
  .pill.deps { color: var(--orange); background: color-mix(in srgb, var(--orange) 15%, transparent); }
  .pill.build { color: var(--blue); background: color-mix(in srgb, var(--blue) 15%, transparent); }
  .dim { color: var(--dim); }
  .small { font-size: 11.5px; }
  .box { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0 0; padding: 10px 12px; border-radius: var(--r-row); font-size: 13px; }
  .box :global(svg) { flex: none; margin-top: 2px; }
  .box.orange { color: var(--orange); font-weight: 550; background: color-mix(in srgb, var(--orange) 9%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--orange) 30%, transparent); }
  .box.muted { color: var(--muted); box-shadow: inset 0 0 0 1px var(--border); }
  .cmdbox { padding: 10px 12px; border-radius: var(--r-row); background: var(--raised); font-size: 12.5px; }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; color: var(--muted); flex-wrap: wrap; }
  .free b { color: var(--fg); font-size: 12.5px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { margin-right: auto; font-size: 11.5px; color: var(--dim); }
  .danger-fill { background: var(--red); border-color: var(--red); color: white; }
</style>
