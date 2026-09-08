import { useLayoutEffect, useRef } from "react";
import { brokerManagerGet } from "@ndmspc/ndmvr";
import { map } from 'rxjs/operators';
import { wsAuthManager } from "../lib/wsAuthManager";
import type { WsAuthState } from "../lib/wsAuthManager";

const defaultCallback = (_data: unknown) => {};

interface UseNdmspcWebsocketOptions {
  onConnectionEstablished?: () => void;
  onConnectionFailed?: (error: any) => void;
  onConnectionClosed?: () => void;
  /** ws url this hook manages; filters broker events to that url. */
  wsUrl?: string;
}

const useNdmspcWebsocket = (
  callback: ((data: any) => void) | null = null,
  extra: any = null,
  options: UseNdmspcWebsocketOptions = {}
) => {
  const callbackRef = useRef(callback);
  const { onConnectionEstablished, onConnectionFailed, onConnectionClosed, wsUrl } = options;

  // Keep callback ref up to date
  useLayoutEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useLayoutEffect(() => {
    let isComponentMounted = true;

    try {
      const subject = brokerManagerGet().getSubject();

      // Subscribe to the auth manager so "ready" (authenticated or anonymous)
      // drives the connection-established callbacks, not the raw socket open.
      let lastReportedPhase = wsUrl ? wsAuthManager.getState(wsUrl).phase : "idle";
      // If the url is already ready when we (re-)subscribe (e.g. switching
      // servers), report it immediately so the UI reflects the live state.
      if (wsUrl && lastReportedPhase === "ready") {
        onConnectionEstablished?.();
      }
      const unsubscribeAuth = wsUrl
        ? wsAuthManager.subscribe((state: WsAuthState, url: string) => {
            if (!isComponentMounted) return;
            if (url !== wsUrl) return;
            if (state.phase === lastReportedPhase) return;
            lastReportedPhase = state.phase;
            if (state.phase === "ready") {
              onConnectionEstablished?.();
            } else if (state.phase === "auth_error") {
              onConnectionFailed?.(state.error ?? { code: "authentication_failed", message: "Authentication failed", retryable: false });
            } else if (state.phase === "idle") {
              onConnectionClosed?.();
            }
          })
        : () => {};

      const sub = subject
        .pipe(map((data) => {
          return [data, extra];
        }))
        .subscribe({
          next: (processedData: any) => {
            if (!isComponentMounted) return;

            const [data] = processedData;

            // Check if this is a broker connection event
            try {
              const parsed = JSON.parse(data);
              if (parsed._brokerEvent) {
                const eventUrl = parsed.url;
                if (wsUrl && eventUrl && eventUrl !== wsUrl) {
                  return; // Event for a different broker url
                }
                // Connection events are owned by wsAuthManager when a url is
                // managed; here we only report raw failures/closes that the
                // auth manager does not translate into "ready".
                if (!wsUrl) {
                  // Legacy unmanaged mode: behave as before.
                  switch (parsed.type) {
                    case 'connected':
                      onConnectionEstablished?.();
                      break;
                    case 'error':
                      onConnectionFailed?.(parsed);
                      break;
                    case 'closed':
                      onConnectionClosed?.();
                      break;
                  }
                }
                // Don't pass broker events to regular callback
                return;
              }
            } catch (e) {
              // Not JSON or not a broker event, continue processing
            }

            // Pass regular messages to callback
            if (callbackRef.current) {
              callbackRef.current(processedData);
            } else {
              defaultCallback(processedData);
            }
          },
          error: (error: any) => {
            console.error("WebSocket subscription error:", error);
            if (isComponentMounted) {
              onConnectionFailed?.(error);
            }
          },
          complete: () => {
            if (isComponentMounted) {
              onConnectionClosed?.();
            }
          }
        });

      return () => {
        isComponentMounted = false;
        sub.unsubscribe();
        unsubscribeAuth();
      };
    } catch (error) {
      console.error("Error initializing WebSocket:", error);
      if (isComponentMounted) {
        onConnectionFailed?.(error);
      }
    }
  }, [extra, onConnectionEstablished, onConnectionFailed, onConnectionClosed, wsUrl]);

  return null;
};
export default useNdmspcWebsocket;
