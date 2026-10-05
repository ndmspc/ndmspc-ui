/**
 * NDMSPC UI — global notifications.
 *
 * A single toast manager any code can post to, React or not — the room session
 * reports a run's outcome from outside the component tree. The manager is
 * module-level (Base UI's `createToastManager` is meant to be driven outside a
 * component), and `NdmspcNotifications` renders its viewport once at the app
 * root.
 */
import { Toast } from "@base-ui/react/toast";

/** How a notice reads: a finished run, a failed one, or plain information. */
export type NdmspcNoticeLevel = "success" | "error" | "info";

/** A toast to show. */
export interface NdmspcNotice {
  title: string;
  /** Optional second line — the reason a run failed, say. */
  description?: string;
  level?: NdmspcNoticeLevel;
}

/** The manager `NdmspcNotifications` hands to its provider. */
export const ndmspcToasts = Toast.createToastManager();

/** How long a notice stays on its own: failures longer, since they are worth reading. */
const TIMEOUT_MS: Record<NdmspcNoticeLevel, number> = {
  success: 4000,
  info: 4000,
  error: 8000,
};

/** Shows a toast; returns its id, for closing it early. */
export function notify(notice: NdmspcNotice): string {
  const level = notice.level ?? "info";
  return ndmspcToasts.add({
    title: notice.title,
    ...(notice.description === undefined || notice.description === ""
      ? {}
      : { description: notice.description }),
    type: level,
    // A failure is announced urgently (screen readers), the rest politely.
    priority: level === "error" ? "high" : "low",
    timeout: TIMEOUT_MS[level],
  });
}
