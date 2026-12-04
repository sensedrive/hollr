import { describe, expect, test } from "bun:test";
import type { HeadPull, Server } from "./types";
import {
  buildPlan,
  type CellStep,
  cellStep,
  type CheckReport,
  jobOutcome,
  migratorOf,
  type PlanStep,
  planParts,
  progress,
  type RunStep,
  startable,
  type UpkeepJob,
  type UpkeepMachine,
  type UpkeepProject,
} from "./upkeep";

const server = (id: string, self = false, online = true): Server => ({
  id,
  label: id,
  self,
  online,
});
const check = (mode: CheckReport["mode"], c: Partial<CheckReport> = {}): CheckReport => ({
  mode,
  ok: true,
  required: mode === "bundle" ? "^1.1" : null,
  installed: "1.1.6",
  satisfied: mode === "bundle" ? true : null,
  problems: [],
  warnings: [],
  ...c,
});
const proj = (slug: string, p: Partial<UpkeepProject> = {}): UpkeepProject => ({
  slug,
  path: `/Users/m/projects/${slug.split("/")[1]}`,
  cloned: true,
  check: check("forked"),
  git: { branch: "main", clean: true, defaultBranch: "main" },
  jobs: {},
  pr: null,
  ...p,
});
const absent = (slug: string, dir = "/Users/m/projects") =>
  proj(slug, { cloned: false, check: null, git: null, path: `${dir}/${slug.split("/")[1]}` });
const machine = (
  id: string,
  projects: UpkeepProject[],
  m: Partial<UpkeepMachine> = {},
): UpkeepMachine => ({
  server: server(id, id === "MacBook-Pro14"),
  installed: "1.1.6",
  behind: false,
  projects: new Map(projects.map((p) => [p.slug.toLowerCase(), p])),
  ...m,
});
const job = (kind: UpkeepJob["kind"], j: Partial<UpkeepJob> = {}): UpkeepJob => ({
  kind,
  running: false,
  exit: 0,
  log: "fertig",
  startedAt: "2026-12-04T13:00:00Z",
  ...j,
});
const pr = (state: HeadPull["state"], number = 57): HeadPull => ({
  number,
  url: `https://github.com/ll/x/pull/${number}`,
  state,
});

