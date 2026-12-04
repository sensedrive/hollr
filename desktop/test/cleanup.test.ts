import { describe, expect, mock, test } from "bun:test";
import type { DockerContainer, DockerImage, DockerScan, DockerStack, DockerVolume } from "../src/lib/views/cleanup/cleanup";

// cleanup.ts's gate wrappers pull in the Tauri runtime – cut that off; the import below must come after the mock
mock.module("$lib/api", () => ({ gate: () => Promise.reject(new Error("no gate in tests")) }));
const { diskBar, dockerCounts, dockerSections, tidyItems } = await import("../src/lib/views/cleanup/cleanup");

const GB = 1e9;
const stack = (o: Partial<DockerStack>): DockerStack => ({
  key: "workr:tendr-pr-2624", kind: "workr", name: "tendr-pr-2624", containers: [], running: 24, total: 24, memory: 0, size: 4.8 * GB,
  volumeSize: 0, volumes: [], stoppedAt: null, pr: { n: 2624, state: "merged" }, teardown: { cmd: "yarn workr:destroy --pr 2624 --yes" }, refusal: null, blocked: null, tidy: true, ...o,
});
const image = (o: Partial<DockerImage>): DockerImage => ({
  id: "sha256:a", ref: "x:1", repo: "x", tag: "1", size: GB, unique: GB, created: 0, containers: [], used: 0, dangling: false, refusal: null, tidy: false, ...o,
});
const volume = (o: Partial<DockerVolume>): DockerVolume => ({ name: "v", size: 0, links: 0, containers: [], anonymous: false, refusal: null, tidy: false, ...o });
const container = (o: Partial<DockerContainer>): DockerContainer => ({
  id: "c", name: "c", image: "x:1", state: "exited", status: "", size: 1000, created: 0, stoppedAt: 0, volumes: [], refusal: null, tidy: false, ...o,
});

const scan: DockerScan = {
  host: "workr", at: 1, scanning: false, state: "ok",
  totals: { images: 28 * GB, containers: 0.7 * GB, volumes: 25 * GB, cache: 34 * GB },
  stacks: [
    stack({}),
    stack({ key: "workr:haccp-demo", name: "haccp-demo", tidy: false, blocked: "Kein Projekt mit dem lul-workr-Abbau", size: GB }),
  ],
  cache: { size: 34 * GB, reclaimable: 33 * GB, count: 283, tidy: true },
  images: [
    image({ id: "i1", ref: "sandcastle:tendr", used: 4, containers: ["sandcastle-1"], refusal: "Wird von 4 Containern benutzt.", unique: 5 * GB }),
    image({ id: "i2", ref: "lul-workr-sandbox:1.0.9-node24", outdated: "lul-workr ist auf 1.1.5", tidy: true, unique: 2 * GB }),
    image({ id: "i3", ref: "goacme/lego:v4", unique: 0.1 * GB, job: { phase: "failed", startedAt: 1, error: "conflict" } }),
  ],
  volumes: [
    volume({ name: "a".repeat(64), anonymous: true, tidy: true }),
    volume({ name: "b".repeat(64), anonymous: true, tidy: true }),
    volume({ name: "watchr-preview-pr-150-clickhouse-data", size: 24 * GB, orphanOf: "watchr-preview-pr-150-clickhouse", orphanKind: "dokku", tidy: true }),
    volume({ name: "bpg_mongo_data", size: 0.3 * GB, orphanOf: "bpg", orphanKind: "compose" }),
    volume({ name: "pg", size: GB, links: 1, containers: ["pg"], refusal: "Hängt an pg." }),
  ],
  containers: [
    container({ id: "s1", name: "sandcastle-1", tidy: true }),
    container({ id: "d1", name: "tendr-pr-2624-backoffice.web.1", state: "running", stack: "workr:tendr-pr-2624", dokku: "tendr-pr-2624-backoffice", refusal: "über den Stack abbauen" }),
  ],
};

