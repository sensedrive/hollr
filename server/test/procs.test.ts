import { describe, expect, test } from "bun:test";
import {
  attribute,
  type Context,
  endRefusal,
  joinPs,
  linuxMemory,
  macMemory,
  type ProcEntry,
  type ProcJob,
  parseDockerMem,
  parseDockerPorts,
  parseEtime,
  parseLsofCwd,
  parseLsofListen,
  parsePidText,
  parsePs,
  parseSsListen,
  place,
  procName,
  projectOf,
  protection,
  type PsProc,
  stacks,
  visible,
} from "../src/procs";

const MB = 1048576;
const ctx: Context = { me: "martin", self: new Set([600, 601]), platform: "darwin" };

/** a process with sensible defaults */
function p(
  pid: number,
  ppid: number,
  comm: string,
  args = comm,
  extra: Partial<PsProc> = {},
): PsProc {
  return {
    pid,
    ppid,
    rss: 10 * MB,
    cpu: 0,
    elapsed: 3600,
    user: "martin",
    stat: "S",
    comm,
    args,
    ...extra,
  };
}

describe("parsers", () => {
  test("ps elapsed times", () => {
    expect(parseEtime("07:55")).toBe(475);
    expect(parseEtime("2-05:19:25")).toBe(2 * 86400 + 5 * 3600 + 19 * 60 + 25);
    expect(parseEtime("01:02:03")).toBe(3723);
    expect(parseEtime("garbage")).toBe(0);
  });

  test("ps table, names and arguments with spaces are joined by pid", () => {
    const table = parsePs(
      [
        "99524 99266 1432304  3.8 1-22:09:05 martin   S+",
        "  703     1  623664 19,6 3-01:37:21 martin   Ss",
        "short line",
      ].join("\n"),
    );
    expect(table).toEqual([
      {
        pid: 99524,
        ppid: 99266,
        rss: 1432304 * 1024,
        cpu: 3.8,
        elapsed: 86400 + 22 * 3600 + 9 * 60 + 5,
        user: "martin",
        stat: "S+",
      },
      {
        pid: 703,
        ppid: 1,
        rss: 623664 * 1024,
        cpu: 19.6,
        elapsed: 3 * 86400 + 3600 + 37 * 60 + 21,
        user: "martin",
        stat: "Ss",
      },
    ]);
    const comms = parsePidText(
      "99524 omp\n  703 /System/Library/Frameworks/Media Analysis.framework/mediaanalysisd\n",
    );
    const args = parsePidText("99524 omp --resume=/x.jsonl\n");
    const joined = joinPs(table, comms, args);
    expect(joined[0]?.args).toBe("omp --resume=/x.jsonl");
    expect(joined[1]?.comm).toBe(
      "/System/Library/Frameworks/Media Analysis.framework/mediaanalysisd",
    );
    // no arguments readable: the name stands in
    expect(joined[1]?.args).toBe(joined[1]?.comm);
  });

  test("vm_stat as Activity Monitor counts it", () => {
    const vm = [
      "Mach Virtual Memory Statistics: (page size of 16384 bytes)",
      "Pages free:                                     5518.",
      "Pages wired down:                             262362.",
      "Pages purgeable:                                6232.",
      '"Translation faults":                     1690828777.',
      "File-backed pages:                            263994.",
      "Anonymous pages:                              435936.",
      "Pages occupied by compressor:                 563861.",
    ].join("\n");
    const total = 25769803776;
    const m = macMemory(
      vm,
      total,
      "total = 8192.00M  used = 6580.25M  free = 1611.75M  (encrypted)",
      2,
    );
    const page = 16384;
    expect(m.app).toBe((435936 - 6232) * page);
    expect(m.wired).toBe(262362 * page);
    expect(m.compressed).toBe(563861 * page);
    expect(m.used).toBe((435936 - 6232 + 262362 + 563861) * page);
    expect(m.available).toBe(total - m.used);
    expect(m.cached).toBe((263994 + 6232) * page);
    expect(m.swapTotal).toBe(8192 * MB);
    expect(m.swapUsed).toBe(Math.round(6580.25 * MB));
    expect(m.pressure).toBe("warn");
    expect(macMemory(vm, total, "", 4).pressure).toBe("critical");
    expect(macMemory(vm, total, "", 1).pressure).toBe("normal");
  });

  test("/proc/meminfo and memory pressure stalls", () => {
    const info = [
      "MemTotal:       65748296 kB",
      "MemFree:         1234567 kB",
      "MemAvailable:   12000000 kB",
      "Buffers:          100000 kB",
      "Cached:          9000000 kB",
      "SwapTotal:       2097148 kB",
      "SwapFree:        1048574 kB",
    ].join("\n");
    const m = linuxMemory(
      info,
      "some avg10=0.00 avg60=0.10 avg300=0.05 total=123\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=1",
    );
    expect(m.total).toBe(65748296 * 1024);
    expect(m.available).toBe(12000000 * 1024);
    expect(m.used).toBe((65748296 - 12000000) * 1024);
    expect(m.cached).toBe(9100000 * 1024);
    expect(m.swapUsed).toBe(1048574 * 1024);
    expect(m.pressure).toBe("normal");
    expect(linuxMemory(info, "some avg10=7.50 avg60=1 avg300=1 total=1").pressure).toBe("warn");
    expect(linuxMemory(info, "some avg10=31.20 avg60=1 avg300=1 total=1").pressure).toBe(
      "critical",
    );
    // little left available is pressure even without stalls (no PSI on older kernels)
    expect(linuxMemory(info.replace("12000000", "3000000")).pressure).toBe("critical");
  });

  test("lsof -F: working folders and listening ports", () => {
    expect(
      parseLsofCwd(
        "p93302\nfcwd\nn/Users/m/.herdr/worktrees/tendr/3653/packages/design-v3\np87234\nfcwd\nn/Users/m/.omp/run/daemon\n",
      ),
    ).toEqual(
      new Map([
        [93302, "/Users/m/.herdr/worktrees/tendr/3653/packages/design-v3"],
        [87234, "/Users/m/.omp/run/daemon"],
      ]),
    );
    const listen = parseLsofListen(
      "p97285\nf14\nn*:9001\nf94\nn*:3041\nf126\nn*:5432\np93418\nf18\nn127.0.0.1:4022\nf19\nn[::1]:4022\n",
    );
    expect(listen.get(97285)).toEqual([3041, 5432, 9001]);
    expect(listen.get(93418)).toEqual([4022]);
  });

  test("ss -Hltnp: every process sharing a socket", () => {
    const out = [
      'LISTEN 0 511 0.0.0.0:38090 0.0.0.0:* users:(("docker-proxy",pid=4121,fd=4))',
      'LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("node",pid=880,fd=20),("node",pid=881,fd=20))',
      "LISTEN 0 128 [::]:22 [::]:*",
    ].join("\n");
    const m = parseSsListen(out);
    expect(m.get(4121)).toEqual([38090]);
    expect(m.get(880)).toEqual([5173]);
    expect(m.get(881)).toEqual([5173]);
    expect(m.size).toBe(3);
  });

  test("docker ports and memory", () => {
    expect(
      parseDockerPorts("0.0.0.0:38090->80/tcp, :::38090->80/tcp, 0.0.0.0:5432->5432/tcp"),
    ).toEqual([5432, 38090]);
    expect(parseDockerPorts("")).toEqual([]);
    expect(parseDockerMem("136MiB / 7.748GiB")).toBe(136 * MB);
    expect(parseDockerMem("1.5GiB / 62GiB")).toBe(Math.round(1.5 * 1024 * MB));
    expect(parseDockerMem("--")).toBe(0);
  });
});