describe("a cell's next step", () => {
  const forked = "ll/tendr";

  test("forked, no PR: Umstellen once on the migrator, the other machines point to it", () => {
    const m16 = machine("MacBook-Pro16", [proj(forked)]);
    const m14 = machine("MacBook-Pro14", [proj(forked)], { installed: "1.1.5" });
    const ms = [m16, m14];
    const migrator = migratorOf(forked, ms);
    // the newest lul-workr migrates, even though MacBook-Pro14 is this machine
    expect(migrator).toBe(m16);
    expect(cellStep(forked, m16, migrator, null, false)).toEqual({ kind: "migrate" });
    expect(cellStep(forked, m14, migrator, null, false)).toEqual({
      kind: "migrate-elsewhere",
      on: "MacBook-Pro16",
    });
    // the same version: this machine first
    expect(migratorOf(forked, [m16, machine("MacBook-Pro14", [proj(forked)])])?.server.id).toBe(
      "MacBook-Pro14",
    );
    // … unless the other one already migrates: an update of this machine meanwhile changes nothing
    const busy16 = machine("MacBook-Pro16", [
      proj(forked, { jobs: { migrate: job("migrate", { running: true, exit: null }) } }),
    ]);
    expect(migratorOf(forked, [busy16, machine("MacBook-Pro14", [proj(forked)])])?.server.id).toBe(
      "MacBook-Pro16",
    );
  });

  test("PR open: every machine waits on it; merged: Pull only on a clean checkout of the default branch", () => {
    const m = machine("w", [proj(forked)]);
    expect(cellStep(forked, m, m, pr("open"), false)).toEqual({ kind: "wait-pr", pr: pr("open") });
    expect(cellStep(forked, m, m, pr("merged"), false)).toEqual({ kind: "pull", pr: pr("merged") });
    const dirty = machine("w", [
      proj(forked, { git: { branch: "main", clean: false, defaultBranch: "main" } }),
    ]);
    expect(cellStep(forked, dirty, dirty, pr("merged"), false)).toMatchObject({
      kind: "pull-blocked",
      reason: "lokale Änderungen",
    });
    const feature = machine("w", [
      proj(forked, { git: { branch: "feature/x", clean: true, defaultBranch: "main" } }),
    ]);
    expect(cellStep(forked, feature, feature, pr("merged"), false)).toMatchObject({
      kind: "pull-blocked",
      reason: "steht auf feature/x, nicht main",
    });
    // a closed (not merged) PR is as good as none: migrate again
    expect(cellStep(forked, m, m, pr("closed"), false)).toEqual({ kind: "migrate" });
  });

  test("not checked out: Einrichten with the path it goes to", () => {
    const m = machine("MacBook-Pro14", [absent("ll/bpg")]);
    expect(cellStep("ll/bpg", m, null, undefined, false)).toEqual({
      kind: "clone",
      path: "/Users/m/projects/bpg",
    });
  });

  test("bundle: range not met → the machine's update; image stale → Image bauen; problems → findings; else ok", () => {
    const step = (p: Partial<UpkeepProject>, m: Partial<UpkeepMachine> = {}) => {
      const mm = machine("m", [proj("ll/ilims", { check: check("bundle"), ...p })], m);
      return cellStep("ll/ilims", mm, null, null, false);
    };
    expect(
      step({
        check: check("bundle", {
          satisfied: false,
          problems: ["lul-workr 1.1.5 erfüllt den Bereich „^1.2“ nicht."],
        }),
      }),
    ).toEqual({ kind: "update", reason: "unmet" });
    expect(step({ image: "Basis-Image lul-workr-sandbox:1.1.6-node24 fehlt" })).toEqual({
      kind: "image",
      reason: "Basis-Image lul-workr-sandbox:1.1.6-node24 fehlt",
    });
    expect(
      step({
        check: check("bundle", {
          problems: ["Dockerfile: FROM node:24 – erwartet lul-workr-sandbox:1.1.6-node24"],
        }),
      }),
    ).toMatchObject({ kind: "fix" });
    expect(step({}, { behind: true })).toEqual({ kind: "update", reason: "newer" });
    expect(step({})).toEqual({ kind: "ok" });
    expect(step({}, { installed: null })).toEqual({ kind: "update", reason: "missing" });
  });

  test("a running job shows; a failed one only while its step is still the next", () => {
    const running = machine("m", [
      {
        ...absent("ll/bpg"),
        jobs: {
          clone: job("clone", { running: true, exit: null, log: "Receiving objects:  64%" }),
        },
      },
    ]);
    expect(cellStep("ll/bpg", running, null, undefined, false)).toEqual({
      kind: "running",
      job: "clone",
      line: "Receiving objects:  64%",
    });
    const failed = machine("m", [
      {
        ...absent("ll/bpg"),
        jobs: { clone: job("clone", { exit: 128, log: "fatal: destination path exists" }) },
      },
    ]);
    expect(cellStep("ll/bpg", failed, null, undefined, false)).toMatchObject({
      kind: "failed",
      job: "clone",
      exit: 128,
      retry: { kind: "clone" },
    });
    // cloned by hand meanwhile: the old failure is gone
    const fixed = machine("m", [
      proj("ll/bpg", { check: check("bundle"), jobs: { clone: job("clone", { exit: 128 }) } }),
    ]);
    expect(cellStep("ll/bpg", fixed, null, null, false)).toEqual({ kind: "ok" });
  });

  test("the migration running on its migrator shows on the other machines", () => {
    const m16 = machine("MacBook-Pro16", [
      proj(forked, {
        jobs: {
          migrate: job("migrate", {
            running: true,
            exit: null,
            log: "$ git push -u origin lul-workr/migrate-bundle",
          }),
        },
      }),
    ]);
    const wk = machine("workr", [proj(forked)], { installed: "1.1.5" });
    expect(cellStep(forked, wk, m16, null, false)).toEqual({
      kind: "running",
      job: "migrate",
      line: "$ git push -u origin lul-workr/migrate-bundle",
      on: "MacBook-Pro16",
    });
  });

  test("offline, an older hollr without the ops", () => {
    const off = machine("pi", [], { server: server("pi", false, false) });
    expect(cellStep(forked, off, null, null, false)).toEqual({ kind: "offline" });
    const old = machine("old", [], {
      projects: null,
      error: "Hollr auf old zu alt für die Schritte",
    });
    expect(cellStep(forked, old, null, null, false)).toEqual({
      kind: "unknown",
      reason: "Hollr auf old zu alt für die Schritte",
    });
  });
});

