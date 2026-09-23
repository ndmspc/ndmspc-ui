/**
 * NDMSPC UI — the room router's panel: what the cluster has, and what the rooms cost.
 *
 * The counterpart of a room's own server panel. Instead of one room's heartbeat it shows what the
 * scheduler sees — the nodes' allocatable, what everything already reserves, and what is left — which
 * is the arithmetic that decides whether another room can start.
 */
import { Server, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import type {
  NdmspcProfileFit,
  NdmspcResourceAmounts,
  NdmspcResourceSide,
  NdmspcRoomCapacity,
  NdmspcRoomProfile,
} from "../../rooms/types";
import { cn } from "../../utils";
import { formatBytes } from "../NdmspcRoom/format";
import { Button } from "../ui/button";
import { profilesBySize } from "./format";

export interface RoomRouterPanelProps {
  /** The last capacity read, or `undefined` until one answers. */
  capacity: NdmspcRoomCapacity | undefined;
  /** The sizes this deployment offers, so the fits can be listed smallest first. */
  profiles?: Record<string, NdmspcRoomProfile>;
  /** Why the last read failed; empty when it did not. */
  error: string;
  /** Seconds between refreshes while the panel is open (`0` = only on open). */
  refreshSeconds: number;
  /** Asks for a fresh read. */
  onRefresh: () => void;
  onClose: () => void;
}

export default function RoomRouterPanel({
  capacity,
  profiles,
  error,
  refreshSeconds,
  onRefresh,
  onClose,
}: RoomRouterPanelProps) {
  // Read on open, then on the same cadence as the list — and stop when the panel closes, because
  // answering means reading every node and every pod on the cluster.
  useEffect(() => {
    onRefresh();
    if (refreshSeconds <= 0) return;
    const timer = setInterval(onRefresh, refreshSeconds * 1000);
    return () => clearInterval(timer);
  }, [onRefresh, refreshSeconds]);

  // Which side of the declaration to show: what the pods reserve (the default, and the scheduler's own
  // arithmetic, so it is the side that predicts a placement), or the ceilings they may reach. `free`
  // stays about reservations either way, because that is what places a room; the fit counts come in
  // both sides, so the section changes with this too.
  const [side, setSide] = useState<"requests" | "limits">("requests");
  const pick = (sides: NdmspcResourceSide | undefined): NdmspcResourceAmounts | undefined =>
    sides === undefined
      ? undefined
      : side === "limits"
        ? (sides.limits ?? sides.requests)
        : (sides.requests ?? sides.limits);
  // The picked total, then the picked groups: `requests`/`limits` at the top level, and the same two
  // under `rooms` and `other`.
  const requests =
    side === "limits" ? (capacity?.limits ?? capacity?.requests) : capacity?.requests;

  // The fits belong to the lens being shown: how many more rooms fit by what they reserve, or by the
  // ceilings they may reach. The router may report only one map, which `toFits` gives both sides.
  const fits = capacity?.fits?.[side] ?? capacity?.fits?.requests;
  const fitList = fits === undefined ? [] : fitsBySize(fits, profiles);

  const allocatable = capacity?.allocatable;
  const free = capacity?.free;
  const rooms = capacity?.rooms;
  const nodes = capacity?.perNode ?? [];
  // What is free *on one node* is what a new room can actually use: free across the cluster is not
  // free on a node, so this is the number that predicts a room's chances.
  const biggest = nodes.reduce<NdmspcResourceAmounts | undefined>(
    (best, node) => (best === undefined || node.free.memBytes > best.memBytes ? node.free : best),
    undefined,
  );

  return (
    /* The room's own info panel's shape - a card over the overlay the caller puts behind it - but
       hung under the status button that opens it, the way a menu hangs off its own button. */
    <div className="absolute left-0 top-full z-40 mt-2 flex max-h-[70vh] w-[28rem] max-w-[calc(100vw-1.5rem)] flex-col gap-3 overflow-auto rounded-lg border-2 border-border bg-card p-4 text-xs shadow-2xl">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-bold uppercase text-foreground">
          <Server className="h-4 w-4" />
          Router Info
        </span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Both sides of what the cluster has been promised: what the pods reserve, or the ceilings
          they may reach. A pod that declares no limit contributes nothing to the second. */}
      <div className="flex items-center gap-1">
        {(["requests", "limits"] as const).map((option) => (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={side === option ? "default" : "outline"}
            onClick={() => setSide(option)}
          >
            {option === "requests" ? "requested" : "limits"}
          </Button>
        ))}
      </div>

      {error !== "" ? (
        <p className="rounded border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-destructive">
          {error}
        </p>
      ) : null}

      {capacity === undefined ? (
        <p className="text-muted-foreground">Reading the cluster…</p>
      ) : (
        <>
          <Section label="Cluster">
            {allocatable === undefined ? (
              <p className="text-muted-foreground">Its nodes could not be read.</p>
            ) : (
              <>
                <Line label="nodes" value={String(capacity.nodes ?? 0)} />
                <Line
                  label="allocatable"
                  value={`${formatCpu(allocatable.cpuMillis)} · ${formatBytes(allocatable.memBytes)}`}
                />
                {requests !== undefined ? (
                  <>
                    <Line
                      label={side === "limits" ? "may reach" : "reserved"}
                      value={amountsLabel(requests)}
                    />
                    <Bar used={requests} total={allocatable} />
                  </>
                ) : null}
                {free !== undefined ? (
                  <Line
                    label="free"
                    value={`${formatCpu(free.cpuMillis)} · ${formatBytes(free.memBytes)}`}
                  />
                ) : null}
                {biggest !== undefined ? (
                  <Line
                    label="biggest node"
                    value={`${formatCpu(biggest.cpuMillis)} · ${formatBytes(biggest.memBytes)} free`}
                  />
                ) : null}
              </>
            )}
          </Section>

          <Section label="Rooms">
            {rooms === undefined ? (
              <p className="text-muted-foreground">They could not be counted.</p>
            ) : (
              <>
                <Line label="rooms" value={String(rooms.count)} />
                <Line
                  label={side === "limits" ? "may reach" : "reserved"}
                  value={amountsLabel(pick(rooms))}
                />
                <p className="text-[11px] text-muted-foreground">
                  {share(pick(rooms), allocatable)} of what the cluster has.
                </p>
              </>
            )}
          </Section>

          {capacity.other !== undefined ? (
            <Section label="Everything else">
              <Line label="reserved" value={amountsLabel(pick(capacity.other))} />
              <p className="text-[11px] text-muted-foreground">
                Knative, Istio, Keycloak, the router itself — everything that is not a room.
              </p>
            </Section>
          ) : null}

          {fitList.length > 0 ? (
            <Section label="More rooms">
              {fitList.map(([profile, fit]) => (
                <Line
                  key={profile}
                  label={profile}
                  value={`${fit.count} more · runs out of ${fit.limitedBy}`}
                />
              ))}
              <p className="text-[11px] text-muted-foreground">
                Rooms fit on one node, so this is the emptiest node that could take them —
                {side === "limits"
                  ? " counted by their ceilings, as if every room reached its limit at once."
                  : " counted by what they reserve, which is what the scheduler places."}
              </p>
            </Section>
          ) : null}

          {!capacity.complete ? (
            <p className="rounded border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-[11px] text-amber-700">
              The router can only read part of the cluster, so some of these numbers are missing.
              Its service account needs read access to nodes and to every namespace&apos;s pods —
              the deployment&apos;s <code>roles/ndmspc</code> grants it.
            </p>
          ) : null}

          <p className="text-[11px] text-muted-foreground">
            Reserved, not used: these are the requests the scheduler weighs, which is what decides
            whether another room starts.
          </p>
        </>
      )}
    </div>
  );
}

