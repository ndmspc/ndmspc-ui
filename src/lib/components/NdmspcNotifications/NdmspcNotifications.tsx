/**
 * NDMSPC UI — `NdmspcNotifications`.
 *
 * The app-wide toaster. It owns Base UI's toast provider and viewport and renders whatever the global
 * `notify()` (see `notifications/`) has posted — the room session reports a run's outcome there, so a
 * completion or failure is visible even after the blocking overlay has gone. Render it once, near the
 * root of the app.
 */
import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { useEffect, useState } from "react";

import { ndmspcToasts } from "../../notifications";
import { cn } from "../../utils";
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "../ui/toast";

/** How long a notice keeps the arrival ring: long enough to catch the eye in a burst, short enough that
 *  the next one is what glows. */
const ARRIVAL_MS = 1400;

export default function NdmspcNotifications() {
  return (
    <ToastProvider toastManager={ndmspcToasts} limit={3}>
      <ToastList />
    </ToastProvider>
  );
}

/** Inside the provider, so it can read the toasts the manager holds. */
function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager();

  return (
    <ToastPortal>
      {/* Bottom **left**: the corner the room's own overlays leave free, and where a stack reads last-in
          at the bottom. A burst of notices is otherwise hard to follow — see the arrival ring below. */}
      <ToastViewport className="fixed bottom-4 left-4">
        {toasts.map((toast) => (
          <Notice key={toast.id} toast={toast} />
        ))}
      </ToastViewport>
    </ToastPortal>
  );
}

/** One notice: a run's outcome, or what a step offers to do about it. */
function Notice({ toast }: { toast: ToastPrimitive.Root.Props["toast"] }) {
  const action = toast.data?.action;
  const fresh = useJustArrived();
  return (
    <Toast
      toast={toast}
      // Anchored for a tour: a notice is what a long run leaves behind, and a card can point at it —
      // "this is the answer, and the step it offers" (`docs`: the tutorial's anchors).
      data-tour="notice"
      className={cn(
        toast.type === "error" && "border-destructive/40",
        toast.type === "success" && "border-emerald-500/40",
        // This one has just arrived: ring it for a moment, so several at once still say which is the
        // last rather than reading as one block of cards.
        fresh && "ndmspc-notice-arrive",
      )}
    >
      <div className="min-w-0 flex-1">
        {toast.title === undefined ? null : <ToastTitle>{toast.title}</ToastTitle>}
        {toast.description === undefined ? null : (
          <ToastDescription className="mt-1 break-all">{toast.description}</ToastDescription>
        )}
      </div>
      {/* What the notice offers to do about itself — a run that wrote a file offering the step that
          opens it. It carries its own label, so the notice layer stays ignorant of what it means. */}
      {action === undefined ? null : (
        <ToastAction
          onClick={() => {
            action.onClick();
            // Taking the offer dismisses the notice: it has said what it had to say, and what it opened
            // is on screen. Left up, the button sits over that step offering the same one again.
            ndmspcToasts.close(toast.id);
          }}
        >
          {action.label}
        </ToastAction>
      )}
      <ToastClose />
    </Toast>
  );
}

/**
 * Whether this notice has **just arrived** — true while it mounts, and for a moment after.
 *
 * A toast is mounted as it arrives, so the mount is the signal the flash needs: no bookkeeping of ids,
 * and several arriving together each light up as they land.
 */
function useJustArrived(ms = ARRIVAL_MS): boolean {
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setFresh(false), ms);
    return () => window.clearTimeout(timer);
  }, [ms]);
  return fresh;
}