describe("the plan (Martin's 10 projects × 3 machines)", () => {
  const names = [
    "bpg",
    "gourmetta-bestellsystem",
    "haccp",
    "ilims",
    "lndwhalle",
    "lul-workr-init",
    "newenerday-admin",
    "oneassist",
    "sportpark",
    "tendr",
  ];
  const rows = names.map((n) => ({ slug: `ll/${n}`, name: n }));
  const onWorkr = names.filter((n) => n !== "lul-workr-init" && n !== "newenerday-admin");
  const of = (n: string) =>
    n === "ilims" ? proj(`ll/${n}`, { check: check("bundle") }) : proj(`ll/${n}`);
  const m16 = machine(
    "MacBook-Pro16",
    names.map((n) =>
      n === "ilims"
        ? proj("ll/ilims", {
            check: check("bundle"),
            image: "Basis-Image lul-workr-sandbox:1.1.6-node24 fehlt",
          })
        : of(n),
    ),
  );
  const m14 = machine(
    "MacBook-Pro14",
    names.map((n) => (n === "tendr" ? of(n) : absent(`ll/${n}`))),
    { installed: "1.1.5", behind: true },
  );
  const wk = machine(
    "workr",
    names.map((n) =>
      onWorkr.includes(n) ? of(n) : absent(`ll/${n}`, "/Users/w/PhpstormProjects"),
    ),
    { installed: "1.1.5", behind: true },
  );
  const ms = [m16, m14, wk];
  const steps = new Map<string, Map<string, CellStep>>();
  for (const m of ms)
    steps.set(
      m.server.id,
      new Map(rows.map((r) => [r.slug, cellStep(r.slug, m, migratorOf(r.slug, ms), null, false)])),
    );
  const plan = buildPlan({
    machines: ms,
    rows,
    steps,
    needsUpdate: new Set(["MacBook-Pro14", "workr"]),
    latest: "1.1.6",
  });
  const kinds = (k: PlanStep["kind"]) => plan.filter((s) => s.kind === k);

  test("2 updates, 9 migrations on MacBook-Pro16 (one per project), 11 clones, 1 image – grouped in that order", () => {
    expect(kinds("update").map((s) => s.title)).toEqual([
      "MacBook-Pro14 · 1.1.5 → 1.1.6",
      "workr · 1.1.5 → 1.1.6",
    ]);
    expect(kinds("migrate")).toHaveLength(9);
    expect(new Set(kinds("migrate").map((s) => s.server))).toEqual(new Set(["MacBook-Pro16"]));
    expect(kinds("clone")).toHaveLength(11);
    expect(kinds("clone").find((s) => s.id === "clone:workr:ll/newenerday-admin")?.detail).toBe(
      "git clone → ~/PhpstormProjects/newenerday-admin · dann project check",
    );
    expect(kinds("image").map((s) => s.title)).toEqual(["ilims auf MacBook-Pro16"]);
    expect([...new Set(plan.map((s) => s.kind))]).toEqual(["update", "migrate", "clone", "image"]);
    expect(planParts(plan, 0)).toEqual([
      "2 Rechner aktualisieren",
      "9 umstellen (9 PRs)",
      "11 einrichten",
      "1 Image bauen",
    ]);
  });

  test("a step waits for its machine's update; MacBook-Pro16 is current, so its steps wait for nothing", () => {
    expect(kinds("migrate").every((s) => s.after.length === 0)).toBe(true);
    const img = buildPlan({
      machines: ms,
      rows,
      steps,
      needsUpdate: new Set(["MacBook-Pro16"]),
      latest: "1.1.6",
    }).find((s) => s.kind === "image");
    expect(img?.after).toEqual(["update:MacBook-Pro16"]);
  });

  test("a failed cell plans its step again; waiting PRs only count in the strip", () => {
    const failed = new Map(steps);
    failed.set(
      "MacBook-Pro14",
      new Map([
        [
          "ll/bpg",
          {
            kind: "failed",
            job: "clone",
            exit: 1,
            log: "",
            retry: { kind: "clone", path: "/p/bpg" },
          } as CellStep,
        ],
      ]),
    );
    const p = buildPlan({
      machines: ms,
      rows,
      steps: failed,
      needsUpdate: new Set(),
      latest: "1.1.6",
    });
    expect(p.filter((s) => s.server === "MacBook-Pro14").map((s) => s.id)).toEqual([
      "clone:MacBook-Pro14:ll/bpg",
    ]);
    expect(planParts([], 7)).toEqual(["7 PRs warten auf Merge"]);
  });
});