describe("procName", () => {
  const node = "/Users/m/.local/share/fnm/node-versions/v26.13.0/installation/bin/node";
  test.each([
    [`${node} /w/tendr/3653/node_modules/vite/bin/vite.js --port 4022 --strictPort`, "vite"],
    [`node /Users/m/.local/state/fnm_multishells/90161/bin/yarn dev`, "yarn dev"],
    [`${node} /w/tendr/.yarn/releases/yarn-4.18.1.cjs run dev:app --port 4555`, "yarn run dev:app"],
    [`${node} /w/node_modules/storybook/dist/bin/dispatcher.js dev -p 6012`, "storybook dev"],
    [`${node} /w/node_modules/turbo/bin/turbo run dev storybook --concurrency=20`, "turbo run dev"],
    [`${node} --enable-source-maps /w/apps/backoffice/dist/main`, "backoffice/main"],
    [
      `${node} -r ./tsconfig-paths-bootstrap.js --enable-source-maps /w/apps/public-api/dist/main.js`,
      "public-api/main",
    ],
    [`node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js --resume`, "claude"],
    ["python3 -m uvicorn app:app --reload", "uvicorn"],
    ['bun -e Bun.serve({port:47123,fetch(){return new Response("x")}})', "bun"],
    ["node /w/node_modules/.bin/vite dev --config x.ts", "vite dev"],
  ])("%s → %s", (args, name) => {
    expect(procName({ comm: (args.split(" ")[0] ?? "").split("/").pop() ?? "", args })).toBe(name);
  });

  test("plain executables and app bundles by their binary", () => {
    expect(
      procName({
        comm: "/Applications/Slack.app/Contents/Frameworks/Slack Helper (Renderer).app/Contents/MacOS/Slack Helper (Renderer)",
        args: "x",
      }),
    ).toBe("Slack Helper (Renderer)");
    expect(procName({ comm: "omp", args: "omp --resume=/x" })).toBe("omp");
  });
});

