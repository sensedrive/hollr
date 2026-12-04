import { describe, expect, test } from "bun:test";
import {
  buildModel,
  containerRefusal,
  containerTidy,
  imageRefusal,
  imageTidy,
  label,
  type ModelInput,
  parseAgo,
  parseJsonLines,
  parseMem,
  parseSize,
  parseTime,
  type RawDf,
  sandboxOf,
  stackRefusal,
  stackTidy,
  volumeRefusal,
  volumeTidy,
  workrConfig,
  workrStackOf,
  workrTeardown,
} from "../src/docker";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const DAY = 86_400_000;

describe("parsing Docker's output", () => {
  test("sizes in decimal and binary units, with a percentage, or none", () => {
    expect(parseSize("1.921MB")).toBe(1_921_000);
    expect(parseSize("4.096kB (0%)")).toBe(4096);
    expect(parseSize("704.1MB (32%)")).toBe(704_100_000);
    expect(parseSize("34.44GB")).toBe(34_440_000_000);
    expect(parseSize("135.8MiB")).toBe(Math.round(135.8 * 1024 ** 2));
    expect(parseSize("0B")).toBe(0);
    expect(parseSize("N/A")).toBe(0);
    expect(parseSize(undefined)).toBe(0);
  });

  test("docker stats' memory: used and limit", () => {
    expect(parseMem("135.8MiB / 7.748GiB")).toEqual([
      Math.round(135.8 * 1024 ** 2),
      Math.round(7.748 * 1024 ** 3),
    ]);
    expect(parseMem("0B / 0B")).toEqual([0, 0]);
  });

  test("times with zone offset, also with nanoseconds", () => {
    expect(parseTime("2026-12-02 12:26:57 +0100 CET")).toBe(Date.parse("2026-12-02T11:26:57Z"));
    expect(parseTime("2026-12-02 09:21:06.927210553 +0000 UTC")).toBe(
      Date.parse("2026-12-02T09:21:06Z"),
    );
    expect(parseTime("gestern")).toBe(0);
  });

  test("how long ago a container stopped, from its status", () => {
    expect(parseAgo("Exited (0) 2 days ago")).toBe(2 * DAY);
    expect(parseAgo("Exited (137) 3 weeks ago")).toBe(21 * DAY);
    expect(parseAgo("Exited (1) About an hour ago")).toBe(3600_000);
    expect(parseAgo("Exited (0) Less than a second ago")).toBe(0);
    expect(parseAgo("Created")).toBeNull();
    expect(parseAgo("Up 2 days (healthy)")).toBeNull();
  });

  test("a label value, also when values hold commas", () => {
    const labels =
      "com.docker.compose.depends_on=postgres:service_healthy:false,redis:service_healthy:false,com.docker.compose.project=tendr,com.docker.compose.project.working_dir=/Users/m/.herdr/worktrees/tendr/3653";
    expect(label(labels, "com.docker.compose.project")).toBe("tendr");
    expect(label(labels, "com.docker.compose.project.working_dir")).toBe(
      "/Users/m/.herdr/worktrees/tendr/3653",
    );
    expect(label(labels, "com.docker.compose.depends_on")).toBe(
      "postgres:service_healthy:false,redis:service_healthy:false",
    );
    expect(label(labels, "com.dokku.app-name")).toBeUndefined();
    expect(label("", "x")).toBeUndefined();
  });

  test("JSON lines skip noise", () => {
    expect(parseJsonLines<{ a: number }>('{"a":1}\nWARNING: x\n{"a":2}\n{broken')).toEqual([
      { a: 1 },
      { a: 2 },
    ]);
  });

  test("lul-workr's sandbox images", () => {
    expect(sandboxOf("lul-workr-sandbox", "1.1.5-node24")).toEqual({
      kind: "base",
      version: "1.1.5",
      node: 24,
    });
    expect(sandboxOf("sandcastle", "tendr")).toEqual({ kind: "project", project: "tendr" });
    expect(sandboxOf("node", "26-alpine")).toBeUndefined();
  });
});