describe("running the plan", () => {
  const step = (
    id: string,
    server: string,
    kind: PlanStep["kind"] = "clone",
    after: string[] = [],
  ): PlanStep => ({ id, kind, server, title: id, detail: "", after });
  const run = (...s: [PlanStep, RunStep["state"]][]): RunStep[] =>
    s.map(([st, state]) => ({ step: st, state }));

  test("at most 2 per machine, machines in parallel, unchosen steps never", () => {
    const r = run(
      [step("a", "m1"), "todo"],
      [step("b", "m1"), "todo"],
      [step("c", "m1"), "todo"],
      [step("d", "m2"), "todo"],
      [step("e", "m2"), "off"],
    );
    expect(startable(r).start.map((x) => x.step.id)).toEqual(["a", "b", "d"]);
  });

  test("a step waits for its update, which runs alone on its machine; a failed update blocks its steps only", () => {
    const upd = step("update:m1", "m1", "update");
    const mig = step("migrate:x", "m1", "migrate", ["update:m1"]);
    expect(
      startable(run([upd, "todo"], [mig, "todo"], [step("c", "m1"), "todo"])).start.map(
        (x) => x.step.id,
      ),
    ).toEqual(["update:m1"]);
    expect(
      startable(run([upd, "running"], [mig, "todo"], [step("c", "m1"), "todo"])).start,
    ).toEqual([]);
    expect(startable(run([upd, "done"], [mig, "todo"])).start.map((x) => x.step.id)).toEqual([
      "migrate:x",
    ]);
    const failed = startable(run([upd, "failed"], [mig, "todo"], [step("c", "m1"), "todo"]));
    expect(failed.blocked.map((x) => x.step.id)).toEqual(["migrate:x"]);
    expect(failed.start.map((x) => x.step.id)).toEqual(["c"]);
    // an unchosen update is no prerequisite
    expect(startable(run([upd, "off"], [mig, "todo"])).start.map((x) => x.step.id)).toEqual([
      "migrate:x",
    ]);
  });

  test("progress counts the chosen steps; finished once none is left running or waiting", () => {
    const r = run(
      [step("a", "m"), "done"],
      [step("b", "m"), "failed"],
      [step("c", "m"), "running"],
      [step("d", "m"), "off"],
    );
    expect(progress(r)).toEqual({ done: 1, failed: 1, running: 1, total: 3, finished: false });
    expect(progress(run([step("a", "m"), "done"], [step("b", "m"), "blocked"])).finished).toBe(
      true,
    );
  });

  test("a step's outcome comes from its own job, not an older one of the same kind", () => {
    const since = Date.parse("2026-12-04T13:00:00Z");
    expect(
      jobOutcome(job("clone", { startedAt: "2026-12-04T12:00:00Z", exit: 1 }), since),
    ).toBeUndefined();
    expect(
      jobOutcome(job("clone", { running: true, exit: null, log: "Receiving objects" }), since),
    ).toEqual({ state: "running", note: "Receiving objects" });
    expect(
      jobOutcome(job("clone", { exit: 128, log: "remote: Permission denied\nfatal: 403" }), since),
    ).toEqual({
      state: "failed",
      note: "Exit 128 · fatal: 403",
      log: "remote: Permission denied\nfatal: 403",
    });
    expect(jobOutcome(job("pull", { log: "Fast-forward" }), since)).toEqual({
      state: "done",
      note: "Fast-forward",
    });
  });
});
