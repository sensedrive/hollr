// What the Übersicht's machine cards show: CPU, memory and disk, uptime and Hollr version per server (`sysinfo`,
// at most once a minute each, only while the Übersicht shows). A failure keeps the last numbers.
import { sysinfo, type ServerInfo } from "$lib/serverapi";

export const machines = $state({ info: {} as Record<string, ServerInfo | undefined> });

const fetchedAt: Record<string, number | undefined> = {};

export async function refreshMachines(servers: string[], now = Date.now()) {
  await Promise.all(
    servers
      .filter((s) => now - (fetchedAt[s] ?? 0) >= 60_000)
      .map(async (s) => {
        fetchedAt[s] = now;
        try {
          machines.info[s] = await sysinfo(s);
        } catch {}
      }),
  );
}

/** the disk with the user's data: macOS keeps it apart from the sealed system volume */
export const dataDisk = (info: ServerInfo) =>
  info.disks.find((d) => d.mount === "/System/Volumes/Data") ?? info.disks.find((d) => d.mount === "/") ?? info.disks[0];