describe("tidyItems („Aufräumbare entfernen“)", () => {
  const items = tidyItems(scan);

  test("every aufräumbar entry once, biggest first, with why", () => {
    expect(items.map((i) => i.key)).toEqual([
      "buildcache", "volume:watchr-preview-pr-150-clickhouse-data", "stack:workr:tendr-pr-2624", "image:i2", "container:s1",
      `volume:${"a".repeat(64)}`, `volume:${"b".repeat(64)}`,
    ]);
    expect(items.find((i) => i.kind === "stack")?.why).toBe("PR #2624 gemergt");
    expect(items[0]?.size).toBe(33 * GB);
  });

  test("never what is in use, blocked, not aufräumbar or already has a job", () => {
    const keys = items.map((i) => i.key);
    expect(keys.includes("image:i1")).toBe(false);
    expect(keys.includes("stack:workr:haccp-demo")).toBe(false);
    expect(keys.includes("volume:bpg_mongo_data")).toBe(false);
    expect(keys.includes("volume:pg")).toBe(false);
    expect(tidyItems({ ...scan, cache: { ...scan.cache!, job: { phase: "running", startedAt: 1 } } }).map((i) => i.key).includes("buildcache")).toBe(false);
  });
});

describe("dockerSections", () => {
  test("Alle: anonymous unused volumes as one row, stack containers only with their stack, failed jobs first", () => {
    const s = dockerSections(scan, "all");
    expect(s.anon.length).toBe(2);
    expect(s.volumes.map((v) => v.name)).toEqual(["watchr-preview-pr-150-clickhouse-data", "pg", "bpg_mongo_data"]);
    expect(s.containers.map((c) => c.id)).toEqual(["s1"]);
    expect(s.images[0]?.id).toBe("i3");
    expect(s.cache).toBe(true);
  });

  test("Aufräumbar keeps only aufräumbar entries – and those with a job", () => {
    const s = dockerSections(scan, "tidy");
    expect(s.stacks.map((x) => x.name)).toEqual(["tendr-pr-2624"]);
    expect(s.images.map((i) => i.id)).toEqual(["i3", "i2"]);
    expect(s.volumes.map((v) => v.name)).toEqual(["watchr-preview-pr-150-clickhouse-data"]);
  });

  test("one kind shows that kind only; on „Container“ also those of a stack", () => {
    const s = dockerSections(scan, "containers");
    expect(s.containers.map((c) => c.id).sort()).toEqual(["d1", "s1"]);
    expect(s.images).toEqual([]);
    expect(s.cache).toBe(false);
  });
});

test("dockerCounts: the chips", () => {
  expect(dockerCounts(scan)).toEqual({ all: 13, tidy: 7, stacks: 2, images: 3, containers: 2, volumes: 5, cache: 1 });
});

describe("diskBar", () => {
  test("parts as they are, the rest of the used space after them", () => {
    const r = diskBar({ mount: "/", total: 300 * GB, free: 74 * GB }, [
      { key: "worktrees", label: "Worktrees", size: 18 * GB, tidy: 6 * GB },
      { key: "docker", label: "Docker", size: 89 * GB, tidy: 60 * GB },
    ]);
    expect(r.rest).toBe(119 * GB);
    expect(r.parts[1]).toMatchObject({ size: 89 * GB, tidy: 60 * GB });
  });

  test("clamped to the used space (Docker Desktop's VM file can report more than the volume shows)", () => {
    const r = diskBar({ mount: "/", total: 100 * GB, free: 90 * GB }, [
      { key: "worktrees", label: "Worktrees", size: 4 * GB, tidy: 0 },
      { key: "docker", label: "Docker", size: 30 * GB, tidy: 20 * GB },
    ]);
    expect(r.parts.map((p) => p.size)).toEqual([4 * GB, 6 * GB]);
    expect(r.parts[1]?.tidy).toBe(6 * GB);
    expect(r.rest).toBe(0);
  });
});