describe("protection", () => {
  test("never offered: system, hollr and its parents, herdr, sshd, docker, other users, zombies", () => {
    expect(protection(p(1, 0, "/sbin/launchd"), ctx)).toBe("system");
    expect(protection(p(600, 1, "node"), ctx)).toBe("self");
    expect(
      protection(p(10, 1, "/Users/m/.local/bin/hollr", "/Users/m/.local/bin/hollr gate"), ctx),
    ).toBe("hollr");
    expect(protection(p(11, 1, "/Users/m/.local/bin/herdr", "herdr server"), ctx)).toBe("herdr");
    expect(protection(p(12, 1, "/usr/sbin/sshd", "sshd: martin@pts/0"), ctx)).toBe("sshd");
    expect(
      protection(p(13, 1, "/Applications/Docker.app/Contents/MacOS/com.docker.backend"), ctx),
    ).toBe("docker");
    expect(protection(p(14, 1, "com.apple.Virtualization.VirtualMachine"), ctx)).toBe("docker");
    expect(
      protection(p(15, 1, "/System/Library/PrivateFrameworks/X.framework/mediaanalysisd"), ctx),
    ).toBe("system");
    expect(protection(p(16, 1, "/usr/bin/vim", "vim", { user: "root" }), ctx)).toBe("user");
    expect(protection(p(17, 1, "node", "node", { stat: "Z" }), ctx)).toBe("zombie");
    expect(protection(p(18, 2, "kworker/0:1"), { ...ctx, platform: "linux" })).toBe("system");
  });

  test("apps the user opened are not system processes, even under /System", () => {
    expect(
      protection(
        p(
          20,
          1,
          "/System/Volumes/Preboot/Cryptexes/App/System/Applications/Safari.app/Contents/MacOS/Safari",
        ),
        ctx,
      ),
    ).toBeUndefined();
    expect(
      protection(p(21, 1, "/Applications/Slack.app/Contents/MacOS/Slack"), ctx),
    ).toBeUndefined();
  });
});

