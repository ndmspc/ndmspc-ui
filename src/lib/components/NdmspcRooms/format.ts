/**
 * NDMSPC UI — formatting helpers for the room views.
 */

/**
 * Renders an epoch-seconds timestamp as a short age (`12s ago`, `3m ago`),
 * matching `ndmspc-room-tui`'s detail pane.
 */
export function formatAge(epochSeconds: number, nowMs: number): string {
  if (epochSeconds <= 0) return "never";
  const age = Math.floor(nowMs / 1000) - epochSeconds;
  if (age < 0) return "just now";
  if (age < 60) return `${age}s ago`;
  if (age < 3600) return `${Math.floor(age / 60)}m ago`;
  if (age < 86400) return `${Math.floor(age / 3600)}h ago`;
  return `${Math.floor(age / 86400)}d ago`;
}

/** Copies text to the clipboard; returns `false` when the API is unavailable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard blocked (insecure origin, no permission): report failure.
  }
  return false;
}

/** Triggers a browser download of a JSON document. */
export function downloadJson(filename: string, document: unknown): void {
  const blob = new Blob([JSON.stringify(document, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
