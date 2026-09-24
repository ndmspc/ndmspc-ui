/**
 * NDMSPC UI — room router service.
 *
 * A framework-agnostic snapshot store (`getState` / `subscribe`) driving the same
 * lifecycle as `ndmspc-room-tui`'s worker: it polls `room_list` on an interval,
 * runs one mutating action at a time, keeps the last known list when the router
 * is briefly unreachable, and announces a failed creation once. React binds to it
 * through `useNdmspcRooms`.
 */
import { NdmspcRoomClient, NdmspcRoomError } from "./NdmspcRoomClient";
import type {
  NdmspcRoomBackup,
  NdmspcRoomInfo,
  NdmspcRoomRestoreResult,
  NdmspcRoomServiceOptions,
  NdmspcRoomStateSnapshot,
  NdmspcRoomViewer,
} from "./types";

/** Seconds between automatic refreshes, as `ndmspc-room-tui` defaults to. */
const DEFAULT_REFRESH_SECONDS = 5;

/** Shown until the first refresh answers; dropped once the router is reached. */
const CONNECTING_MESSAGE = "connecting to the room router…";

const INITIAL_STATE: NdmspcRoomStateSnapshot = Object.freeze({
  rooms: [],
  ttl: 0,
  connected: false,
  busy: false,
  busyLabel: "",
  paused: false,
  message: "",
  error: "",
  detailRoom: "",
  detail: null,
  session: null,
  capacity: undefined,
  capacityError: "",
  lastUpdated: "",
});

export class NdmspcRoomService {
  private readonly client: NdmspcRoomClient;
  private readonly refreshSeconds: number;
  private authHeadersProvider: (() => Record<string, string>) | undefined;
  private onAuthError: () => void;
  /**
   * Who is looking: the identity room requests carry, and whether they may see every room only their
   * own. The router enforces this (it is the one that knows a verified identity); this is what the
   * view sends and what it filters with, so it can only ever agree with the router or be stricter.
   */
  private viewer: NdmspcRoomViewer = { owner: "", admin: false };
  private snapshot: NdmspcRoomStateSnapshot = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private busy = false;
  private listing = false;
  /**
   * Rooms this session asked to create, and whether a failure was announced for
   * them: a creation can fail long after `room_open` answered, and the row alone
   * is easy to miss.
   */
  private readonly asked = new Map<string, boolean>();

  constructor(options: NdmspcRoomServiceOptions) {
    this.refreshSeconds = options.refreshSeconds ?? DEFAULT_REFRESH_SECONDS;
    this.authHeadersProvider = options.getAuthHeaders;
    this.onAuthError = options.onAuthError ?? (() => {});
    // The provider is read at request time, so `setAuthHeadersProvider` can swap
    // it (a token refresh) without rebuilding the client.
    this.client = new NdmspcRoomClient({
      baseUrl: options.baseUrl,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
      credentials: options.credentials,
      getAuthHeaders: () => this.authHeadersProvider?.() ?? {},
      // Who we are travels with every request, admins included: a room created here is then named
      // after whoever created it and reports them as its owner, rather than belonging to nobody -
      // and a router that verifies identities ignores an assertion it did not need anyway.
      getOwner: () => this.viewer.owner,
      // Both names when the view has both, so an admin list written in emails recognises it.
      getOwnerEmail: () => this.viewer.email ?? "",
    });
  }

  /** Replaces who is looking, e.g. when the signed-in user changes. */
  setViewer = (viewer: NdmspcRoomViewer | undefined): void => {
    this.viewer = viewer ?? { owner: "", admin: false };
  };

  /** Replaces the auth-header provider, e.g. when the auth state changes. */
  setAuthHeadersProvider = (provider: (() => Record<string, string>) | undefined): void => {
    this.authHeadersProvider = provider;
  };

  /** Replaces the handler called when a request is rejected for authentication. */
  setAuthErrorHandler = (handler: (() => void) | undefined): void => {
    this.onAuthError = handler ?? (() => {});
  };

  /** The MCP endpoint in use (for display). */
  get url(): string {
    return this.client.url;
  }

  /** Automatic refresh interval in seconds (`0` = manual only). */
  get refreshIntervalSeconds(): number {
    return this.refreshSeconds;
  }

  /** Stable snapshot for `useSyncExternalStore` and manual subscription. */
  getState = (): NdmspcRoomStateSnapshot => this.snapshot;

  /** Subscribes to state changes; returns an unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Loads the room list and starts the automatic refresh. */
  start = (): void => {
    if (this.running) return;
    this.running = true;
    this.setState({ message: CONNECTING_MESSAGE });
    void this.loadList();
    this.schedule();
  };