// a Mac like Martin's: herdr with a pane running omp, omp's service runner with a dev stack, an orphaned test browser,
// Slack with a helper, the docker VM, and the hollr gate answering
function machine(): PsProc[] {
  return [
    p(1, 0, "/sbin/launchd"),
    p(100, 1, "/Users/m/.local/bin/herdr", "herdr server"),
    p(101, 100, "/bin/zsh", "-zsh"),
    p(102, 101, "omp", "omp", { rss: 400 * MB }),
    p(103, 102, "/bin/bash", "bash -c rg foo"),
    p(104, 103, "rg", "rg foo"),
    // omp's own server for its tools: a listener, but not a dev server
    p(200, 1, "/Users/m/.local/bin/omp", "/Users/m/.local/bin/omp __omp_worker_daemon", {
      rss: 50 * MB,
    }),
    p(
      201,
      200,
      "/Users/m/.local/bin/omp",
      "/Users/m/.local/bin/omp __omp_worker_shell_process --source /Users/m/.omp/run/daemon/services/949d/dev-3653/shell.sh -- yarn dev",
    ),
    p(202, 201, "node", "node /Users/m/.local/state/fnm_multishells/1/bin/yarn dev", {
      rss: 40 * MB,
    }),
    p(203, 202, "/bin/bash", "bash -c turbo run dev"),
    p(204, 203, "node", "node /w/tendr/3653/node_modules/turbo/bin/turbo run dev", {
      rss: 60 * MB,
    }),
    p(205, 204, "node", "node /w/tendr/3653/node_modules/vite/bin/vite.js --port 4022", {
      rss: 300 * MB,
    }),
    p(206, 204, "node", "node /w/tendr/3653/apps/backoffice/dist/worker", { rss: 220 * MB }),
    p(
      300,
      1,
      "/Users/m/Library/Caches/ms-playwright/chromium-1140/chrome-mac/Chromium.app/Contents/MacOS/Chromium",
      "Chromium --headless --remote-debugging-pipe",
      { rss: 500 * MB },
    ),
    p(
      301,
      300,
      "/Users/m/Library/Caches/ms-playwright/chromium-1140/chrome-mac/Chromium.app/Contents/Frameworks/Chromium Helper (Renderer)",
      "Chromium Helper --type=renderer --headless",
      { rss: 300 * MB },
    ),
    p(400, 1, "/Applications/Slack.app/Contents/MacOS/Slack", "Slack", { rss: 200 * MB }),
    p(
      401,
      400,
      "/Applications/Slack.app/Contents/Frameworks/Slack Helper.app/Contents/MacOS/Slack Helper",
      "Slack Helper",
      { rss: 100 * MB },
    ),
    p(
      500,
      1,
      "com.apple.Virtualization.VirtualMachine",
      "com.apple.Virtualization.VirtualMachine",
      { rss: 1300 * MB },
    ),
    p(600, 1, "/Users/m/.local/bin/hollr", "hollr gate"),
    p(601, 600, "/Users/m/.local/bin/hollr", "hollr gate"),
    p(700, 1, "/opt/homebrew/bin/postgres", "postgres -D /opt/homebrew/var/postgres", {
      user: "_postgres",
    }),
    p(800, 400, "Slack Helper", "Slack Helper", { stat: "Z", elapsed: 7200 }),
  ];
}
const LISTEN = new Map<number, number[]>([
  [200, [60227]],
  [205, [4022]],
  [206, [4855]],
  [500, [5432]],
]);

describe("attribute", () => {
  const procs = machine();
  const a = attribute(procs, LISTEN, ctx);
  const entry = (pid: number) => a.entries.find((e) => e.pid === pid);

  test("a dev stack: from the listener up to the service that started it, with all its ports", () => {
    const dev = entry(202);
    expect(dev?.group).toBe("dev");
    expect(dev?.name).toBe("yarn dev");
    expect(dev?.service).toBe("dev-3653");
    expect(dev?.ports).toEqual([4022, 4855]);
    expect(dev?.count).toBe(5);
    expect(dev?.rss).toBe((40 + 10 + 60 + 300 + 220) * MB);
    expect(dev?.members[0]).toEqual({ pid: 205, rss: 300 * MB, name: "vite" });
  });

  test("agents own their tools, not the dev stack their service runner started", () => {
    expect(entry(102)).toMatchObject({
      group: "agents",
      name: "omp",
      count: 3,
      rss: (400 + 20) * MB,
    });
    // the worker daemon with its shell runner; its port is omp's own
    expect(entry(200)).toMatchObject({ group: "agents", daemon: true, count: 2, ports: [60227] });
    expect(entry(201)).toBeUndefined();
  });

  test("a test browser with its helpers; Slack with its helper; docker's VM in the Container group", () => {
    expect(entry(300)).toMatchObject({
      group: "browser",
      name: "Chromium (headless)",
      count: 2,
      detached: true,
    });
    expect(entry(400)).toMatchObject({ group: "other", name: "Slack", count: 2, rss: 300 * MB });
    expect(entry(500)).toMatchObject({ group: "containers", protected: "docker" });
  });

  test("protected entries: herdr with the pane's shell, hollr, init, other users", () => {
    expect(entry(100)?.protected).toBe("herdr");
    expect(entry(101)?.group).toBe("other");
    expect(entry(600)?.protected).toBe("self");
    expect(entry(700)?.protected).toBe("user");
  });

  test("every process counts once in its group", () => {
    const live = procs.filter((q) => q.stat !== "Z");
    expect(PROC_SUM(a.groups)).toBe(live.length);
    expect(a.groups.dev.rss).toBe(630 * MB);
    expect(a.groups.browser.rss).toBe(800 * MB);
    expect(a.groups.containers.rss).toBe(1300 * MB);
  });

  test("a zombie that lives on is a leftover nobody can end", () => {
    expect(entry(800)).toMatchObject({
      leftover: "zombie",
      protected: "zombie",
      ppid: 400,
      rss: 0,
    });
  });
});