const TENDR_CFG = workrConfig(
  {
    project: "tendr",
    repo: { slug: "leicht-luftig/tendr" },
    workr: {
      prefix: "tendr",
      scriptsPath: ".",
      destroy: "yarn workr:destroy --pr {pr} --yes",
      destroyStack: "yarn workr:destroy --stack {stack} --yes",
      stack: {
        apps: [{ key: "backoffice" }, { key: "portal-api" }, { key: "api" }],
        services: { mailpit: {}, minio: {} },
      },
    },
  },
  "/home/ubuntu/projects/tendr",
);

describe("lul-workr stacks", () => {
  test("the config: prefix, teardown, suffixes longest first", () => {
    expect(TENDR_CFG).toMatchObject({
      prefix: "tendr",
      slug: "leicht-luftig/tendr",
      scriptsPath: ".",
    });
    expect(TENDR_CFG?.suffixes.at(-1)).toBe("api");
    expect(workrConfig({ project: "x" }, "/p")).toBeNull();
  });

  test("apps and services find their stack, PR stacks whatever app follows", () => {
    const cfgs = TENDR_CFG ? [TENDR_CFG] : [];
    expect(
      workrStackOf("tendr-pr-2624-backoffice", "tendr-pr-2624-backoffice.web.1", cfgs),
    ).toMatchObject({ prefix: "tendr", id: "pr-2624" });
    expect(workrStackOf("tendr-pr-2624-playr-anzeige", "x", cfgs)).toMatchObject({ id: "pr-2624" });
    expect(workrStackOf("tendr-demo-portal-api", "x", cfgs)).toMatchObject({ id: "demo" });
    expect(workrStackOf(undefined, "dokku.postgres.tendr-pr-2624-db", cfgs)).toMatchObject({
      id: "pr-2624",
    });
    // no config: a PR stack is still recognised, without its teardown
    expect(workrStackOf("watchr-pr-7-web", "x", [])).toEqual({ prefix: "watchr", id: "pr-7" });
    expect(workrStackOf("buzz", "buzz.web.1", cfgs)).toBeNull();
  });

  test("the teardown is lul-workr's own: destroy with the PR number, else destroyStack", () => {
    expect(workrTeardown(TENDR_CFG ?? undefined, "pr-2624")).toEqual({
      cwd: "/home/ubuntu/projects/tendr",
      cmd: "yarn workr:destroy --pr 2624 --yes",
    });
    expect(workrTeardown(TENDR_CFG ?? undefined, "demo")?.cmd).toBe(
      "yarn workr:destroy --stack demo --yes",
    );
    expect(workrTeardown(undefined, "pr-1")).toBeNull();
  });
});

function input(df: RawDf, extra: Partial<ModelInput> = {}): ModelInput {
  return {
    df,
    summary: [],
    stats: [],
    cfgs: TENDR_CFG ? [TENDR_CFG] : [],
    now: NOW,
    exists: () => true,
    ...extra,
  };
}

