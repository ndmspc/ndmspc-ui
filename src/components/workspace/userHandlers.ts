import { useApiStore } from '../../store/useApiStore';

const attachHandler = (painter: any, handler: any, configureMethod: string, delayMs?: number) => {
  if (!painter || !handler) {
    return;
  }

  const configure = painter[configureMethod];
  if (typeof configure !== "function") {
    return;
  }

  let hoverTimer: number | null = null;
  configure.call(painter, (args: any) => {
    // Dynamically get the current active API URL from the store
    const activeServer = useApiStore.getState().getActiveServer();
    const apiUrl = activeServer?.url || import.meta.env.VITE_NDMSPC_API_URL || "http://localhost:8080/api";

    // check if obj is TH1 and then modify args.bin by incrementing it by 1, as ROOT is 1-indexed and JS is 0-indexed
    if (args?.obj?.["_typename"]?.startsWith("TH1") && typeof args.bin === "number") {
      args.bin += 1;
    }

    // Multi-action handler support
    if (handler?.type === "multi" && Array.isArray(handler.actions)) {
      handler.actions.forEach((action: any) => {
        if (action?.type === "http") {
          const payload = {
            ...action.payload,
            args,
          };
          delete payload.args?.obj;
          if (typeof args?.cont === "number") {
            payload.entry = args.cont - 1;
          }
          const url = `${apiUrl}/${action.path}`;
          const sendRequest = () => {
            fetch(url, {
              method: action.method,
              headers: { 'Content-Type': action.contentType },
              body: JSON.stringify(payload),
            }).catch(() => {});
          };
          if (typeof delayMs === "number" && delayMs > 0) {
            if (hoverTimer) {
              window.clearTimeout(hoverTimer);
            }
            hoverTimer = window.setTimeout(sendRequest, delayMs);
            return;
          }
          sendRequest();
        } else if (action?.type === "debug") {
          // Debug action: log to console
          // Optionally include args in the log
          // eslint-disable-next-line no-console
          console.log(action.message || "Debug action triggered", args);
        }
      });
      return;
    }

    // Default: single action (legacy)
    const payload = {
      ...handler.payload,
      args,
    };
    delete payload.args?.obj;
    if (typeof args?.cont === "number") {
      payload.entry = args.cont - 1;
    }
    const url = `${apiUrl}/${handler.path}`;
    const sendRequest = () => {
      fetch(url, {
        method: handler.method,
        headers: { 'Content-Type': handler.contentType },
        body: JSON.stringify(payload),
      }).catch(() => {});
    };
    if (typeof delayMs === "number" && delayMs > 0) {
      if (hoverTimer) {
        window.clearTimeout(hoverTimer);
      }
      hoverTimer = window.setTimeout(sendRequest, delayMs);
      return;
    }
    sendRequest();
  });
};

export const attachClickHandler = (painter: any, handler: any) => {
  // If handler is an array, wrap into a multi-action handler
  if (Array.isArray(handler)) {
    attachHandler(
      painter,
      {
        type: "multi",
        actions: handler,
      },
      "configureUserClickHandler"
    );
  } else {
    attachHandler(painter, handler, "configureUserClickHandler");
  }
};

export const attachDblClickHandler = (painter: any, handler: any) => {
  attachHandler(painter, handler, "configureUserDblclickHandler");
};

export const attachHoverHandler = (painter: any, handler: any) => {
  const delayMs = typeof handler?.hoverTimeout === "number" ? handler.hoverTimeout : undefined;
  attachHandler(painter, handler, "configureUserTooltipHandler", delayMs);
};