const PROC_SUM = (groups: Record<string, { count: number }>) =>
  Object.values(groups).reduce((n, g) => n + g.count, 0);

describe("place", () => {
  const panes = [
    { pane: "w3:p7", workspace: "w3", shellPid: 101, title: "CI-Fehler analysieren", agent: "omp" },
  ];
  const spaces = [
    { id: "w3", label: "tendr", root: "/w/tendr" },
    { id: "w6", label: "3653", root: "/w/tendr/3653" },
  ];

  test("an agent in a pane is its open session; a dev stack belongs to the space holding its folder", () => {
    const procs = machine();
    const a = attribute(procs, LISTEN, ctx);
    const cwds = new Map([
      [102, "/w/tendr"],
      [202, "/w/tendr/3653"],
      [300, "/tmp/pw"],
    ]);
    const entries = place(a, procs, cwds, panes, spaces, () => true);
    const agent = entries.find((e) => e.pid === 102);
    expect(agent).toMatchObject({
      session: true,
      pane: "w3:p7",
      title: "CI-Fehler analysieren",
      space: { id: "w3", label: "tendr" },
    });
    expect(entries.find((e) => e.pid === 202)).toMatchObject({
      space: { id: "w6", label: "3653" },
    });
    expect(entries.find((e) => e.pid === 202)?.leftover).toBeUndefined();
    // the parent of the test browser died
    expect(entries.find((e) => e.pid === 300)?.leftover).toBe("orphan");
  });

  test("leftovers: a deleted folder, a dev server no space has open", () => {
    const procs = machine();
    const a = attribute(procs, LISTEN, ctx);
    const gone = place(
      a,
      procs,
      new Map([[202, "/w/tendr/3601 (deleted)"]]),
      panes,
      spaces,
      () => true,
    );
    expect(gone.find((e) => e.pid === 202)).toMatchObject({
      leftover: "cwd-gone",
      cwd: "/w/tendr/3601",
    });

    const b = attribute(procs, LISTEN, ctx);
    const elsewhere = place(
      b,
      procs,
      new Map([[202, "/w/magicfink"]]),
      panes,
      spaces,
      (path) => path !== "/w/magicfink/.git",
    );
    expect(elsewhere.find((e) => e.pid === 202)?.leftover).toBe("no-space");

    // herdr did not answer: no space is judged
    const c = attribute(procs, LISTEN, ctx);
    expect(
      place(c, procs, new Map([[202, "/w/magicfink"]]), [], [], () => true).find(
        (e) => e.pid === 202,
      )?.leftover,
    ).toBeUndefined();
  });

  test("an agent without its pane whose parent died", () => {
    const procs = [p(1, 0, "/sbin/launchd"), p(50, 1, "claude", "claude --resume")];
    const a = attribute(procs, new Map(), ctx);
    expect(
      place(a, procs, new Map(), panes, spaces, () => true).find((e) => e.pid === 50)?.leftover,
    ).toBe("no-pane");
  });

  test("project of a folder: tool worktrees, a linked worktree, a plain repo", () => {
    expect(projectOf("/Users/m/.herdr/worktrees/tendr/3653/apps/web")).toBe("tendr · 3653");
    expect(projectOf("/Users/m/projects/tendr/.sandcastle/worktrees/tendr-1128/x")).toBe(
      "tendr · tendr-1128",
    );
    const files: Record<string, string> = {
      "/w/wt/feature/.git": "gitdir: /w/tendr/.git/worktrees/feature\n",
    };
    const has = (path: string) => path in files || path === "/w/hollr/.git";
    const read = (path: string) => files[path] ?? "";
    expect(projectOf("/w/wt/feature/src", has, read)).toBe("tendr · feature");
    expect(projectOf("/w/hollr/desktop", has, read)).toBe("hollr");
    expect(projectOf("/tmp/x", has, read)).toBeUndefined();
  });

  test("other entries: the big ones get a row, leftovers always", () => {
    const e = (pid: number, rss: number, extra: Partial<ProcEntry> = {}): ProcEntry => ({
      pid,
      started: 0,
      group: "other",
      name: String(pid),
      command: "",
      rss: rss * MB,
      cpu: 0,
      uptime: 0,
      count: 1,
      members: [],
      ports: [],
      ...extra,
    });
    const shown = visible([
      e(1, 500),
      e(2, 50),
      e(3, 0, { leftover: "zombie" }),
      e(4, 20, { group: "dev" }),
    ]);
    expect(shown.map((x) => x.pid)).toEqual([1, 4, 3]);
  });
});