  /** Stops the automatic refresh. */
  stop = (): void => {
    this.running = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  };

  /** Stops the refresh and drops all listeners. */
  dispose = (): void => {
    this.stop();
    this.listeners.clear();
  };

  /** Pauses the automatic refresh (manual actions keep working). */
  pause = (): void => {
    this.setState({ paused: true, message: "automatic refresh paused" });
  };

  /** Resumes the automatic refresh and refreshes immediately. */
  resume = (): void => {
    this.setState({ paused: false, message: "automatic refresh resumed" });
    void this.loadList();
  };

  /** Refreshes the room list now. */
  refresh = async (): Promise<void> => {
    await this.loadList();
  };

  /**
   * Reads the cluster's capacity: what it has, what the rooms cost, and what is left.
   *
   * Deliberately not part of the list's refresh - it reads every node and every pod - so the view
   * asks for it while its capacity panel is open and stops when it closes. It never sets `busy`: a
   * figure that refreshes quietly in the background must not disable the toolbar.
   */
  refreshCapacity = async (): Promise<void> => {
    try {
      const capacity = await this.client.capacity();
      this.setState({ capacity, capacityError: "" });
    } catch (error) {
      // The panel says why rather than showing a figure it can no longer vouch for.
      this.setState({ capacity: undefined, capacityError: messageOf(error) });
    }
  };

  /**
   * Ensures a room exists (created in the background, as the TUI does).
   *
   * `profile` picks one of the deployment's pod sizes; leaving it out keeps the one the room
   * already has, and gives a room that has none the deployment's default.
   */
  open = async (room: string, profile?: string): Promise<void> => {
    if (this.refuseWhileBusy()) return;
    this.asked.set(room, false);
    await this.run(`creating ${room}`, async () => {
      const result = await this.client.open(room, { wait: false, profile });
      // The router names a room after whoever creates it, so what it answers with is the id worth
      // following - including the entry that announces a creation that failed later on.
      const id = result.room === "" ? room : result.room;
      if (id !== room) {
        this.asked.delete(room);
        this.asked.set(id, false);
      }
      const state = result.state ?? "";
      this.setState({
        error: "",
        message:
          state === "preparing"
            ? `preparing ${id}`
            : result.created === false
              ? `${id} was already there`
              : `created ${id}${result.url ? `  ${result.url}` : ""}`,
      });
    });
  };

  /** Reads one room's status into the detail pane. */
  status = async (room: string): Promise<void> => {
    if (this.refuseWhileBusy()) return;
    await this.run(`reading ${room}`, async () => {
      const detail = await this.client.status(room);
      const state = detail.state ?? (detail.ready === true ? "ready" : "not ready");
      // The session a backup would store for this room: reading a room's state is exactly when a
      // client wants to see what it would be restored from. A failure leaves it `undefined`, which
      // the pane tells apart from "nothing stored"; it must not cost the status we already have.
      let session: unknown;
      try {
        session = await this.client.session(room);
      } catch {
        session = undefined;
      }
      this.setState({
        error: "",
        detailRoom: room,
        detail,
        session,
        sessionRoom: room,
        message: `status for ${room} - ${state}`,
      });
    });
  };

  /**
   * Reads the session a room would be restored from: what a backup would store for it.
   *
   * Kept apart from {@link status} because a view calls it with every list refresh, so the pane shows
   * a room's state as soon as the room is selected (and keeps up with it afterwards) rather than
   * waiting for someone to press refresh. It never sets `busy`, for the same reason.
   */
  readSession = async (room: string): Promise<void> => {
    try {
      const session = await this.client.session(room);
      this.setState({ session, sessionRoom: room });
    } catch {
      // Read but unknown: the pane says so rather than claiming the room has stored nothing.
      this.setState({ session: undefined, sessionRoom: room });
    }
  };

  /** Deletes a room. */
  close = async (room: string): Promise<void> => {
    if (this.refuseWhileBusy()) return;
    await this.run(`deleting ${room}`, async () => {
      await this.client.close(room);
      const patch: Partial<NdmspcRoomStateSnapshot> = { error: "", message: `deleted ${room}` };
      if (this.snapshot.detailRoom === room) {
        patch.detailRoom = "";
        patch.detail = null;
      }
      this.setState(patch);
    });
  };

