// The `procs` gate (server/src/procs.ts) for „Aufräumen · Prozesse“.
import { gate } from "$lib/api";
import type { ProcEntry, ProcJob, ProcsScan } from "./procs";

export const scanProcs = (server: string) => gate<ProcsScan>(server, "procs", { op: "scan" });
/** checks at once (a refusal throws), then the server signals it in the background; `agent` only after the app said
 *  that this is the agent of an open session, `KILL` only after a failed TERM and a second confirmation */
export const endProc = (server: string, e: Pick<ProcEntry, "pid" | "started">, opts: { signal: "TERM" | "KILL"; agent?: boolean }) =>
  gate<{ ok: boolean; job: ProcJob }>(server, "procs", { op: "end", pid: e.pid, started: e.started, ...opts });
export const dismissProc = (server: string, pid: number) => gate<{ ok: boolean }>(server, "procs", { op: "dismiss", pid });
