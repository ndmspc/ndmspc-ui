import { brokerManagerGet } from "@ndmspc/ndmvr";
import { randomUUID } from "@/lib";
import { useGeneralSettingsStore } from "@/app_old/store/useGeneralSettingsStore";
import { wsAuthManager } from "@/app_old/lib/wsAuthManager";

interface NgntReply {
  event: string;
  requestId: string | null;
  contentType: string;
  payload: unknown;
}

interface PendingRequest {
  resolve: (reply: { payload: unknown; contentType: string }) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, PendingRequest>();

let subscribed = false;

function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  brokerManagerGet()
    .getSubject()
    .subscribe((data: unknown) => {
      let parsed: NgntReply;
      try {
        parsed = JSON.parse(data as string);
      } catch {
        return;
      }
      if (parsed?.event !== "ngnt_reply" || !parsed.requestId) return;

      const entry = pending.get(parsed.requestId);
      if (!entry) return;

      clearTimeout(entry.timer);
      pending.delete(parsed.requestId);
      entry.resolve({ payload: parsed.payload, contentType: parsed.contentType });
    });
}

/** Derives the websocket URL used by NWsHandler from the REST API base URL. */
export function getWsUrl(apiUrl: string): string {
  return apiUrl.replace("/api", "/ws/root.websocket").replace("http", "ws");
}

export interface WsRequestOptions {
  method?: string;
  path: string;
  query?: string;
  payload?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface WsReply<T = unknown> {
  payload: T;
  contentType: string;
}

/**
 * Sends a request/reply message over the existing broker websocket, matching
 * NWsHandler's WS_DATA protocol (see NWsHandler.h / NWsHandler.cxx).
 */
export async function wsRequest<T = unknown>(apiUrl: string, options: WsRequestOptions): Promise<WsReply<T>> {
  const { method = "POST", path, query, payload, headers } = options;
  const timeoutMs = options.timeoutMs ?? useGeneralSettingsStore.getState().wsRequestTimeoutMs;
  const wsUrl = getWsUrl(apiUrl);

  const status = brokerManagerGet().getBrokerStatus(wsUrl);
  if (!status.exists || !status.connected) {
    throw new Error(`WebSocket not connected to ${wsUrl}`);
  }

  // Never send request/reply traffic before the server auth handshake (if any)
  // completed: an auth-enabled server closes pending sockets otherwise.
  const authState = wsAuthManager.getState(wsUrl);
  if (authState.phase === "auth_error") {
    const code = authState.error?.code ?? "authentication_required";
    const message =
      authState.error?.message ?? "WebSocket authentication failed. Please sign in and reconnect.";
    throw new Error(`${message} (${code})`);
  }
  if (authState.phase !== "ready") {
    // Socket may still be within the anonymous grace period / authenticating.
    // Manage the url (safe, idempotent) and wait briefly for readiness.
    wsAuthManager.manage(wsUrl);
    const authReady = await awaitAuthReady(wsUrl, timeoutMs);
    if (!authReady) {
      const st = wsAuthManager.getState(wsUrl);
      if (st.phase === "auth_error") {
        const message = st.error?.message ?? "WebSocket authentication failed";
        throw new Error(`${message} (${st.error?.code ?? "unknown"})`);
      }
      throw new Error(`WebSocket authentication to ${wsUrl} did not complete in time`);
    }
  }

  ensureSubscribed();

  const broker = brokerManagerGet().getBrokerByUrl(wsUrl, true);
  if (!broker) {
    throw new Error(`WebSocket broker not found for ${wsUrl}`);
  }
  const requestId = randomUUID();

  return new Promise<WsReply<T>>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error(`WebSocket request timed out: ${method} ${path}`));
    }, timeoutMs);

    pending.set(requestId, {
      resolve: (reply) => resolve(reply as WsReply<T>),
      reject,
      timer,
    });

    try {
      broker.send(JSON.stringify({ requestId, method, path, query, payload, headers }));
    } catch (err) {
      clearTimeout(timer);
      pending.delete(requestId);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/** Waits until wsAuthManager reports the url ready (or errors) for the url. */
function awaitAuthReady(wsUrl: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const state = wsAuthManager.getState(wsUrl);
    if (state.phase === "ready") {
      resolve(true);
      return;
    }
    if (state.phase === "auth_error") {
      resolve(false);
      return;
    }
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      unsubscribe();
      resolve(ok);
    };
    const unsubscribe = wsAuthManager.subscribe((nextState, changedUrl) => {
      if (changedUrl !== wsUrl) return;
      if (nextState.phase === "ready") finish(true);
      else if (nextState.phase === "auth_error") finish(false);
    });
    const timer = window.setTimeout(() => finish(false), Math.min(timeoutMs, 8_000));
  });
}

interface WsFetchInit {
  method?: string;
  headers?: Record<string, string> | Headers;
  body?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface WsFetchResponse<T = any> {
  ok: boolean;
  status: number;
  statusText: string;
  json: () => Promise<T>;
}

function normalizeHeaders(headers?: WsFetchInit["headers"]): Record<string, string> | undefined {
  if (!headers) return undefined;
  if (headers instanceof Headers) {
    const result: Record<string, string> = {};
    headers.forEach((value, key) => {
      result[key] = value;
    });
    return result;
  }
  return headers;
}

/**
 * fetch()-compatible wrapper over wsRequest, used to minimize call-site diffs
 * when migrating existing `fetch(url, init)` calls to the websocket transport.
 * @param path relative API path (and optional "?query"), not a full URL - `apiUrl` is only used to derive the ws endpoint.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function wsFetch<T = any>(
  apiUrl: string,
  path: string,
  init: WsFetchInit = {}
): Promise<WsFetchResponse<T>> {
  const [pathname, query] = path.replace(/^\//, "").split("?");

  const payload = init.body ? JSON.parse(init.body) : undefined;

  const { payload: replyPayload, contentType } = await wsRequest<T>(apiUrl, {
    method: init.method,
    path: pathname,
    query,
    payload,
    headers: normalizeHeaders(init.headers),
  });

  // NWsHandler echoes THttpCallArg::GetContentType() verbatim, which is "_404_"
  // when the underlying handler called arg->Set404() (mirrors real HTTP 404s).
  const isNotFound = contentType === "_404_";

  return {
    ok: !isNotFound,
    status: isNotFound ? 404 : 200,
    statusText: isNotFound ? "Not Found" : "OK",
    json: async () => replyPayload,
    // Included for parity with fetch's Response, unused by current call sites.
    contentType,
  } as WsFetchResponse<T> & { contentType: string };
}
