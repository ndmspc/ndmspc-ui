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
    
    const payload = {
      ...handler.payload,
      args,
    };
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
  attachHandler(painter, handler, "configureUserClickHandler");
};

export const attachDblClickHandler = (painter: any, handler: any) => {
  attachHandler(painter, handler, "configureUserDblclickHandler");
};

export const attachHoverHandler = (painter: any, handler: any) => {
  const delayMs = typeof handler?.hoverTimeout === "number" ? handler.hoverTimeout : undefined;
  attachHandler(painter, handler, "configureUserTooltipHandler", delayMs);
};