/**
 * The sizes, smallest CPU first - the same order the create dialog offers them in. The router answers
 * with an object (alphabetical, so `large` before `small`), so the order comes from the profiles it
 * was told about; anything it reports that they do not name follows in their own order.
 */
function fitsBySize(
  fits: Record<string, NdmspcProfileFit>,
  profiles: Record<string, NdmspcRoomProfile> | undefined,
): [string, NdmspcProfileFit][] {
  const known = profilesBySize(profiles).filter((name) => name in fits);
  const rest = Object.keys(fits)
    .filter((name) => !known.includes(name))
    .sort((left, right) => left.localeCompare(right));
  return [...known, ...rest].map((name) => [name, fits[name]]);
}

/** A titled block, the shape the room's own panel uses. */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-border/30 pt-3">
      <p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 break-all tabular-nums text-foreground">{value}</span>
    </div>
  );
}

/** How full the cluster is, as one bar of the two resources. */
function Bar({ used, total }: { used: NdmspcResourceAmounts; total: NdmspcResourceAmounts }) {
  const cpu = total.cpuMillis > 0 ? Math.min(100, (used.cpuMillis / total.cpuMillis) * 100) : 0;
  const memory = total.memBytes > 0 ? Math.min(100, (used.memBytes / total.memBytes) * 100) : 0;
  return (
    <div className="flex flex-col gap-1 py-0.5">
      <BarLine label="cpu" percent={cpu} />
      <BarLine label="memory" percent={memory} />
    </div>
  );
}

function BarLine({ label, percent }: { label: string; percent: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded bg-muted">
        <span
          className={cn("block h-full", percent >= 90 ? "bg-destructive" : "bg-emerald-500")}
          style={{ width: `${percent.toFixed(1)}%` }}
        />
      </span>
      <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground">
        {percent.toFixed(0)}%
      </span>
    </div>
  );
}

/** The share of the cluster's allocatable a room cost is, in whichever resource is fuller. */
function share(
  rooms: NdmspcResourceAmounts | undefined,
  allocatable: NdmspcResourceAmounts | undefined,
): string {
  if (
    rooms === undefined ||
    allocatable === undefined ||
    allocatable.cpuMillis <= 0 ||
    allocatable.memBytes <= 0
  ) {
    return "an unknown share";
  }
  const cpu = (rooms.cpuMillis / allocatable.cpuMillis) * 100;
  const memory = (rooms.memBytes / allocatable.memBytes) * 100;
  return cpu >= memory ? `${cpu.toFixed(0)}% of the cpu` : `${memory.toFixed(0)}% of the memory`;
}

/** An amount as `3.9 cores · 9 GiB`, or a dash when there is none to show. */
function amountsLabel(amounts: NdmspcResourceAmounts | undefined): string {
  if (amounts === undefined) return "–";
  return `${formatCpu(amounts.cpuMillis)} · ${formatBytes(amounts.memBytes)}`;
}

/** CPU as cores, with the fraction a user thinks in: 250 milli-cores is `0.25 cores`. */
function formatCpu(cpuMillis: number): string {
  const cores = cpuMillis / 1000;
  return `${cores >= 10 ? cores.toFixed(0) : cores.toFixed(cores % 1 === 0 ? 0 : 2)} cores`;
}