describe("buildModel", () => {
  const df: RawDf = {
    Images: [
      {
        ID: "sha256:aaa111111111111",
        Repository: "postgres",
        Tag: "17-alpine",
        Size: "416MB",
        UniqueSize: "402.4MB",
        Containers: "1",
        CreatedAt: "2026-11-01 10:00:00 +0100 CET",
      },
      {
        ID: "sha256:bbb222222222222",
        Repository: "amazon/aws-cli",
        Tag: "latest",
        Size: "704MB",
        UniqueSize: "704.1MB",
        Containers: "0",
      },
      {
        ID: "sha256:ccc333333333333",
        Repository: "<none>",
        Tag: "<none>",
        Size: "120MB",
        UniqueSize: "120MB",
        Containers: "0",
      },
      {
        ID: "sha256:ddd444444444444",
        Repository: "lul-workr-sandbox",
        Tag: "1.0.9-node24",
        Size: "2.1GB",
        UniqueSize: "2.1GB",
        Containers: "0",
      },
      {
        ID: "sha256:eee555555555555",
        Repository: "dokku/tendr-pr-2624-backoffice",
        Tag: "latest",
        Size: "4.3GB",
        UniqueSize: "15.67kB",
        Containers: "1",
      },
      {
        ID: "sha256:fff666666666666",
        Repository: "sandcastle",
        Tag: "gone",
        Size: "5GB",
        UniqueSize: "5GB",
        Containers: "0",
      },
    ],
    Containers: [
      {
        ID: "c1",
        Names: "tendr-local-postgres",
        Image: "postgres:17-alpine",
        State: "running",
        Status: "Up 2 days",
        Size: "20.5kB",
        Labels:
          "com.docker.compose.project=tendr,com.docker.compose.project.working_dir=/gone/3653",
        Mounts: "tendr-local-postgres-data",
      },
      {
        ID: "c2",
        Names: "tendr-local-init",
        Image: "node:26-alpine",
        State: "exited",
        Status: "Exited (0) 2 days ago",
        Size: "4.1kB",
        Labels:
          "com.docker.compose.project=tendr,com.docker.compose.project.working_dir=/gone/3653",
        Mounts: "/host_mnt/Users/m/x.sql",
      },
      {
        ID: "c3",
        Names: "tendr-pr-2624-backoffice.web.1",
        Image: "dokku/tendr-pr-2624-backoffice:latest",
        State: "running",
        Status: "Up 4 weeks",
        Size: "1MB",
        Labels: "com.dokku.app-name=tendr-pr-2624-backoffice,dokku=",
      },
      {
        ID: "c4",
        Names:
          "tendr-pr-2624-backoffice.web.1/dokku-postgres-tendr-pr-2624-db,dokku.postgres.tendr-pr-2624-db",
        Image: "postgres:18.4",
        State: "running",
        Status: "Up 4 weeks",
        Size: "0B",
        Labels: "dokku.service=postgres,dokku=service",
      },
      {
        ID: "c5",
        Names: "sandcastle-1a626e27",
        Image: "sandcastle:tendr",
        State: "exited",
        Status: "Exited (0) 3 weeks ago",
        Size: "154MB",
      },
    ],
    Volumes: [
      {
        Name: "tendr-local-postgres-data",
        Size: "496.1MB",
        Links: "1",
        Labels: "com.docker.compose.project=tendr",
      },
      {
        Name: "50af8f93e3f5c71067e27421f0c78fa95fc32181aaaabbbbccccdddd11112222",
        Size: "0B",
        Links: "0",
        Labels: "",
      },
      {
        Name: "watchr-preview-pr-150-clickhouse-data",
        Size: "24.09GB",
        Links: "0",
        Labels: "com.dokku.app-name=watchr-preview-pr-150-clickhouse",
      },
      { Name: "bpg_mongo_data", Size: "333.3MB", Links: "0", Labels: "" },
      {
        Name: "haccp-local_mysql",
        Size: "223MB",
        Links: "0",
        Labels: "com.docker.compose.project=haccp-local",
      },
    ],
    BuildCache: [
      { Size: "140MB", InUse: "false" },
      { Size: "12.4kB", InUse: "true" },
    ],
  };
  const m = buildModel(
    input(df, {
      stats: [
        { Name: "tendr-local-postgres", MemUsage: "200MiB / 31.3GiB" },
        { Name: "tendr-pr-2624-backoffice.web.1", MemUsage: "1GiB / 31.3GiB" },
      ],
      lulWorkr: "1.1.5",
      projects: ["tendr"],
      exists: (p) => p !== "/gone/3653",
    }),
  );

  test("containers: their stack, when they stopped, their memory, dokku's real name", () => {
    const by = new Map(m.containers.map((c) => [c.id, c]));
    expect(by.get("c1")).toMatchObject({
      stack: "compose:tendr",
      stoppedAt: null,
      memory: 200 * 1024 ** 2,
      volumes: ["tendr-local-postgres-data"],
    });
    expect(by.get("c2")?.stoppedAt).toBe(NOW - 2 * DAY);
    expect(by.get("c3")).toMatchObject({
      stack: "workr:tendr-pr-2624",
      dokku: "tendr-pr-2624-backoffice",
    });
    expect(by.get("c4")).toMatchObject({
      name: "dokku.postgres.tendr-pr-2624-db",
      stack: "workr:tendr-pr-2624",
    });
    expect(by.get("c5")?.stack).toBeUndefined();
  });

  test("stacks: compose with its gone folder and volumes, workr with its PR and lul-workr's teardown", () => {
    const compose = m.stacks.find((s) => s.key === "compose:tendr");
    expect(compose).toMatchObject({
      kind: "compose",
      running: 1,
      total: 2,
      dirMissing: true,
      volumes: ["tendr-local-postgres-data"],
      stoppedAt: null,
    });
    expect(compose?.teardown?.cmd).toBe("docker compose -p tendr down");
    const workr = m.stacks.find((s) => s.key === "workr:tendr-pr-2624");
    expect(workr).toMatchObject({
      kind: "workr",
      running: 2,
      total: 2,
      pr: { n: 2624 },
      memory: 1024 ** 3,
    });
    expect(workr?.teardown).toEqual({
      cwd: "/home/ubuntu/projects/tendr",
      cmd: "yarn workr:destroy --pr 2624 --yes",
    });
    // its images count towards it: what tearing it down frees
    expect(workr?.size).toBe(1_000_000 + 15_670);
  });

  test("images: who uses them, dangling, outdated sandbox versions and projects", () => {
    const by = new Map(m.images.map((i) => [i.ref, i]));
    expect(by.get("postgres:17-alpine")?.containers).toEqual(["tendr-local-postgres"]);
    expect(by.get("ccc333333333")?.dangling).toBe(true);
    expect(by.get("lul-workr-sandbox:1.0.9-node24")?.outdated).toBe("lul-workr ist auf 1.1.5");
    expect(by.get("sandcastle:gone")?.outdated).toContain("kein Projekt");
    expect(by.get("dokku/tendr-pr-2624-backoffice:latest")?.stack).toBe("workr:tendr-pr-2624");
  });

  test("volumes: attached ones, anonymous, and those of a project or app taken down", () => {
    const by = new Map(m.volumes.map((v) => [v.name, v]));
    expect(by.get("tendr-local-postgres-data")).toMatchObject({
      links: 1,
      containers: ["tendr-local-postgres"],
      stack: "compose:tendr",
    });
    expect(
      by.get("50af8f93e3f5c71067e27421f0c78fa95fc32181aaaabbbbccccdddd11112222")?.anonymous,
    ).toBe(true);
    expect(by.get("watchr-preview-pr-150-clickhouse-data")?.orphanOf).toBe(
      "watchr-preview-pr-150-clickhouse",
    );
    expect(by.get("haccp-local_mysql")?.orphanOf).toBe("haccp-local");
    expect(by.get("bpg_mongo_data")?.orphanOf).toBeUndefined();
  });

  test("the build cache: what is not in use is reclaimable", () => {
    expect(m.cache).toMatchObject({ size: 140_012_400, reclaimable: 140_000_000, count: 2 });
  });
});

