<script lang="ts">
  // The confirmation before Docker removes anything: exactly what goes (each entry, why it can go, its size), what
  // gets free and the command that does it. A stack shows its containers, its PR and its teardown – lul-workr's own for
  // a test server; a compose stack's volumes go only when ticked. A stack that still runs or whose PR is open says so
  // in orange and needs „Trotzdem abbauen“ (`force`). Confirming closes the dialog at once (AGENTS.md); the server
  // checks each entry again and the rows show „wird entfernt …“.
  import Icon from "$lib/components/git/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { t } from "$lib/i18n";
  import { bytes } from "$lib/serverapi";
  import type { DockerItem, DockerStack } from "./cleanup";

  let { items, stack, machine, onClose, onConfirm }: {
    items: DockerItem[];
    /** one stack: its own dialog */
    stack?: DockerStack;
    /** under „Alle“: whose */
    machine?: string;
    onClose: () => void;
    onConfirm: (opts: { force?: boolean; volumes?: boolean }) => void;
  } = $props();

  let volumes = $state(false);

  const total = $derived(stack ? stack.size + (volumes ? stack.volumeSize : 0) : items.reduce((n, i) => n + i.size, 0));
  const anon = (i: DockerItem) => i.kind === "volume" && /^[0-9a-f]{48,64}$/.test(i.name);
  const named = $derived(items.filter((i) => i.kind === "volume" && !anon(i)));
  /** the list as shown: anonymous volumes (often hundreds, 0 B each) as one line */
  const rows = $derived.by(() => {
    const a = items.filter(anon);
    const rest = items.filter((i) => !anon(i));
    if (a.length < 2) return items;
    const line: DockerItem = { key: "anon", kind: "volume", name: t("{n} anonyme Volumes", { n: a.length }), size: a.reduce((n, i) => n + i.size, 0), why: "anonym, an keinem Container" };
    return [...rest, line].sort((x, y) => y.size - x.size);
  });
  const COMMAND: Record<DockerItem["kind"], string> = { stack: "lul-workr / compose down", image: "docker image rm", container: "docker container rm", volume: "docker volume rm", cache: "docker builder prune" };
  const commands = $derived([...new Set(items.map((i) => (i.key === "dangling" ? "docker image prune" : COMMAND[i.kind])))]);
  const title = $derived(
    stack ? t("Stack {name} abbauen?", { name: stack.name })
    : items.length === 1 ? (items[0]?.kind === "cache" ? t("Build-Cache leeren?") : t("{name} entfernen?", { name: items[0]?.name ?? "" }))
    : t("{n} Einträge entfernen?", { n: items.length }));
  const prText = (s: DockerStack) => !s.pr ? "" : s.pr.state === "merged" ? t("PR #{n} gemergt", { n: s.pr.n }) : s.pr.state === "closed" ? t("PR #{n} geschlossen", { n: s.pr.n }) : t("PR #{n} offen", { n: s.pr.n });
</script>

