/** Formatting helpers for the usage statistics pane. */

/** A duration in seconds as a short human string (`45s`, `12m 30s`, `1h 05m`, `3d 2h`). */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  const value = Math.round(seconds);
  if (value < 60) return `${value}s`;
  const minutes = Math.floor(value / 60);
  if (minutes < 60) return `${minutes}m ${String(value % 60).padStart(2, "0")}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

/** A count as a whole number, or an em dash when it is not one. */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return String(Math.round(value));
}

/** `days` as a short relative label (`today`, `3d ago`). */
export function formatAge(ts: number, now = Date.now() / 1000): string {
  if (!Number.isFinite(ts) || ts <= 0) return "—";
  const seconds = Math.max(0, now - ts);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

/** Seconds since the epoch as a day label (`21 Oct`). */
export function formatDay(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return "";
  return new Date(ts * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** A series bucket's time on the x-axis: clock time for hourly buckets, date otherwise. */
export function formatBucket(ts: number, bucket: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return "";
  const date = new Date(ts * 1000);
  if (bucket <= 3600) {
    return date.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