describe("aufräumbar", () => {
  test("images: unused and dangling or outdated; an unused plain image stays", () => {
    expect(imageTidy({ used: 0, dangling: true })).toBe(true);
    expect(imageTidy({ used: 0, dangling: false, outdated: "lul-workr ist auf 1.1.5" })).toBe(true);
    expect(imageTidy({ used: 0, dangling: false })).toBe(false);
    expect(imageTidy({ used: 1, dangling: true })).toBe(false);
  });

  test("containers: stopped Sandcastle runs, or stopped for a week; never running or dokku's", () => {
    const c = { name: "x", image: "node:26", state: "exited", stoppedAt: NOW - 8 * DAY };
    expect(containerTidy(c, NOW)).toBe(true);
    expect(containerTidy({ ...c, stoppedAt: NOW - 2 * DAY }, NOW)).toBe(false);
    expect(containerTidy({ ...c, name: "sandcastle-1a62", stoppedAt: NOW - 3600_000 }, NOW)).toBe(
      true,
    );
    expect(containerTidy({ ...c, state: "running", stoppedAt: null }, NOW)).toBe(false);
    expect(containerTidy({ ...c, dokku: "buzz" }, NOW)).toBe(false);
  });

  test("volumes: unattached and anonymous or left by a destroyed dokku app; a compose project's and other named ones stay", () => {
    expect(volumeTidy({ links: 0, anonymous: true })).toBe(true);
    expect(volumeTidy({ links: 0, anonymous: false, orphanKind: "dokku" })).toBe(true);
    // compose down keeps volumes on purpose: the next up reuses them
    expect(volumeTidy({ links: 0, anonymous: false, orphanKind: "compose" })).toBe(false);
    expect(volumeTidy({ links: 0, anonymous: false })).toBe(false);
    expect(volumeTidy({ links: 1, anonymous: true })).toBe(false);
    expect(volumeTidy({ links: 1, anonymous: false, orphanKind: "dokku" })).toBe(false);
  });

  test("stacks: a PR stack once its PR is merged or closed; a stopped compose stack whose folder is gone or that sat a week", () => {
    const workr = {
      kind: "workr" as const,
      running: 18,
      stoppedAt: null,
      teardown: { cmd: "yarn workr:destroy --pr 1 --yes" },
    };
    expect(stackTidy({ ...workr, pr: { n: 1, state: "merged" } }, NOW)).toBe(true);
    expect(stackTidy({ ...workr, pr: { n: 1, state: "closed" } }, NOW)).toBe(true);
    expect(stackTidy({ ...workr, pr: { n: 1, state: "open" } }, NOW)).toBe(false);
    // the PR's state is unknown (no gh): never on a guess
    expect(stackTidy(workr, NOW)).toBe(false);
    expect(stackTidy({ ...workr, teardown: null, pr: { n: 1, state: "merged" } }, NOW)).toBe(false);
    const compose = {
      kind: "compose" as const,
      running: 0,
      stoppedAt: NOW - DAY,
      teardown: { cmd: "docker compose -p x down" },
    };
    expect(stackTidy({ ...compose, dirMissing: true }, NOW)).toBe(true);
    expect(stackTidy(compose, NOW)).toBe(false);
    expect(stackTidy({ ...compose, stoppedAt: NOW - 8 * DAY }, NOW)).toBe(true);
    expect(stackTidy({ ...compose, running: 1, dirMissing: true }, NOW)).toBe(false);
  });
});