describe("endRefusal", () => {
  const e: ProcEntry = {
    pid: 202,
    started: 1_000_000,
    group: "dev",
    name: "yarn dev",
    command: "",
    rss: 0,
    cpu: 0,
    uptime: 0,
    count: 1,
    members: [],
    ports: [],
  };
  const job = (phase: ProcJob["phase"]): ProcJob => ({
    pid: 202,
    started: 1_000_000,
    name: "yarn dev",
    signal: "TERM",
    phase,
    startedAt: 0,
    at: 0,
    rss: 0,
    targets: [],
  });

  test("goes ahead with SIGTERM for an unprotected process", () => {
    expect(endRefusal(e, { started: 1_000_500, signal: "TERM" }, [])).toBeUndefined();
  });

  test("refuses gone, reused, protected processes and containers", () => {
    expect(endRefusal(undefined, {}, [])).toContain("läuft nicht mehr");
    expect(endRefusal(e, { started: 1_009_000 }, [])).toContain("anderer Prozess");
    expect(endRefusal({ ...e, protected: "herdr" }, {}, [])).toContain("herdr");
    expect(endRefusal({ ...e, protected: "self" }, {}, [])).toContain("Hollr");
    expect(endRefusal({ ...e, protected: "sshd" }, {}, [])).toContain("SSH");
    expect(endRefusal({ ...e, protected: "user" }, {}, [])).toContain("anderen Benutzer");
    expect(endRefusal({ ...e, group: "containers" }, {}, [])).toContain("Docker-Tab");
  });

  test("an agent of an open session only when the app said so", () => {
    const agent = { ...e, group: "agents" as const, session: true };
    expect(endRefusal(agent, {}, [])).toContain("offenen Sitzung");
    expect(endRefusal(agent, { agent: true }, [])).toBeUndefined();
  });

  test("SIGKILL only after SIGTERM failed; never twice at once", () => {
    expect(endRefusal(e, { signal: "KILL" }, [])).toContain("SIGTERM");
    expect(endRefusal(e, { signal: "KILL" }, [job("done")])).toContain("SIGTERM");
    expect(endRefusal(e, { signal: "KILL" }, [job("failed")])).toBeUndefined();
    expect(endRefusal(e, { signal: "TERM" }, [job("ending")])).toContain("schon beendet");
  });
});

describe("stacks", () => {
  test("containers by compose project, a lone one on its own", () => {
    const s = stacks([
      {
        id: "a",
        name: "tendr-pr-3809-db-1",
        compose: "tendr-pr-3809",
        ports: [],
        rss: 900 * MB,
        cpu: 1.5,
        uptime: 100,
      },
      {
        id: "b",
        name: "tendr-pr-3809-web-1",
        compose: "tendr-pr-3809",
        ports: [38090],
        rss: 300 * MB,
        cpu: 0.5,
        uptime: 200,
      },
      { id: "c", name: "minio", compose: "", ports: [9000], rss: 100 * MB, cpu: 0 },
    ]);
    expect(s).toEqual([
      {
        name: "tendr-pr-3809",
        compose: "tendr-pr-3809",
        containers: 2,
        rss: 1200 * MB,
        cpu: 2,
        ports: [38090],
        uptime: 200,
      },
      { name: "minio", containers: 1, rss: 100 * MB, cpu: 0, ports: [9000] },
    ]);
  });
});