  /** Exports every room and its session; returns the document to save (or `null` on failure). */
  backup = async (): Promise<NdmspcRoomBackup | null> => {
    if (this.refuseWhileBusy()) return null;
    let document: NdmspcRoomBackup | null = null;
    await this.run("exporting rooms", async () => {
      document = await this.client.backup();
      this.setState({ error: "", message: `exported ${document.rooms.length} room(s)` });
    });
    return document;
  };

  /**
   * Ensures and replays every room in a backup document; returns the outcome (or `null`).
   *
   * `replace` deletes the rooms it names that the router already tracks before restoring them, so the
   * document's session is what they come back holding; without it a room that is already in use is
   * left alone (`session: "live"`) and a restore over it changes nothing.
   */
  restore = async (
    document: NdmspcRoomBackup,
    options: { replace?: boolean } = {},
  ): Promise<NdmspcRoomRestoreResult | null> => {
    if (this.refuseWhileBusy()) return null;
    let result: NdmspcRoomRestoreResult | null = null;
    await this.run(options.replace === true ? "replacing rooms" : "restoring rooms", async () => {
      result = await this.client.restore(document, options);
      this.setState({
        error: "",
        message: `restored ${result.restored.length} room(s), ${result.failed.length} failed`,
      });
    });
    return result;
  };

  private refuseWhileBusy(): boolean {
    if (!this.busy) return false;
    this.setState({ message: `still running: ${this.snapshot.busyLabel}` });
    return true;
  }

  private async run(label: string, action: () => Promise<void>): Promise<void> {
    this.busy = true;
    this.setState({ busy: true, busyLabel: label });
    try {
      await action();
    } catch (error) {
      this.handleError(error);
    } finally {
      this.busy = false;
      this.setState({ busy: false });
      await this.loadList();
    }
  }

  private async loadList(): Promise<void> {
    if (this.listing) return;
    this.listing = true;
    try {
      const list = await this.client.list();
      // Drop the "connecting" placeholder once the router answered; every other
      // message is a deliberate action result and is kept.
      let message = this.snapshot.message === CONNECTING_MESSAGE ? "" : this.snapshot.message;
      for (const room of list.rooms) {
        const announced = this.asked.get(room.room);
        if (announced === undefined || announced) continue;
        if (room.state === "ready") {
          this.asked.delete(room.room);
          continue;
        }
        if (room.state !== "failed") continue;
        message = `cannot create ${room.room}: ${
          room.error === "" ? "no reason reported" : room.error
        }`;
        this.asked.set(room.room, true);
      }
      this.setState({
        rooms: this.visibleRooms(list.rooms),
        ttl: list.ttl,
        admin: list.admin,
        // What a room can be created as: the view offers these when it creates one, and shows none
        // when the deployment defines no profiles.
        profiles: list.profiles,
        defaultProfile: list.defaultProfile,
        connected: true,
        error: "",
        message,
        lastUpdated: clockNow(),
      });
    } catch (error) {
      this.handleError(error);
    } finally {
      this.listing = false;
    }
  }

  /**
   * The rooms this viewer may see.
   *
   * The router is what enforces this, so this only matters where it could not tell who was asking:
   * the same rule, applied to what came back, so a viewer never sees someone else's room by accident
   * - and a room with no owner belongs to nobody, so only an admin (or a viewer that says nothing
   * about itself) is shown it.
   */
  private visibleRooms(rooms: NdmspcRoomInfo[]): NdmspcRoomInfo[] {
    const { owner, admin } = this.viewer;
    // An admin - as the router sees it, or as this view was configured - is shown everything.
    if (admin || this.snapshot.admin === true || owner === "") return rooms;
    const wanted = owner.toLowerCase();
    return rooms.filter((room) => (room.owner ?? "").toLowerCase() === wanted);
  }

  private handleError(error: unknown): void {
    if (error instanceof NdmspcRoomError && error.isAuthError) this.onAuthError();
    // Keep the last known list on screen: a briefly unreachable router should not
    // wipe what the user was looking at.
    this.setState({ error: messageOf(error), connected: false });
  }

  private schedule(): void {
    if (!this.running || this.refreshSeconds <= 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, this.refreshSeconds * 1000);
  }

  private async tick(): Promise<void> {
    if (this.running && !this.snapshot.paused && !this.busy) {
      await this.loadList();
    }
    this.schedule();
  }

  private setState(patch: Partial<NdmspcRoomStateSnapshot>): void {
    this.snapshot = Object.freeze({ ...this.snapshot, ...patch });
    for (const listener of this.listeners) listener();
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/** Local wall-clock time as HH:MM:SS. */
function clockNow(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}
