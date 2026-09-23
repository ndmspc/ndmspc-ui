/**
 * NDMSPC UI — formatting helpers for the single-room info panel.
 *
 * Ported from the legacy app's websocket info panel (`app_old`), so the room
 * view reports sizes, speeds and durations the same way.
 */

/** `1234` → `1.21 KB` (decimal-ish, binary divisors — as the legacy panel showed it). */
export function formatBytes(bytes?: number | null): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes)) return "--";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/** A value already expressed in kilobytes. */
export function formatKb(kb?: number | null): string {
  if (typeof kb !== "number" || !Number.isFinite(kb)) return "--";
  if (kb < 1024) return `${kb} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/** A rate in bytes per second. */
export function formatSpeed(bps?: number | null): string {
  if (typeof bps !== "number" || !Number.isFinite(bps)) return "--";
  if (bps < 1024) return `${Math.round(bps)} B/s`;
  const kb = bps / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB/s`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB/s`;
  return `${(mb / 1024).toFixed(2)} GB/s`;
}

/** Shortens a long path to `prefix...basename`. */
export function shortenPath(path: unknown, max = 65): string {
  if (path === null || path === undefined) return "";
  const text = String(path);
  if (text.length <= max) return text;
  const parts = text.split("/");
  const base = parts.pop() ?? "";
  const prefix = text.slice(0, 7);
  const remain = Math.max(0, max - (prefix.length + 3));
  const suffix = base.length > remain ? base.slice(-remain) : base;
  return `${prefix}...${suffix}`;
}

/** A duration as `1h 2m` / `2m 3s` / `5s`. */
export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** An age as `5s ago` / `3m ago` / `2h ago`. */
export function formatRelativeTime(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s ago`;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

/** How long ago a heartbeat arrived. */
export function heartbeatAge(lastHeartbeat: number | null, nowMs: number): string {
  if (lastHeartbeat === null) return "Never";
  const diff = nowMs - lastHeartbeat;
  if (diff < 1000) return "Just now";
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
  return `${Math.floor(diff / 60000)}m ago`;
}

/** Local wall-clock time as `HH:MM:SS`. */
export function clock(epochMs: number): string {
  const date = new Date(epochMs);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
