/**
 * NDMSPC UI — MCP tools over HTTP.
 *
 * The HTTP twin of {@link NdmspcRoomSession}'s tool half: it owns an
 * {@link NdmspcMcpClient}, lists the room's tools and invokes one, and exposes
 * the same `getState()` / `subscribe()` shape so React (or anything else) reads
 * it the same way. Framework-agnostic, and reversible for React's StrictMode.
 */
import { NdmspcMcpClient } from "../mcp";
import type { NdmspcMcpClientOptions, NdmspcMcpTool } from "../mcp";
import { controlToolName } from "./control";

/** The tools known to a store. */
export interface NdmspcMcpToolsSnapshot {
  /** Tools from the last successful list. */
  tools: NdmspcMcpTool[];
  /** Whether a list is in flight. */
  toolsLoading: boolean;
  /** Last list failure; empty when none. */
  toolsError: string;
}

/** Options for {@link NdmspcMcpToolsStore}. */
export interface NdmspcMcpToolsStoreOptions {
  /** Room API base URL (e.g. `http://localhost:8080/api`) or a full `/api/mcp` URL. */
  apiUrl: string;
  /** Supplies the `Authorization` header for the MCP requests. */
  getAuthHeaders?: () => Record<string, string>;
  /** `fetch` implementation for the MCP client; defaults to the global one. */
  fetchImpl?: typeof fetch;
  /** Whether to list on `start()`. Defaults to `true`. */
  autoList?: boolean;
}

const INITIAL_STATE: NdmspcMcpToolsSnapshot = {
  tools: [],
  toolsLoading: false,
  toolsError: "",
};

export class NdmspcMcpToolsStore {
  private readonly client: NdmspcMcpClient;
  private readonly autoList: boolean;
  private started = false;
  private tools: NdmspcMcpTool[] = [];
  /** The tools already asked to be warmed, so passing over a list again sends nothing. */
  private warmed = new Set<string>();
  private toolsLoading = false;
  private toolsError = "";
  private snapshot: NdmspcMcpToolsSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(options: NdmspcMcpToolsStoreOptions) {
    const clientOptions: NdmspcMcpClientOptions = { baseUrl: options.apiUrl };
    if (options.getAuthHeaders !== undefined) {
      clientOptions.getAuthHeaders = options.getAuthHeaders;
    }
    if (options.fetchImpl !== undefined) clientOptions.fetchImpl = options.fetchImpl;
    this.client = new NdmspcMcpClient(clientOptions);
    this.autoList = options.autoList ?? true;
    this.snapshot = Object.freeze({ ...INITIAL_STATE });
  }

  /** The MCP endpoint in use (for display). */
  get url(): string {
    return this.client.url;
  }

  /** Stable snapshot for `useSyncExternalStore` and manual subscription. */
  getState = (): NdmspcMcpToolsSnapshot => this.snapshot;

  /** Subscribes to state changes; returns an unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Replaces the `Authorization` header provider, e.g. when auth changes. */
  setAuthHeadersProvider = (provider: (() => Record<string, string>) | undefined): void => {
    this.client.setAuthHeadersProvider(provider);
  };

  /** Lists the tools (when `autoList`). Idempotent, so a remount is harmless. */
  start = (): void => {
    if (this.started) return;
    this.started = true;
    if (this.autoList) void this.refresh();
  };

  /**
   * Stops the store and forgets what it listed. Reversible: a later `start()`
   * lists again (React's StrictMode mount/unmount does both).
   */
  dispose = (): void => {
    this.started = false;
    this.tools = [];
    this.warmed.clear();
    this.toolsLoading = false;
    this.toolsError = "";
    this.snapshot = Object.freeze({ ...INITIAL_STATE });
  };

  /** Lists the room's tools now. */
  refresh = async (): Promise<void> => {
    this.toolsLoading = true;
    this.rebuild();
    try {
      this.tools = await this.client.tools();
      this.toolsError = "";
    } catch (error) {
      this.toolsError = messageOf(error);
    } finally {
      this.toolsLoading = false;
      this.rebuild();
    }
  };

  /** Invokes one tool (`tools/call`); resolves with the handler's payload. */
  invoke = async (name: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    const result = await this.client.callTool(name, args);
    return result.payload;
  };

  /**
   * Asks the room to load the macro behind one tool, without running it (the HTTP twin of the
   * session's `warm`).
   *
   * Sent once per tool per store: a user passing over a list again and again must not send the same
   * request again. Best effort — a room without a warmup tool, or one that refuses, leaves the tool to
   * load on its first call.
   */
  warm = async (name: string): Promise<void> => {
    if (name === "" || this.warmed.has(name) || this.tools.length === 0) return;
    this.warmed.add(name);
    const tool = this.tools.find((candidate) => candidate.name === name);
    const action = tool?.action ?? name.replace(/_/g, "/");
    const warmup = controlToolName(this.tools, "warmup");
    try {
      await this.client.callTool(warmup, { action });
    } catch {
      this.warmed.delete(name);
    }
  };

  private rebuild(): void {
    this.snapshot = Object.freeze({
      tools: this.tools,
      toolsLoading: this.toolsLoading,
      toolsError: this.toolsError,
    });
    for (const listener of this.listeners) listener();
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}
