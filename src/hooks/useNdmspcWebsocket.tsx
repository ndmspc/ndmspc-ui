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
  const connectionEstablishedRef = useRef(false);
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
            // Mark connection as established on first successful message
            if (!connectionEstablishedRef.current && isComponentMounted) {
              connectionEstablishedRef.current = true;
              onConnectionEstablished?.();
            }
            
            if (callbackRef.current) {
              callbackRef.current(processedData);
              return;
            }
            defaultCallback(processedData);
          },
          error: (error: any) => {
            console.error("WebSocket subscription error:", error);
            if (isComponentMounted) {
              connectionEstablishedRef.current = false;
              onConnectionFailed?.(error);
            }
          },
          complete: () => {
            if (isComponentMounted) {
              connectionEstablishedRef.current = false;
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
  }, []);

  return null;
};
export default useNdmspcWebsocket;
