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

/** What a notice offers besides being read — one button, and what pressing it does. */
export interface NdmspcNoticeAction {
  /** What the button reads as (`Open in NGNT explorer`). */
  label: string;
  /** What pressing it does. */
  onClick: () => void;
}

/** A toast to show. */
export interface NdmspcNotice {
  title: string;
  /** Optional second line — the reason a run failed, say, or the file a run wrote. */
  description?: string;
  level?: NdmspcNoticeLevel;
  /**
   * Something to do about the notice, when there is: a run that wrote a file to open elsewhere offers
   * the step that opens it here, rather than taking the user somewhere unasked.
   */
  action?: NdmspcNoticeAction;
  /** How long it stays on its own, in milliseconds; `0` waits for the user. Defaults per level. */
  timeout?: number;
}

/** The toast manager's own data: what `NdmspcNotifications` renders beyond title and description. */
interface NdmspcToastData {
  action?: NdmspcNoticeAction;
}

/** The manager `NdmspcNotifications` hands to its provider. */
export const ndmspcToasts = Toast.createToastManager<NdmspcToastData>();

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
    ...(notice.action === undefined ? {} : { data: { action: notice.action } }),
    type: level,
    // A failure is announced urgently (screen readers), the rest politely.
    priority: level === "error" ? "high" : "low",
    // A notice offering something waits to be read: a button that disappears is not an offer.
    timeout: notice.timeout ?? (notice.action === undefined ? TIMEOUT_MS[level] : 0),
  });
}
