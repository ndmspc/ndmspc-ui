/**
 * NDMSPC UI — `NdmspcNotifications`.
 *
 * The app-wide toaster. It owns Base UI's toast provider and viewport and renders whatever the global
 * `notify()` (see `notifications/`) has posted — the room session reports a run's outcome there, so a
 * completion or failure is visible even after the blocking overlay has gone. Render it once, near the
 * root of the app.
 */
import { Toast as ToastPrimitive } from "@base-ui/react/toast";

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
      <ToastViewport className="fixed right-4 bottom-4">
        {toasts.map((toast) => (
          <Toast
            key={toast.id}
            toast={toast}
            // Anchored for a tour: a notice is what a long run leaves behind, and a card can point at it —
            // "this is the answer, and the step it offers" (`docs`: the tutorial's anchors).
            data-tour="notice"
            className={cn(
              toast.type === "error" && "border-destructive/40",
              toast.type === "success" && "border-emerald-500/40",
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
            {toast.data?.action === undefined ? null : (
              <ToastAction onClick={toast.data.action.onClick}>
                {toast.data.action.label}
              </ToastAction>
            )}
            <ToastClose />
          </Toast>
        ))}
      </ToastViewport>
    </ToastPortal>
  );
}
