import { useLayoutEffect, useRef } from "react";
import { brokerManagerGet } from "@ndmspc/ndmvr";
import { map } from 'rxjs/operators';

const defaultCallback = (_data: unknown) => {};

interface UseNdmspcWebsocketOptions {
  onConnectionEstablished?: () => void;
  onConnectionFailed?: (error: any) => void;
  onConnectionClosed?: () => void;
}

const useNdmspcWebsocket = (
  callback: ((data: any) => void) | null = null,
  extra: any = null,
  options: UseNdmspcWebsocketOptions = {}
) => {
  const callbackRef = useRef(callback);
  const { onConnectionEstablished, onConnectionFailed, onConnectionClosed } = options;

  // Keep callback ref up to date
  useLayoutEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useLayoutEffect(() => {
    let isComponentMounted = true;
    
    try {
      const subject = brokerManagerGet().getSubject();
      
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
                // Handle broker connection events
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
      };
    } catch (error) {
      console.error("Error initializing WebSocket:", error);
      if (isComponentMounted) {
        onConnectionFailed?.(error);
      }
    }
  }, [extra, onConnectionEstablished, onConnectionFailed, onConnectionClosed]);

  return null;
};
export default useNdmspcWebsocket;
