<script lang="ts">
  // The one confirmation of every delete in the Git tab: what goes (a list, the first few), why that is safe, the
  // command. What is not aufräumbar needs a second, loud step: a remote branch whose work isn't in main
  // („Trotzdem löschen“, sent with `force`), local branches whose commits main doesn't have (`git branch -D`). A
  // stash shows what dropping it throws away (`git stash show --stat`). On yes the dialog closes at once; the server
  // runs it in the background and the rows say how far it got (AGENTS.md).
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes, errText } from "$lib/serverapi";
  import { relTime } from "$lib/views/dashboard/util";
  import { type Ask, type GhArtifact, type Kind, keepCounts, keepReason, type KeepReason, stashStat, tidyWhy, whyOf } from "./gitclean";

  let { ask, server, where, onClose, onDo }: {
    ask: Ask;
    server: string;
    /** the machine, when the page shows several */
    where?: string;
    onClose: () => void;
    onDo: (req: { kind: Kind; name?: string; names?: string[]; ids?: number[]; force?: boolean }) => void;
  } = $props();

  let step = $state<1 | 2>(1);
  let stat = $state<string | null>(null);
  let statErr = $state("");

  $effect(() => {
    if (ask.kind !== "stash") return;
    stashStat(server, ask.repo.root, ask.stash.sha).then((r) => (stat = r.stat), (e) => (statErr = errText(e)));
  });

  const LIMIT = 8;
  const KEEP: Record<KeepReason, string> = {
    protected: "{n} geschützt",
    open: "{n} mit offenem PR",
    checkedOut: "{n} hier ausgecheckt",
    young: "{n} mit Commits von heute",
    unmerged: "{n} nicht gemergt ohne PR",
    newCommits: "{n} mit neuen Commits nach dem PR",
  };

  const repoLine = $derived([ask.repo.name, ask.repo.slug, where].filter(Boolean).join(" · "));
  const remoteForce = $derived(ask.kind === "remote" && ask.branches.some((b) => !b.tidy));
  const keep = $derived(ask.kind === "remote" && ask.branches.length > 1 ? keepCounts(ask.repo.remote.filter((b) => !b.tidy)) : []);
  const merged = $derived(ask.kind === "local" ? ask.branches.filter((b) => b.merged) : []);
  const unmerged = $derived(ask.kind === "local" ? ask.branches.filter((b) => !b.merged) : []);
  const itemBytes = $derived(ask.kind === "artifacts" || ask.kind === "caches" ? ask.items.reduce((n, x) => n + x.size, 0) : 0);
  /** artifacts by name, the biggest first: „hollr-linux-x64 · 144 × · 14,4 GB“ */
  const groups = $derived.by(() => {
    if (ask.kind !== "artifacts" && ask.kind !== "caches") return [];
    const by = new Map<string, { n: number; size: number }>();
    for (const x of ask.items) {
      const k = ask.kind === "artifacts" ? (x as GhArtifact).name : t("Cache von {ref}", { ref: ((x as { ref: string }).ref).replace(/^refs\/(heads|pull)\//, "") });
      const g = by.get(k) ?? { n: 0, size: 0 };
      g.n++;
      g.size += x.size;
      by.set(k, g);
    }
    return [...by.entries()].sort((a, b) => b[1].size - a[1].size);
  });

  const title = $derived.by(() => {
    if (step === 2 && ask.kind === "remote") return t("{name} trotzdem löschen?", { name: ask.branches[0]?.name ?? "" });
    if (step === 2 && ask.kind === "local") return t("{n} nicht in main – mit „git branch -D“ löschen?", { n: unmerged.length });
    switch (ask.kind) {
      case "remote":
        return ask.branches.length === 1 ? t("{name} auf GitHub löschen?", { name: ask.branches[0]?.name ?? "" }) : t("{n} Remote-Branches auf GitHub löschen?", { n: ask.branches.length });
      case "local":
        return ask.branches.length === 1 ? t("Lokalen Branch {name} löschen?", { name: ask.branches[0]?.name ?? "" }) : t("{n} lokale Branches löschen?", { n: ask.branches.length });
      case "stash":
        return t("Stash verwerfen?");
      case "gc":
        return t(".git von {repo} komprimieren?", { repo: ask.repo.name });
      case "artifacts":
        return t("{n} Actions-Artifacts löschen?", { n: ask.items.length });
      case "caches":
        return t("{n} Actions-Caches löschen?", { n: ask.items.length });
    }
  });

  function yes(force = false, only?: string[]) {
    switch (ask.kind) {
      case "remote":
        return onDo({ kind: "remote", names: ask.branches.map((b) => b.name), force });
      case "local":
        return onDo({ kind: "local", names: only ?? ask.branches.map((b) => b.name), force });
      case "stash":
        return onDo({ kind: "stash", name: ask.stash.sha });
      case "gc":
        return onDo({ kind: "gc" });
      default:
        return onDo({ kind: ask.kind, ids: ask.items.map((x) => x.id) });
    }
  }
</script>

<Modal icon={ask.kind === "stash" ? "layers" : ask.kind === "gc" ? "drive" : "trash"} tone={ask.kind === "gc" ? "default" : "danger"} place="center"
  width={ask.kind === "remote" ? 620 : 580} {title} {onClose}>
  <div class="who">{repoLine}</div>

  {#if step === 2 && ask.kind === "remote"}
    {@const b = ask.branches[0]}
    <div class="loud">
      <div class="lhead"><Icon name="alert" size={14} />{b ? t(...whyOf(b)) : ""}</div>
      <div>{b && keepReason(b) === "open"
        ? t("GitHub schließt damit den offenen PR #{n}.", { n: whyOf(b)[1].n })
        : b?.pr
          ? t("Auf GitHub ist er danach weg; die PR-Seite #{n} kann ihn wiederherstellen.", { n: b.pr.n })
          : t("Diese Commits gibt es dann womöglich nirgends mehr: kein PR, über den sich der Branch wiederherstellen ließe.")}</div>
    </div>
    <p class="muted">{t("Letzter Commit {when} von {author}: {subject}", { when: relTime(b?.date ?? 0), author: b?.author ?? "", subject: b?.subject ?? "" })}</p>
    <div class="buttons">
      <span class="cmd mono">git push origin --delete {b?.name}</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      <button class="btn solid-danger" onclick={() => yes(true)}><Icon name="trash" size={14} />{t("Trotzdem löschen")}</button>
    </div>
  {:else if step === 2 && ask.kind === "local"}
    <div class="loud">
      <div class="lhead"><Icon name="alert" size={14} />{t("Ihre Commits sind nicht in main")}</div>
      <div>{t("Meist ein Squash-Merge: der PR ist gemergt, seine Commits aber unter anderem Namen. Ohne Upstream gibt es sie danach nur noch im PR auf GitHub.")}</div>
    </div>
    <div class="list">
      {#each unmerged.slice(0, LIMIT) as b (b.name)}
        <div class="li"><Icon name="alert" size={13} /><span class="mono nm">{b.name}</span><span class="why">{b.gone ? t("Upstream weg") : t("nicht gemergt")}</span></div>
      {/each}
      {#if unmerged.length > LIMIT}<div class="more">{t("+ {n} weitere", { n: unmerged.length - LIMIT })}</div>{/if}
    </div>
    <div class="buttons">
      <span class="cmd mono">git branch -D …</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      {#if merged.length}<button class="btn" onclick={() => yes(false, merged.map((b) => b.name))}>{t("Nur gemergte ({n})", { n: merged.length })}</button>{/if}
      <button class="btn solid-danger" onclick={() => yes(true)}><Icon name="trash" size={14} />{merged.length ? t("Alle mit -D") : t("Mit -D löschen")}</button>
    </div>
  {:else if ask.kind === "remote"}
    {#if remoteForce}
      <p class="muted">{t("Dieser Branch ist nicht aufräumbar: {why}. Auf GitHub löschen geht nur mit einer zweiten Bestätigung.", { why: ask.branches[0] ? t(...whyOf(ask.branches[0])) : "" })}</p>
    {:else}
      <p class="muted">{t("Ihre Arbeit ist in main: der PR ist gemergt oder geschlossen, oder main enthält sie schon. Keiner hat einen offenen PR, keiner ist hier ausgecheckt, alle sind älter als ein Tag. Hollr prüft vor jedem noch einmal, ob er auf GitHub noch so aussieht.")}</p>
    {/if}
    <div class="list">
      {#each ask.branches.slice(0, LIMIT) as b (b.name)}
        <div class="li"><Icon name={b.tidy ? "check" : "alert"} size={13} /><span class="mono nm">{b.name}</span>
          <span class="why">{b.tidy ? t(tidyWhy(b), { n: b.pr?.n ?? "" }) : t(...whyOf(b))}</span></div>
      {/each}
      {#if ask.branches.length > LIMIT}<div class="more">{t("+ {n} weitere", { n: ask.branches.length - LIMIT })}</div>{/if}
    </div>
    {#if keep.length}
      <div class="note"><Icon name="info" size={15} /><span>{t("Bleiben: {list}.", { list: keep.map(([k, n]) => t(KEEP[k], { n })).join(", ") })}
        {t("Ein gelöschter PR-Branch lässt sich auf der PR-Seite wiederherstellen.")}</span></div>
    {/if}
    <div class="buttons">
      <span class="cmd mono">git push origin --delete {ask.branches.length === 1 ? ask.branches[0]?.name : "…"}</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      {#if remoteForce}
        <button class="btn" onclick={() => (step = 2)}>{t("Weiter …")}</button>
      {:else}
        <button class="btn solid-danger" onclick={() => yes()}><Icon name="trash" size={14} />{ask.branches.length === 1 ? t("Auf GitHub löschen") : t("{n} löschen", { n: ask.branches.length })}</button>
      {/if}
    </div>
  {:else if ask.kind === "local"}
    <p class="muted">{t("Nur der Branch hier auf diesem Rechner geht; GitHub und die Worktrees bleiben unberührt.")}</p>
    <div class="list">
      {#each ask.branches.slice(0, LIMIT) as b (b.name)}
        <div class="li"><Icon name={b.merged ? "check" : "alert"} size={13} /><span class="mono nm">{b.name}</span>
          <span class="why">{b.merged ? t("in main enthalten") : b.gone ? t("Upstream weg, nicht in main") : t("nicht gemergt")}</span></div>
      {/each}
      {#if ask.branches.length > LIMIT}<div class="more">{t("+ {n} weitere", { n: ask.branches.length - LIMIT })}</div>{/if}
    </div>
    <div class="buttons">
      <span class="cmd mono">git branch -d …</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      {#if unmerged.length}
        <button class="btn" onclick={() => (step = 2)}>{t("Weiter …")}</button>
      {:else}
        <button class="btn solid-danger" onclick={() => yes()}><Icon name="trash" size={14} />{t("Löschen")}</button>
      {/if}
    </div>
  {:else if ask.kind === "stash"}
    <p class="muted"><span class="mono">{ask.stash.ref}</span> · „{ask.stash.message}“{#if ask.stash.branch} · {ask.stash.branch}{/if} · {relTime(ask.stash.date)}</p>
    <p class="muted">{t("Diese Änderungen liegen nur im Stash:")}</p>
    <pre class="stat mono">{#if stat !== null}{stat || t("(leer)")}{:else if statErr}{statErr}{:else}{t("lädt …")}{/if}</pre>
    <div class="buttons">
      <span class="cmd mono">git stash drop {ask.stash.ref}</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      <button class="btn solid-danger" onclick={() => yes()}><Icon name="trash" size={14} />{t("Verwerfen")}</button>
    </div>
  {:else if ask.kind === "gc"}
    <p class="muted">{t("git packt die losen Objekte und wirft weg, was kein Branch, kein Tag und kein Reflog mehr braucht und älter als zwei Wochen ist. Arbeit geht dabei nicht verloren.")}</p>
    {#if ask.repo.objects}
      <div class="free"><Icon name="drive" size={15} />{t("Jetzt")} <b class="mono">{bytes(ask.repo.objects.size)}</b>
        <span class="dim">· {t("{packs} Packs, {loose} lose Objekte", { packs: ask.repo.objects.packs, loose: ask.repo.objects.loose })}</span></div>
    {/if}
    <div class="buttons">
      <span class="cmd mono">git maintenance run --task=gc</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      <button class="btn primary" onclick={() => yes()}><Icon name="drive" size={14} />{t("Komprimieren")}</button>
    </div>
  {:else}
    <p class="muted">{ask.kind === "artifacts"
      ? t("Downloads aus CI-Läufen, älter als 7 Tage oder von Branches, deren Arbeit erledigt ist. Die Läufe selbst und ihre Logs bleiben.")
      : t("Caches von PRs, die nicht mehr offen sind, oder seit Tagen unbenutzt. Der nächste Lauf baut sie bei Bedarf neu.")}</p>
    <div class="list">
      {#each groups.slice(0, LIMIT) as [name, g] (name)}
        <div class="li"><Icon name="check" size={13} /><span class="mono nm">{name}</span><span class="why">{g.n} × · {bytes(g.size)}</span></div>
      {/each}
      {#if groups.length > LIMIT}<div class="more">{t("+ {n} weitere Arten", { n: groups.length - LIMIT })}</div>{/if}
    </div>
    <div class="free"><Icon name="play" size={15} />{t("Wird frei:")} <b class="mono">{bytes(itemBytes)}</b>
      <span class="dim">· {t("vom Speicherkontingent auf GitHub · läuft im Hintergrund")}</span></div>
    <div class="buttons">
      <span class="cmd mono">gh api -X DELETE …/actions/{ask.kind}/…</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      <button class="btn solid-danger" onclick={() => yes()}><Icon name="trash" size={14} />{t("{n} löschen", { n: ask.items.length })}</button>
    </div>
  {/if}
</Modal>

<style>
  .who { font-size: 12.5px; color: var(--muted); margin-top: -4px; user-select: text; }
  p { margin: 0; font-size: 13px; }
  .loud { display: grid; gap: 6px; padding: 12px 14px; border-radius: var(--r-row); font-size: 12.5px; color: var(--muted);
    background: color-mix(in srgb, var(--red) 10%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--red) 38%, transparent); }
  .lhead { display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 650; color: var(--red); }
  .list { padding: 6px 12px; border-radius: var(--r-row); background: var(--raised); }
  .li { display: flex; align-items: center; gap: 10px; height: 28px; color: var(--green); }
  .li + .li { box-shadow: inset 0 1px 0 var(--border); }
  .li :global(svg) { flex: none; }
  .nm { flex: 1; min-width: 0; font-size: 12px; color: var(--fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .why { font-size: 11.5px; color: var(--dim); white-space: nowrap; }
  .more { font-size: 12px; color: var(--muted); padding: 6px 2px 2px; }
  .note { display: flex; align-items: flex-start; gap: 8px; font-size: 12.5px; color: var(--muted); }
  .note :global(svg) { flex: none; margin-top: 1px; }
  .stat { margin: 0; padding: 10px 12px; border-radius: var(--r-row); background: var(--raised); font-size: 12px; line-height: 1.5; white-space: pre-wrap; max-height: 220px; overflow: auto; user-select: text; }
  .free { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); }
  .free b { color: var(--fg); font-size: 12.5px; }
  .dim { color: var(--dim); }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 6px; }
  .cmd { flex: 1 1 0; margin-right: auto; font-size: 11.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .solid-danger { background: var(--red); border-color: var(--red); color: #fff; }
</style>