describe("refusals", () => {
  test("an image a container uses, or a stack's image", () => {
    expect(imageRefusal({ used: 1, containers: ["tendr-local-postgres"] })).toBe(
      "Wird von Container tendr-local-postgres benutzt.",
    );
    expect(imageRefusal({ used: 2, containers: [] })).toBe("Wird von 2 Containern benutzt.");
    expect(imageRefusal({ used: 1, containers: ["x"], stack: "workr:tendr-pr-2624" })).toContain(
      "über den Stack abbauen",
    );
    expect(imageRefusal({ used: 0, containers: [] })).toBeNull();
  });

  test("a running container, or one dokku manages", () => {
    expect(containerRefusal({ state: "running" })).toContain("Läuft");
    expect(containerRefusal({ state: "paused" })).toContain("Läuft");
    expect(containerRefusal({ state: "exited", dokku: "buzz" })).toContain("dokku");
    expect(
      containerRefusal({ state: "exited", dokku: "tendr-pr-1-api", stack: "workr:tendr-pr-1" }),
    ).toContain("Stack tendr-pr-1");
    expect(containerRefusal({ state: "exited" })).toBeNull();
  });

  test("an attached volume", () => {
    expect(volumeRefusal({ links: 1, containers: ["tendr-local-postgres"] })).toBe(
      "Hängt an tendr-local-postgres.",
    );
    expect(volumeRefusal({ links: 0, containers: [] })).toBeNull();
  });

  test("a stack that runs or whose PR is open only with force; one without teardown never", () => {
    const s = {
      kind: "workr" as const,
      name: "tendr-pr-1",
      running: 3,
      pr: { n: 1, state: "open" as const },
      teardown: { cmd: "x" },
    };
    expect(stackRefusal(s, false)).toContain("PR #1 ist noch offen");
    expect(stackRefusal(s, true)).toBeNull();
    // a merged PR's test server runs until it is torn down: no extra confirmation
    expect(stackRefusal({ ...s, pr: { n: 1, state: "merged" } }, false)).toBeNull();
    // a compose stack, or a test server without a known PR, that runs: only with force
    expect(stackRefusal({ ...s, kind: "compose", pr: undefined }, false)).toContain(
      "3 Container laufen",
    );
    expect(stackRefusal({ ...s, pr: undefined }, false)).toContain("3 Container laufen");
    expect(stackRefusal({ ...s, running: 0, pr: undefined }, false)).toBeNull();
    expect(stackRefusal({ ...s, teardown: null }, true)).toContain("lul-workr-Abbau");
  });
});
