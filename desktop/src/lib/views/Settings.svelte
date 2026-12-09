<script lang="ts">
  import Icon from "$lib/components/git/Icon.svelte";
  // Settings (iOS SettingsView) with a sub-navigation: general, design, dictation, read aloud, Live, servers, release notes, about.
  import { t } from "$lib/i18n";
  import { hasUnseen } from "$lib/releaseNotes";
  import { go, type Route } from "$lib/store.svelte";
  import About from "./settings/About.svelte";
  import Design from "./settings/Design.svelte";
  import Dictation from "./settings/Dictation.svelte";
  import General from "./settings/General.svelte";
  import Integrations from "./settings/Integrations.svelte";
  import Live from "./settings/Live.svelte";
  import Models from "./settings/Models.svelte";
  import Notes from "./settings/Notes.svelte";
  import Servers from "./settings/Servers.svelte";
  import Speech from "./settings/Speech.svelte";

  type Page = Extract<Route, { view: "settings" }>["page"];
  let { page }: { page?: Page } = $props();

  const PAGES: { page: Page; label: string; icon: string }[] = [
    { page: undefined, label: "Allgemein", icon: "sliders" },
    { page: "design", label: "Design", icon: "sun" },
    { page: "models", label: "Modelle", icon: "cpu" },
    { page: "dictation", label: "Diktat", icon: "mic" },
    { page: "speech", label: "Vorlesen", icon: "volume" },
    { page: "live", label: "Live", icon: "mic" },
    { page: "servers", label: "Server & Geräte", icon: "server" },
    { page: "integrations", label: "Zugänge", icon: "key" },
    { page: "notes", label: "Neuigkeiten", icon: "sparkle" },
    { page: "about", label: "Über", icon: "info" },
  ];
</script>

<div class="wrap">
  <nav>
    <h1>{t("Einstellungen")}</h1>
    {#each PAGES as p (p.label)}
      <button class="item" class:active={page === p.page} onclick={() => go(p.page ? { view: "settings", page: p.page } : { view: "settings" })}>
        <span class="ico"><Icon name={p.icon} size={15} /></span>
        <span class="grow">{t(p.label)}</span>
        {#if p.page === "notes" && hasUnseen()}<span class="badge">{t("Neu")}</span>{/if}
      </button>
    {/each}
  </nav>
  <div class="content">
    {#if page === "design"}
      <Design />
    {:else if page === "servers"}
      <Servers />
    {:else if page === "integrations"}
      <Integrations />
    {:else if page === "models"}
      <Models />
    {:else if page === "dictation"}
      <Dictation />
    {:else if page === "speech"}
      <Speech />
    {:else if page === "live"}
      <Live />
    {:else if page === "notes"}
      <Notes />
    {:else if page === "about"}
      <About />
    {:else}
      <General />
    {/if}
  </div>
</div>

<style>
  .wrap { display: grid; grid-template-columns: 210px 1fr; height: 100%; min-height: 0; }
  nav { border-right: 1px solid var(--border); padding: 22px 10px; display: flex; flex-direction: column; gap: 2px; overflow-y: auto; }
  h1 { font-size: 22px; font-weight: 650; margin: 0 8px 14px; }
  .item { all: unset; cursor: pointer; display: flex; align-items: center; gap: 9px; padding: 6px 10px; border-radius: 8px; color: var(--muted); }
  .item:hover { background: var(--card); color: var(--fg); }
  .item.active { background: color-mix(in srgb, var(--accent) 20%, transparent); color: var(--fg); }
  .ico { width: 16px; text-align: center; font-size: 13px; }
  .badge { font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 99px; background: var(--accent); color: #fff; }
  .content { min-width: 0; min-height: 0; overflow: hidden; }
  .content :global(.page > *) { max-width: 820px; }
</style>
