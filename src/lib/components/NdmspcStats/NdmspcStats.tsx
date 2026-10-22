/**
 * NDMSPC UI — usage statistics.
 *
 * Three shapes of the same data: `strip` (a compact row of totals for the landing page),
 * `panel` (the rooms view's Usage section, admin detail included) and `page` (a full view).
 *
 * The numbers come from the router's `ndmspc/stats/summary` (and, for an admin, `/users` and
 * `/export`). A `public` instance reads the aggregate summary over plain HTTP, without a token:
 * that is what the sign-in page shows, so the answer never carries a user name.
 */
import { BarChart3, Download, Info, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { NdmspcRoomClient, statsSummaryFromPayload } from "../../rooms/NdmspcRoomClient";
import { roomBaseUrl } from "../../rooms/url";
import type { NdmspcStatsRange, NdmspcStatsSummary, NdmspcStatsUser } from "../../rooms/types";
import { cn } from "../../utils";
import { Button } from "../ui/button";
import { formatAge, formatBucket, formatCount, formatDuration } from "./format";

export interface NdmspcStatsProps {
  /** Router base URL (e.g. `http://localhost:8080`), or a full `.../api/mcp` endpoint. */
  baseUrl?: string;
  /** Auth headers for the authenticated endpoints; read at request time. */
  getAuthHeaders?: () => Record<string, string>;
  variant?: "strip" | "panel" | "page";
  /** Read only the anonymous aggregate summary (the sign-in page's strip). */
  public?: boolean;
  /**
   * Whether this caller may read the per-user breakdown. `false` hides it without a request;
   * `undefined` asks and hides it when the router refuses (the stats tab does not know).
   */
  admin?: boolean;
  /** Seconds between refreshes while visible. Defaults to 60. */
  refreshSeconds?: number;
  /**
   * Whether the pane prints its own "Usage" title. Defaults to `true`; a dialog that already titles
   * itself passes `false` so the heading is not repeated.
   */
  showTitle?: boolean;
  className?: string;
}

const RANGES: readonly NdmspcStatsRange[] = ["24h", "7d", "30d", "all"];

export default function NdmspcStats({
  baseUrl = "",
  getAuthHeaders,
  variant = "panel",
  public: isPublic = false,
  admin,
  refreshSeconds = 60,
  showTitle = true,
  className,
}: NdmspcStatsProps) {
  const [range, setRange] = useState<NdmspcStatsRange>("24h");
  const [summary, setSummary] = useState<NdmspcStatsSummary | null>(null);
  const [users, setUsers] = useState<NdmspcStatsUser[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState("");

  // A new client when the base or the header provider changes; the provider is read per request,
  // so a token refreshed while this pane is open is used without rebuilding anything.
  const client = useMemo(
    () =>
      new NdmspcRoomClient({
        baseUrl,
        getAuthHeaders: () => getAuthHeaders?.() ?? {},
      }),
    [baseUrl, getAuthHeaders],
  );

  const load = useCallback(async () => {
    setLoading(true);
    let next: NdmspcStatsSummary | null = null;
    let failure = "";
    if (isPublic) {
      try {
        next = await fetchPublicSummary(baseUrl, range);
      } catch (reason) {
        failure = messageOf(reason);
      }
    } else {
      try {
        next = await client.stats(range);
      } catch (reason) {
        failure = messageOf(reason);
      }
    }
    if (next !== null) {
      setSummary(next);
      setError("");
    } else {
      setError(failure);
    }
    if (!isPublic && variant !== "strip" && admin !== false) {
      try {
        setUsers(await client.statsUsers(range));
      } catch {
        // Not an admin (or an older router): the section is simply not offered.
        setUsers(null);
      }
    }
    setLoading(false);
  }, [admin, baseUrl, client, isPublic, range, variant]);

  useEffect(() => {
    // Scheduled rather than called here: the first read updates state, which is the effect's
    // synchronization with the router, not something to cascade during the render it came from.
    const kickoff = setTimeout(() => void load(), 0);
    if (refreshSeconds <= 0) return () => clearTimeout(kickoff);
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden") void load();
    }, refreshSeconds * 1000);
    return () => {
      clearTimeout(kickoff);
      clearInterval(timer);
    };
  }, [load, refreshSeconds]);

  const exportCsv = async (type: "rooms" | "users") => {
    setExporting(type);
    try {
      const csv = await client.exportStats(range, type);
      downloadText(`ndmspc-${type}-${range}.csv`, csv);
    } catch (reason) {
      setError(messageOf(reason));
    }
    setExporting("");
  };

  // The sign-in page's strip is decoration: while it loads, when the router does not record usage,
  // or when it is not public, it simply is not there rather than explaining itself above the card.
  if (isPublic && (summary === null || !summary.enabled)) return null;

  if (error !== "" && summary === null) {
    return (
      <div className={cn("text-[11px] text-muted-foreground", className)}>
        Usage is not available: {error}
      </div>
    );
  }
  if (summary === null) {
    return <div className={cn("text-[11px] text-muted-foreground", className)}>Loading usage…</div>;
  }
  if (!summary.enabled) {
    return (
      <div className={cn("text-[11px] text-muted-foreground", className)}>
        Usage recording is off on this router.
      </div>
    );
  }

  const usersToday = summary.users.last24h;
  const usersWeek = summary.users.last7d;
  const usersMonth = summary.users.last30d;

  if (variant === "strip") {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-xl border border-border/60 bg-card/60 px-4 py-2 text-center backdrop-blur-sm",
          className,
        )}
        aria-label="NDMSPC usage"
      >
        <StripStat label="Users today" value={formatCount(usersToday)} />
        <StripStat label="This week" value={formatCount(usersWeek)} />
        <StripStat label="Rooms active" value={formatCount(summary.rooms.active)} />
        <StripStat label="Avg. session" value={formatDuration(summary.users.avgSessionSeconds)} />
        <StripStat label="Avg. room idle" value={formatDuration(summary.rooms.avgIdleSeconds)} />
      </div>
    );
  }

  return (
    <section className={cn("flex flex-col gap-4", className)} aria-label="Usage statistics">
      <header className="flex flex-wrap items-center gap-2">
        {showTitle ? (
          <>
            <BarChart3 className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Usage</h2>
          </>
        ) : null}
        <span className="text-[11px] text-muted-foreground">
          {summary.range?.name === "all"
            ? "all recorded events"
            : `from ${summary.range?.name ?? range} of recorded events`}
        </span>
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Range">
          {RANGES.map((entry) => (
            <Button
              key={entry}
              type="button"
              size="xs"
              variant={entry === range ? "default" : "outline"}
              aria-pressed={entry === range}
              onClick={() => setRange(entry)}
            >
              {entry === "all" ? "All" : entry}
            </Button>
          ))}
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => void load()}
            disabled={loading}
            title="Refresh now"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </Button>
        </div>
      </header>

      <div className="grid gap-2 md:grid-cols-3">
        <MetricGroup
          title="Users"
          items={[
            {
              label: "Today",
              value: formatCount(usersToday),
              hint: `${formatCount(usersWeek)} this week · ${formatCount(usersMonth)} this month`,
              description: "Distinct users seen since midnight, in a room or in the rooms UI.",
            },
            {
              label: "In window",
              value: formatCount(summary.users.distinct),
              hint: `${formatCount(summary.users.sessions)} session(s)`,
              description: "Distinct users seen in the selected time window.",
            },
            {
              label: "Sessions",
              value: formatCount(summary.users.sessions),
              hint: `${formatCount(summary.users.distinct)} distinct user(s)`,
              description: "Room sessions in the window: one per user connecting to a room.",
            },
          ]}
        />

        <MetricGroup
          title="Rooms"
          items={[
            {
              label: "Active",
              value: formatCount(summary.rooms.active),
              hint: `${formatCount(summary.rooms.tracked)} held by router · ${formatCount(summary.rooms.opened)} opened in window`,
              description:
                "Active counts rooms with at least one user connected right now. Tracked is every room the router currently holds, including idle rooms with nobody connected; opened counts rooms created in the selected window.",
            },
            {
              label: "Room time",
              value: formatDuration(summary.users.avgSessionSeconds),
              note: `n=${formatCount(summary.users.sessions)}`,
              hint: `${formatDuration(summary.users.totalSessionSeconds)} total over ${formatCount(summary.users.sessions)} session(s)`,
              description:
                "Average time a user spent in a room per room session (connect to disconnect), not the room's lifetime.",
            },
            {
              label: "Room idle",
              value: formatDuration(summary.rooms.avgIdleSeconds),
              note: `n=${formatCount(summary.rooms.intervals)}`,
              hint: `${formatDuration(summary.rooms.totalIdleSeconds)} total over ${formatCount(summary.rooms.intervals)} room interval(s)`,
              description: "Average time inside a room's open interval when nobody was connected.",
            },
          ]}
        />

        <MetricGroup
          title="UI"
          items={[
            {
              label: "Users",
              value: formatCount(summary.ui.distinct),
              hint: "used the rooms view",
              description: "Distinct users who used the rooms view in the window.",
            },
            {
              label: "UI time",
              value: sessionDuration(summary.ui.avgSessionSeconds, summary.ui.sessions),
              note: `n=${formatCount(summary.ui.sessions)}`,
              hint: `${formatCount(summary.ui.sessions)} UI session(s)`,
              description:
                "Average time a rooms UI tab stayed open per UI session (online to offline, or until it timed out). It is not time spent inside a room.",
            },
            {
              label: "UI idle",
              value: sessionDuration(summary.ui.avgIdleSeconds, summary.ui.sessions),
              note: `n=${formatCount(summary.ui.sessions)}`,
              hint: `${formatDuration(summary.ui.totalIdleSeconds)} total over ${formatCount(summary.ui.sessions)} UI session(s)`,
              description:
                "Average time a rooms UI tab was hidden or in the background per UI session. This is browser-tab visibility, not mouse or keyboard inactivity.",
            },
          ]}
        />
      </div>

      {summary.series.length > 0 ? (
        <div className="rounded-lg border border-border/60 p-3">
          <div className="mb-2 text-[11px] text-muted-foreground">
            Usage per{" "}
            {summary.range?.bucket === 3600
              ? "hour"
              : summary.range?.bucket === 86400
                ? "day"
                : "week"}
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <SeriesChart summary={summary} metric="users" label="Users" color="bg-primary" />
            <RoomStateChart summary={summary} />
            <SeriesChart
              summary={summary}
              metric="sessions"
              label="Sessions"
              color="bg-emerald-500"
            />
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <VersionList title="UI versions" counts={summary.versions.client} />
        <VersionList title="Server versions" counts={summary.versions.server} />
        <VersionList title="Room images" counts={summary.versions.imageTag} />
        <VersionList title="Tools used" counts={summary.tools} />
      </div>

      {users !== null ? (
        <div className="rounded-lg border border-border/60 p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Users
            </h3>
            <div className="ml-auto flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={exporting !== ""}
                onClick={() => void exportCsv("users")}
              >
                <Download className="h-3.5 w-3.5" /> Users CSV
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={exporting !== ""}
                onClick={() => void exportCsv("rooms")}
              >
                <Download className="h-3.5 w-3.5" /> Rooms CSV
              </Button>
            </div>
          </div>
          {users.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">No users recorded in this window.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-2 font-medium">User</th>
                    <th className="py-1 pr-2 font-medium">Room time</th>
                    <th className="py-1 pr-2 font-medium">Sessions</th>
                    <th className="py-1 pr-2 font-medium">UI time</th>
                    <th className="py-1 pr-2 font-medium">UI idle</th>
                    <th className="py-1 pr-2 font-medium">Last seen</th>
                    <th className="py-1 font-medium">Client</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.user} className="border-t border-border/40">
                      <td className="max-w-48 truncate py-1 pr-2" title={user.user}>
                        {user.user}
                      </td>
                      <td className="py-1 pr-2">{formatDuration(user.roomSeconds)}</td>
                      <td className="py-1 pr-2">{formatCount(user.roomSessions)}</td>
                      <td className="py-1 pr-2">
                        {sessionDuration(user.uiSeconds, user.uiSessions)}
                      </td>
                      <td className="py-1 pr-2">
                        {sessionDuration(user.uiIdleSeconds, user.uiSessions)}
                      </td>
                      <td className="py-1 pr-2">{formatAge(user.lastSeen)}</td>
                      <td className="max-w-40 truncate py-1" title={user.clients.join(", ")}>
                        {user.clientVersion || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {error !== "" ? (
        <p className="text-[11px] text-destructive">Last refresh failed: {error}</p>
      ) : null}
    </section>
  );
}

function StripStat({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-sm font-semibold text-foreground">{value}</span>
      <span className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</span>
    </span>
  );
}

/** One section of the top summary: a heading and three metrics. */
type MetricItem = {
  label: string;
  value: string;
  note?: string;
  hint?: string;
  description?: string;
};

/** One compact card: a group title and its three readings, side by side in the card. */
function MetricGroup({ title, items }: { title: string; items: MetricItem[] }) {
  return (
    <section className="rounded-lg border border-border/60 bg-muted/10 px-2.5 py-2">
      <h3 className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="mt-1 grid grid-cols-3 gap-2">
        {items.map((item) => (
          <div key={item.label} className="min-w-0" title={item.hint}>
            <div className="flex items-center gap-0.5">
              <span className="truncate text-[9px] tracking-wide text-muted-foreground uppercase">
                {item.label}
              </span>
              {item.description !== undefined ? (
                <span
                  className="inline-flex shrink-0 text-muted-foreground/70 hover:text-foreground"
                  title={item.description}
                  aria-label={item.description}
                >
                  <Info className="h-2.5 w-2.5" />
                </span>
              ) : null}
            </div>
            <div className="flex items-baseline gap-1">
              <span className="truncate text-sm leading-tight font-semibold">{item.value}</span>
              {item.note !== undefined ? (
                <span className="shrink-0 text-[9px] font-normal text-muted-foreground">
                  {item.note}
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * A UI duration where zero is a real reading (a visible tab has no idle time), unlike an average
 * with no sessions behind it, which stays empty.
 */
function sessionDuration(seconds: number, sessions: number): string {
  if (sessions <= 0) return "—";
  return seconds > 0 ? formatDuration(seconds) : "0s";
}

type SeriesMetric = "users" | "sessions" | "rooms";

/** One metric as a compact bar chart, with a time axis under the buckets. */
function SeriesChart({
  summary,
  metric,
  label,
  color,
}: {
  summary: NdmspcStatsSummary;
  metric: SeriesMetric;
  label: string;
  color: string;
}) {
  const points = summary.series;
  const bucket = summary.range?.bucket ?? 86400;
  const peak = Math.max(1, ...points.map((point) => point[metric]));
  // Keep the labels readable: show every Nth bucket rather than every one when there are many.
  const labelStep = Math.max(1, Math.ceil(points.length / 8));

  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className={cn("h-2 w-2 rounded-sm", color)} />
          {label}
        </span>
        <span>peak {formatCount(peak)}</span>
      </div>
      <div
        className="flex h-16 items-end gap-[2px] border-b border-border/60"
        role="img"
        aria-label={`${label} per time bucket`}
      >
        {points.map((point) => (
          <div
            key={point.ts}
            className="group relative flex h-full flex-1 items-end"
            title={`${new Date(point.ts * 1000).toLocaleString()}: ${formatCount(point[metric])} ${label.toLowerCase()}`}
          >
            <span
              className={cn("w-full rounded-t-sm", color)}
              style={{ height: `${Math.max(2, (point[metric] / peak) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px]">
        {points.map((point, index) => (
          <span
            key={point.ts}
            className="min-w-0 flex-1 overflow-visible text-center text-[9px] whitespace-nowrap text-muted-foreground"
          >
            {index % labelStep === 0 ? formatBucket(point.ts, bucket) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Active and idle rooms at each bucket: one stacked bar, active at the bottom. */
function RoomStateChart({ summary }: { summary: NdmspcStatsSummary }) {
  const points = summary.series;
  const bucket = summary.range?.bucket ?? 86400;
  const peak = Math.max(1, ...points.map((point) => point.activeRooms + point.idleRooms));
  const labelStep = Math.max(1, Math.ceil(points.length / 8));

  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-primary" />
          Active
          <span className="ml-1 h-2 w-2 rounded-sm bg-muted-foreground/30" />
          Idle
        </span>
        <span>peak {formatCount(peak)}</span>
      </div>
      <div
        className="flex h-16 items-end gap-[2px] border-b border-border/60"
        role="img"
        aria-label="Active and idle rooms per time bucket"
      >
        {points.map((point) => {
          const active = point.activeRooms;
          const idle = point.idleRooms;
          return (
            <div
              key={point.ts}
              className="flex h-full flex-1 flex-col-reverse"
              title={`${new Date(point.ts * 1000).toLocaleString()}: ${formatCount(active)} active, ${formatCount(idle)} idle`}
            >
              <span
                className="w-full bg-primary"
                style={{ height: `${active > 0 ? Math.max(2, (active / peak) * 100) : 0}%` }}
              />
              <span
                className="w-full rounded-t-sm bg-muted-foreground/30"
                style={{ height: `${idle > 0 ? Math.max(2, (idle / peak) * 100) : 0}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[2px]">
        {points.map((point, index) => (
          <span
            key={point.ts}
            className="min-w-0 flex-1 overflow-visible text-center text-[9px] whitespace-nowrap text-muted-foreground"
          >
            {index % labelStep === 0 ? formatBucket(point.ts, bucket) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function VersionList({ title, counts }: { title: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <h3 className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {entries.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">None recorded.</p>
      ) : (
        <ul className="space-y-1">
          {entries.slice(0, 8).map(([version, count]) => (
            <li key={version} className="flex items-baseline justify-between gap-2 text-[11px]">
              <span className="truncate font-mono" title={version}>
                {version}
              </span>
              <span className="text-muted-foreground">{formatCount(count)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The anonymous aggregate summary, read over plain HTTP (the sign-in page's strip). */
async function fetchPublicSummary(
  baseUrl: string,
  range: NdmspcStatsRange,
): Promise<NdmspcStatsSummary> {
  const base = roomBaseUrl(baseUrl);
  const url = `${base === "" ? "" : base}/api/ndmspc/stats/summary?range=${encodeURIComponent(range)}`;
  const response = await fetch(url, {
    credentials: "omit",
    headers: { Accept: "application/json" },
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || body["result"] === "failure") {
    throw new Error(typeof body["error"] === "string" ? body["error"] : `HTTP ${response.status}`);
  }
  return statsSummaryFromPayload((body["payload"] as Record<string, unknown>) ?? {});
}

/** The message of anything thrown, for a failure line. */
function messageOf(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  return String(reason);
}

/** Downloads a CSV document the router produced. */
function downloadText(filename: string, text: string): void {
  if (text === "") return;
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