<Modal icon="trash" tone="danger" place="center" width={stack ? 580 : 600} {title} {onClose}>
  {#if stack}
    <div class="sub">
      {stack.kind === "workr" ? t("Testserver von lul-workr") : t("compose-Projekt")}{#if machine}{" · "}{machine}{/if}
      {#if stack.pr}{" · "}<span class:green={stack.pr.state !== "open"} class:orange={stack.pr.state === "open"}>{prText(stack)}</span>{/if}
    </div>
    <p class="muted">
      {#if stack.kind === "workr"}
        {t("lul-workr räumt den ganzen Stack mit seinem eigenen Abbau ab: alle Apps, die Datenbank, Redis, Postfach und Dateispeicher. Die Testdaten sind danach weg; ein neuer Deploy baut alles frisch.")}
      {:else}
        {t("docker compose down stoppt und entfernt die Container des Projekts und sein Netz. Die Volumes bleiben, außer du hakst sie unten an.")}
      {/if}
    </p>
    {#if stack.refusal}
      <div class="warn"><Icon name="alert" size={14} /><span>{stack.refusal}</span></div>
    {/if}
    <div class="chips">
      <!-- the apps by their own name: tendr-pr-2624-backoffice.web.1 → backoffice -->
      {#each stack.containers.slice(0, 14) as c (c)}<span class="mono">{c.replace(`${stack.name}-`, "").replace(/\.web\.\d+$/, "")}</span>{/each}
      {#if stack.containers.length > 14}<span class="mono">{t("… {n} weitere", { n: stack.containers.length - 14 })}</span>{/if}
    </div>
    {#if stack.kind === "compose" && stack.volumes.length}
      <label class="check">
        <input type="checkbox" bind:checked={volumes} />
        <span><span>{t("Volumes auch löschen ({n}, {size})", { n: stack.volumes.length, size: bytes(stack.volumeSize) })}</span>
          <span class="small dim">{t("Die Daten darin sind danach weg: {names}", { names: stack.volumes.join(", ") })}</span></span>
      </label>
    {/if}
    <div class="free"><Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(total)}</b>
      {#if stack.memory}<span class="dim">· {t("{size} RAM", { size: bytes(stack.memory) })}</span>{/if}</div>
    <div class="buttons">
      <span class="cmd mono" title={stack.teardown?.cwd}>{stack.kind === "compose" ? `docker compose -p ${stack.name} down${volumes ? " --volumes" : ""}` : stack.teardown?.cmd}</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      <button class="btn primary danger-fill" onclick={() => onConfirm({ force: !!stack?.refusal, volumes })}><Icon name="trash" size={14} />
        {stack.refusal ? t("Trotzdem abbauen") : t("Stack abbauen")}</button>
    </div>
  {:else}
    <p class="muted">
      {#if machine}{machine}: {/if}{t("Nur mit Dockers eigenen Befehlen, nichts mit Gewalt: was ein Container inzwischen braucht, lehnt Hollr ab. Läuft im Hintergrund, die Zeilen zeigen den Stand.")}
    </p>
    <div class="list">
      {#each rows as i (i.key)}
        <div class="item">
          <span class="mark"><Icon name="check" size={13} /></span>
          <span class="nm" class:mono={i.key !== "anon"}>{i.name}</span>
          <span class="why">{t(i.why)}</span>
          <span class="size mono">{bytes(i.size)}</span>
        </div>
      {/each}
    </div>
    {#if named.length}
      <div class="warn"><Icon name="alert" size={14} /><span>{t("Benannte Volumes ({names}): die Daten darin sind danach weg.", { names: named.map((v) => v.name).join(", ") })}</span></div>
    {/if}
    <div class="free"><Icon name="drive" size={15} />{t("Wird frei:")} <b class="mono">{bytes(total)}</b></div>
    <div class="buttons">
      <span class="cmd mono">{commands.join(" · ")}</span>
      <button class="btn" onclick={onClose}>{t("Abbrechen")}</button>
      <button class="btn primary" onclick={() => onConfirm({})}><Icon name="trash" size={14} />
        {items.length === 1 ? (items[0]?.kind === "cache" ? t("Leeren") : t("Entfernen")) : t("{n} entfernen", { n: items.length })}</button>
    </div>
  {/if}
</Modal>

<style>
  .sub { margin: -6px 0 10px; font-size: 12.5px; color: var(--muted); }
  p { margin: 0 0 12px; font-size: 13px; }
  .green { color: var(--green); }
  .orange { color: var(--orange); }
  .dim { color: var(--dim); }
  .warn { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 12px; padding: 10px 12px; border-radius: var(--r-row); font-size: 13px; font-weight: 550; color: var(--orange);
    background: color-mix(in srgb, var(--orange) 9%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--orange) 30%, transparent); }
  .warn :global(svg) { margin-top: 2px; flex: none; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; padding: 10px 12px; border-radius: var(--r-row); background: var(--raised); max-height: 120px; overflow-y: auto; }
  .chips span { font-size: 11.5px; padding: 2px 7px; border-radius: 6px; background: var(--wash); }
  .list { display: grid; padding: 6px 12px; border-radius: var(--r-row); background: var(--raised); max-height: 300px; overflow-y: auto; margin-bottom: 12px; }
  .item { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto 72px; align-items: center; column-gap: 10px; min-height: 30px; }
  .item + .item { box-shadow: inset 0 1px 0 var(--border); }
  .mark { color: var(--green); display: inline-flex; }
  .nm { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .why { font-size: 11.5px; color: var(--dim); white-space: nowrap; }
  .size { text-align: right; font-size: 12px; font-weight: 600; }
  .check { display: flex; align-items: flex-start; gap: 9px; margin-top: 12px; font-size: 13px; cursor: pointer; }
  .check input { margin-top: 3px; accent-color: var(--accent); }
  .check > span { display: grid; gap: 1px; }
  .free { display: flex; align-items: center; gap: 8px; margin: 14px 0 0; font-size: 13px; color: var(--muted); }
  .free b { color: var(--fg); font-size: 12.5px; }
  .buttons { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .cmd { flex: 1 1 auto; margin-right: auto; font-size: 11.5px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .buttons > button { flex: none; }
  .danger-fill { background: var(--red); border-color: var(--red); color: white; }
</style>
