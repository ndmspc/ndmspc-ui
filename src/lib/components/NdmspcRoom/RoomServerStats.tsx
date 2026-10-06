/**
 * NDMSPC UI — room server stats.
 *
 * The "System Stats" block of the single-room info panel: CPU, memory, file and
 * network usage from the room's `heartbeat` payload. Ported from the legacy
 * app's `SystemStatsCompact`; the CPU percentages come precomputed from the
 * session (they need two samples), the rest is read from the payload here.
 */
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle,
  Copy,
  Info,
  X,
  XCircle,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import type { NdmspcServerStats } from "../../room";
import { memoryReading, memoryThresholdPercents } from "../../room/memory";
import { formatBytes, formatKb, formatSpeed, shortenPath } from "./format";

export interface RoomServerStatsProps {
  /** Last heartbeat payload (carries `system`, `file`, `net`). */
  heartbeat: Record<string, unknown> | null;
  /** CPU usage derived from successive heartbeats (null until known). */
  stats: NdmspcServerStats | null;
}

export default function RoomServerStats({ heartbeat, stats }: RoomServerStatsProps) {
  const [showFiles, setShowFiles] = useState(false);
  const [showNet, setShowNet] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  if (heartbeat === null) return null;

  const sys = objectOf(heartbeat["system"]);
  const file = objectOf(heartbeat["file"]);
  const net = objectOf(heartbeat["net"]);

  const reported = numberOr(sys["cpu_count"], 0);
  const browser = globalThis.navigator?.hardwareConcurrency;
  const numCpus = reported > 0 ? reported : (browser ?? 1);

  // What the room is using of what it was given: warning and critical at the deployment's thresholds
  // (`VITE_NDMSPC_MEMORY_WARNING` / `_CRITICAL`, else 75% and 90%); nothing to compare against — a
  // server outside a container — stays `ok`. The same reading the room's warning chip shows.
  const { level: memLevel, percent: memPct, rssKb, maxKb } = memoryReading(heartbeat);
  const memCuts = memoryThresholdPercents();

  const fileCounters = objectOf(file["counters"]);
  const fileSpeed = objectOf(file["speed"]);
  const netCounters = objectOf(net["counters"]);
  const netSpeed = objectOf(net["speed"]);

  const copyPath = (name: string, index: number) => {
    void navigator.clipboard
      .writeText(name)
      .then(() => setCopied(index))
      .catch(() => {})
      .finally(() => {
        window.setTimeout(() => setCopied(null), 2000);
      });
  };

  const files = arrayOf(fileCounters["files"]);
  const fileSpeeds = arrayOf(fileSpeed["files"]);
  const interfaces = arrayOf(netCounters["interfaces"]);
  const interfaceSpeeds = arrayOf(netSpeed["interfaces"]);

  return (
    <div className="relative rounded border border-border/30 bg-muted/20 p-3 text-[12px]">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="mb-1 flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase text-muted-foreground">CPU</p>
            {stats !== null ? (
              <span className="text-[10px] text-muted-foreground/80">
                Δt {(stats.dtMs / 1000).toFixed(3)}s
              </span>
            ) : null}
          </div>
          <div className="text-[11px] leading-tight text-muted-foreground">
            <Stat label="Cores">
              {numCpus}
              <span className="ml-2 text-[10px] text-muted-foreground/80">
                ({stats !== null ? `${stats.coresUsed} used` : "-- used"})
              </span>
            </Stat>
            <Stat label="Total">{stats?.cpuTotal ?? "--"}</Stat>
            <Stat label="User">{stats?.cpuUser ?? "--"}</Stat>
            <Stat label="Sys">{stats?.cpuSys ?? "--"}</Stat>
          </div>
        </div>
        <div>
          <p className="mb-1 text-[11px] font-bold uppercase text-muted-foreground">Memory</p>
          <div className="text-[11px] leading-tight text-muted-foreground">
            {/* The pod's ceiling beside what it is using, the way the CPU line does: the cgroup's
                limit, which is what the room was given - not the node's memory. */}
            <Stat label="RSS">
              <span
                className={
                  memLevel === "critical"
                    ? "text-destructive"
                    : memLevel === "warning"
                      ? "text-amber-500"
                      : undefined
                }
              >
                {formatKb(rssKb)}
              </span>
              {maxKb !== null ? (
                <span className="ml-2 text-[10px] text-muted-foreground/80">
                  (max {formatKb(maxKb)})
                </span>
              ) : null}
              {memLevel !== "ok" && memPct !== null ? (
                <span
                  className={
                    "ml-2 inline-flex items-center gap-1 text-[10px] " +
                    (memLevel === "critical" ? "text-destructive" : "text-amber-500")
                  }
                  title={
                    memLevel === "critical"
                      ? `Memory critical — ${memCuts.critical}% or more of the pod's limit`
                      : `Memory high — ${memCuts.warning}% or more of the pod's limit`
                  }
                >
                  <AlertTriangle className="h-3 w-3" />
                  {memPct}% of max
                </span>
              ) : null}
            </Stat>
            <Stat label="VSize">{formatKb(numberOrNull(sys["mem_vsize_kb"]))}</Stat>
          </div>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-3 text-[11px] text-muted-foreground">
        <div>
          <div className="flex items-center justify-between">
            <p className="mb-1 text-[11px] font-bold uppercase text-muted-foreground">Files</p>
            <button
              type="button"
              aria-label="Files details"
              title="Files details"
              onClick={() => setShowFiles((open) => !open)}
              className="rounded p-1 hover:bg-muted/30"
            >
              <Info className="h-4 w-4 text-muted-foreground" />
            </button>
          </div>
          <div className="font-semibold text-foreground">
            Sum: R {formatBytes(numberOrNull(fileCounters["totalRead"]))} · W{" "}
            {formatBytes(numberOrNull(fileCounters["totalWritten"]))}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Speed: R {formatSpeed(numberOrNull(fileSpeed["total_read_bps"]))} · W{" "}
            {formatSpeed(numberOrNull(fileSpeed["total_write_bps"]))}
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between">
            <p className="mb-1 text-[11px] font-bold uppercase text-muted-foreground">Network</p>
            <button
              type="button"
              aria-label="Network interfaces"
              title="Network interfaces"
              onClick={() => setShowNet((open) => !open)}
              className="rounded p-1 hover:bg-muted/30"
            >
              <Info className="h-4 w-4 text-muted-foreground" />
            </button>
          </div>
          <div className="flex items-center gap-3 font-semibold text-foreground">
            <span className="inline-flex items-center gap-1">
              Sum: <ArrowDown className="h-3 w-3 text-muted-foreground" />
              {formatBytes(numberOrNull(netCounters["total_rx"]))}
            </span>
            <span className="inline-flex items-center gap-1">
              <ArrowUp className="h-3 w-3 text-muted-foreground" />
              {formatBytes(numberOrNull(netCounters["total_tx"]))}
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              Speed: <ArrowDown className="h-3 w-3 text-muted-foreground" />
              {formatSpeed(numberOrNull(netSpeed["total_rx_bps"]))}
            </span>
            <span className="inline-flex items-center gap-1">
              <ArrowUp className="h-3 w-3 text-muted-foreground" />
              {formatSpeed(numberOrNull(netSpeed["total_tx_bps"]))}
            </span>
          </div>
        </div>
      </div>

      {showFiles ? (
        <div className="absolute left-1/2 top-24 z-40 max-h-56 w-[min(480px,100%)] -translate-x-1/2 overflow-auto rounded border border-border/50 bg-background p-2 text-[11px] text-muted-foreground shadow-lg">
          <div className="mb-1 flex items-center justify-between">
            <div className="font-semibold">Files</div>
            <button
              type="button"
              onClick={() => setShowFiles(false)}
              className="rounded p-1 hover:bg-muted/30"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {files.length > 0 ? (
            <ul className="space-y-1">
              {files.map((entry, index) => {
                const item = objectOf(entry);
                const name = String(item["name"] ?? item["path"] ?? item["filename"] ?? entry);
                const readBytes = numberOrNull(
                  item["bytesRead"] ?? item["read_bytes"] ?? item["read"] ?? item["total_read"],
                );
                const writeBytes = numberOrNull(
                  item["bytesWritten"] ??
                    item["write_bytes"] ??
                    item["write"] ??
                    item["total_written"],
                );
                const open = item["isOpen"] ?? item["open"];
                const zombie = item["isZombie"] === true;
                const speed = interfaceSpeedEntry(fileSpeeds, name);
                return (
                  <li key={index} className="group flex items-center justify-between truncate">
                    <span className="flex items-center gap-2 pr-2">
                      {open === true ? (
                        <span title="open">
                          <CheckCircle className="h-4 w-4 text-green-500" />
                        </span>
                      ) : null}
                      {open === false ? (
                        <span title="closed">
                          <XCircle className="h-4 w-4 text-red-500" />
                        </span>
                      ) : null}
                      {zombie ? (
                        <span title="zombie">
                          <AlertTriangle className="h-4 w-4 text-yellow-500" />
                        </span>
                      ) : null}
                      <span title={name} className="truncate">
                        {shortenPath(name, 65)}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyPath(name, index)}
                        title="Copy full path"
                        aria-label="Copy full path"
                        className="ml-1 rounded p-1 opacity-0 transition hover:bg-muted/30 group-hover:opacity-100"
                      >
                        {copied === index ? (
                          <CheckCircle className="h-4 w-4 text-green-500" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </span>
                    <span className="flex items-center gap-2 text-muted-foreground/80">
                      <span>R {formatBytes(readBytes)}</span>
                      {speed !== null ? (
                        <span className="text-[10px] text-muted-foreground/60">
                          ({formatSpeed(numberOrNull(speed["read_bps"]))})
                        </span>
                      ) : null}
                      <span>·</span>
                      <span>W {formatBytes(writeBytes)}</span>
                      {speed !== null ? (
                        <span className="text-[10px] text-muted-foreground/60">
                          ({formatSpeed(numberOrNull(speed["write_bps"]))})
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="text-[11px]">
              No per-file list available. Totals: R{" "}
              {formatBytes(numberOrNull(fileCounters["totalRead"]))} · W{" "}
              {formatBytes(numberOrNull(fileCounters["totalWritten"]))}
            </div>
          )}
        </div>
      ) : null}

      {showNet ? (
        <div className="absolute left-1/2 top-24 z-40 max-h-56 w-[min(640px,100%)] -translate-x-1/2 overflow-auto rounded border border-border/50 bg-background p-2 text-[11px] text-muted-foreground shadow-lg">
          <div className="mb-1 flex items-center justify-between">
            <div className="font-semibold">Network interfaces</div>
            <button
              type="button"
              onClick={() => setShowNet(false)}
              className="rounded p-1 hover:bg-muted/30"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {interfaces.length > 0 ? (
            <table className="w-full text-left text-[11px]">
              <thead>
                <tr className="text-muted-foreground/80">
                  <th className="pr-2 font-normal">Iface</th>
                  <th className="pr-2 font-normal">Rx</th>
                  <th className="pr-2 font-normal">Tx</th>
                  <th className="pr-2 font-normal">Rx/s</th>
                  <th className="font-normal">Tx/s</th>
                </tr>
              </thead>
              <tbody>
                {interfaces.map((entry, index) => {
                  const item = objectOf(entry);
                  const name = String(item["name"] ?? item["iface"] ?? `iface${index}`);
                  const rxBps = numberOrNull(item["rx"] ?? item["total_rx"]);
                  const txBps = numberOrNull(item["tx"] ?? item["total_tx"]);
                  const speed = interfaceSpeedEntry(interfaceSpeeds, name);
                  const readBps = numberOrNull(speed?.["rx_bps"]);
                  const writeBps = numberOrNull(speed?.["tx_bps"]);
                  const active = (readBps ?? 0) > 0 || (writeBps ?? 0) > 0;
                  return (
                    <tr key={index}>
                      <td className="flex items-center gap-2 pr-2">
                        {active ? (
                          <span title="active">
                            <CheckCircle className="h-4 w-4 text-green-500" />
                          </span>
                        ) : (
                          <span title="inactive">
                            <XCircle className="h-4 w-4 text-gray-400" />
                          </span>
                        )}
                        <span>{name}</span>
                      </td>
                      <td className="pr-2">{formatBytes(rxBps)}</td>
                      <td className="pr-2">{formatBytes(txBps)}</td>
                      <td className="pr-2">{formatSpeed(readBps)}</td>
                      <td>{formatSpeed(writeBps)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="text-[11px]">
              No per-interface data available. Totals: Rx{" "}
              {formatBytes(numberOrNull(netCounters["total_rx"]))} · Tx{" "}
              {formatBytes(numberOrNull(netCounters["total_tx"]))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-1 first:mt-0">
      <span className="text-[10px] uppercase">{label}</span>
      <span className="ml-1 font-semibold text-foreground">{children}</span>
    </div>
  );
}

/** Finds the speed entry whose `name` matches, tolerating a couple of spellings. */
function interfaceSpeedEntry(entries: unknown[], name: string): Record<string, unknown> | null {
  for (const entry of entries) {
    const item = objectOf(entry);
    if (item["name"] === name) return item;
  }
  return null;
}

function objectOf(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
