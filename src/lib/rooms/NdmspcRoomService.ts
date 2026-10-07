/**
 * NDMSPC UI — room router service.
 *
 * A framework-agnostic snapshot store (`getState` / `subscribe`) driving the same
 * lifecycle as `ndmspc-room-tui`'s worker: the list arrives over the router's websocket while it is
 * up (the router pushes it to a socket that asked for it) and on an interval as the fallback, one
 * mutating action runs at a time, the last known list is kept when the router is briefly
 * unreachable, and a failed creation is announced once. React binds to it through `useNdmspcRooms`.
 */
import { NdmspcWsClient } from "../room/NdmspcWsClient";
import { NdmspcRoomClient, NdmspcRoomError } from "./NdmspcRoomClient";
import type {
  NdmspcRoomBackup,
  NdmspcRoomConfig,
  NdmspcRoomImportResult,
  NdmspcRoomInfo,
  NdmspcRoomRestoreResult,
  NdmspcRoomServiceOptions,
  NdmspcRoomStateSnapshot,
  NdmspcRoomVersion,
  NdmspcRoomViewer,
} from "./types";

/** Seconds between automatic refreshes, as `ndmspc-room-tui` defaults to. */
const DEFAULT_REFRESH_SECONDS = 5;

/** Shown until the first refresh answers; dropped once the router is reached. */
const CONNECTING_MESSAGE = "connecting to the room router…";

/**
 * The room somebody most recently went into, and when — at module scope, on purpose.
 *
 * A view mounts its own service (`useNdmspcRooms`), so anything kept on the instance is gone exactly
 * when it is needed: entering a room unmounts the rooms view, and coming back mounts a new service.
 * Which room somebody just went into is not the service's to own, so it lives here, where the views
 * that come and go can all read it. A new service starts with it (see INITIAL_STATE), and a view
 * stops honouring it once the router reports a pod for that room or a minute has passed (see the
 * `usedRooms` helper in NdmspcRooms).
 */
let justUsedRoom: { room: string; at: number } | null = null;

const INITIAL_STATE: NdmspcRoomStateSnapshot = Object.freeze({
  rooms: [],
  ttl: 0,
  connected: false,
  watching: false,
  justUsed: justUsedRoom,
  busy: false,
  busyLabel: "",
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
  private tokenProvider: (() => string | null) | undefined;
  private onAuthError: () => void;
  /**
   * Who is looking: the identity room requests carry, and whether they may see every room only their
   * own. The router enforces this (it is the one that knows a verified identity); this is what the
   * view sends and what it filters with, so it can only ever agree with the router or be stricter.
   */
  private viewer: NdmspcRoomViewer = { owner: "", admin: false };
  // `justUsed` is read now rather than taken from the frozen INITIAL_STATE: a view that comes back
  // mounts a new service, and the room somebody went into has to be there when it does (see
  // justUsedRoom).
  private snapshot: NdmspcRoomStateSnapshot = { ...INITIAL_STATE, justUsed: justUsedRoom };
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
  /**
   * The watcher over the router's websocket, when there is one: the router pushes the list to a
   * socket that asked for it (see PublishRooms in the router), which is what keeps this view current
   * between interval refreshes - and, where the interval is turned off, is all there is.
   */
  private watcher: NdmspcWsClient | null = null;
  /** Whether the current connection has subscribed; cleared when it drops, so it resubscribes. */
  private watching = false;
  /** The document listener that reads the list again when this view is shown (see below). */
  private visibilityHandler: (() => void) | null = null;

  constructor(options: NdmspcRoomServiceOptions) {
    this.refreshSeconds = options.refreshSeconds ?? DEFAULT_REFRESH_SECONDS;
    this.authHeadersProvider = options.getAuthHeaders;
    this.tokenProvider = options.getToken;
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

  /** Loads the room list, opens the watcher and starts the automatic refresh. */
  start = (): void => {
    if (this.running) return;
    this.running = true;
    this.setState({ message: CONNECTING_MESSAGE });
    this.startWatcher();
    this.startVisibilityWatch();
    void this.loadList();
    this.schedule();
  };

  /** Stops the automatic refresh and closes the watcher. */
  stop = (): void => {
    this.running = false;
    this.stopVisibilityWatch();
    this.stopWatcher();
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

  /** Refreshes the room list now. */
  refresh = async (): Promise<void> => {
    await this.loadList();
  };

  /**
   * Remembers that somebody has just gone into a room.
   *
   * Called when a view enters one, which opens it: the room is in use from then on, and a row only
   * learns about pods from the router - seconds behind. It is remembered at module scope rather than
   * on this service, because entering a room unmounts the view that owns it and coming back mounts a
   * new one; a marker that lived here would be gone by the time the table is looked at again, which
   * is exactly when the room would read as idle. A view stops honouring it once the router reports a
   * pod for that room, or after a minute (see `usedRooms`).
   */
  markUsed = (room: string): void => {
    if (room === "") return;
    justUsedRoom = { room, at: Date.now() };
    this.setState({ justUsed: justUsedRoom });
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
   *
   * @returns The id the room is known by, so a view can select the row it is about to appear as. The
   *          router names a room after whoever creates it, so this is the router's id rather than the
   *          one the call named (`alice-mine` for the room `alice` asked to be `mine`); empty when the
   *          call was refused because another action is in flight.
   */
  open = async (room: string, profile?: string): Promise<string> => {
    if (this.refuseWhileBusy()) return "";
    this.asked.set(room, false);
    // What the room turned out to be called: the id this call named, until the router answers with
    // the one it used.
    let id = room;
    await this.run(`creating ${room}`, async () => {
      const result = await this.client.open(room, { wait: false, profile });
      // The router names a room after whoever creates it, so what it answers with is the id worth
      // following - including the entry that announces a creation that failed later on.
      id = result.room === "" ? room : result.room;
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
    return id;
  };

  /**
   * Rolls a room onto a chosen image tag or a full image reference: a newer one to upgrade, an older
   * one to revert.
   *
   * `target.tag` is one the deployment offers (the snapshot's `imageTags`); `target.image` is a full
   * reference the room has run before (an entry of {@link versions}) and wins over the tag. Without
   * either the router rolls onto the deployment's current tag. The router refuses a room somebody is in
   * with `code: "in_use"` unless `force` is set - rolling replaces the room's revision under whoever is
   * in it, so a view asks for confirmation and calls again with `force`. The result carries that code so
   * the view can tell a refusal it may override from a failure it cannot.
   */
  upgrade = async (
    room: string,
    target: { tag?: string; image?: string } = {},
    options: { force?: boolean } = {},
  ): Promise<{ ok: boolean; code: string; error: string }> => {
    if (this.refuseWhileBusy()) return { ok: false, code: "", error: this.snapshot.message };
    const wanted = target.image ?? target.tag ?? "";
    const failure = await this.run(`updating ${room}`, async () => {
      const result = await this.client.upgrade(room, {
        tag: target.tag,
        image: target.image,
        force: options.force,
      });
      const state = result.state ?? "";
      this.setState({
        error: "",
        message:
          state === "preparing"
            ? `updating ${room}${wanted !== "" ? ` to ${result.imageTag ?? wanted}` : ""}`
            : `${room} is on ${result.imageTag ?? (wanted !== "" ? wanted : "the current image")}`,
      });
    });
    if (failure instanceof NdmspcRoomError) {
      return { ok: false, code: failure.code, error: failure.message };
    }
    return { ok: true, code: "", error: "" };
  };

  /**
   * The images a room has actually run (its Knative revisions), newest first - the rollback list the
   * update dialog offers. Read on demand, so a view that never opens the dialog costs nothing.
   */
  versions = async (room: string): Promise<NdmspcRoomVersion[]> => {
    const detail = await this.client.status(room);
    return detail.versions ?? [];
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

  /**
   * Exports one room's configuration - the file, the steps, the size, the view - or `null` on failure.
   *
   * It is what somebody hands to somebody else: there is nothing in it about the room it came from, so
   * whoever imports it gets a room of their own holding that work.
   */
  exportRoom = async (room: string): Promise<NdmspcRoomConfig | null> => {
    if (this.refuseWhileBusy()) return null;
    let config: NdmspcRoomConfig | null = null;
    await this.run(`exporting ${room}`, async () => {
      config = await this.client.config(room);
      this.setState({ error: "", message: `exported the configuration of ${room}` });
    });
    return config;
  };

  /**
   * Puts a configuration into a room; returns the outcome (or `null` on failure).
   *
   * All or nothing, unlike a restore: the room is deleted if the router tracks it and created again
   * carrying the configuration, so what comes back is the configuration and nothing of the one that
   * was there. A room the router does not track is simply created.
   */
  importRoom = async (
    room: string,
    config: NdmspcRoomConfig | NdmspcRoomBackup | Record<string, unknown>,
    profile?: string,
  ): Promise<NdmspcRoomImportResult | null> => {
    if (this.refuseWhileBusy()) return null;
    let result: NdmspcRoomImportResult | null = null;
    await this.run(`importing into ${room}`, async () => {
      result = await this.client.importRoom(room, config, profile);
      this.setState({ error: "", message: `imported into ${room}` });
    });
    return result;
  };

  private refuseWhileBusy(): boolean {
    if (!this.busy) return false;
    this.setState({ message: `still running: ${this.snapshot.busyLabel}` });
    return true;
  }

  private async run(label: string, action: () => Promise<void>): Promise<unknown> {
    this.busy = true;
    this.setState({ busy: true, busyLabel: label });
    let failure: unknown = null;
    try {
      await action();
    } catch (error) {
      failure = error;
      this.handleError(error);
    } finally {
      this.busy = false;
      this.setState({ busy: false });
      await this.loadList();
    }
    return failure;
  }

  private async loadList(): Promise<void> {
    if (this.listing) return;
    this.listing = true;
    try {
      const list = await this.client.list();
      // Drop the "connecting" placeholder once the router answered; every other
      // message is a deliberate action result and is kept.
      const message =
        this.snapshot.message === CONNECTING_MESSAGE
          ? this.announceFailures(list.rooms)
          : this.snapshot.message;
      this.setState({
        rooms: this.visibleRooms(list.rooms),
        ttl: list.ttl,
        admin: list.admin,
        // What a room can be created as: the view offers these when it creates one, and shows none
        // when the deployment defines no profiles.
        profiles: list.profiles,
        defaultProfile: list.defaultProfile,
        // The tags a room may be rolled onto, and the deployment's current one: what the update dialog
        // offers, and what a view compares each room's own tag against.
        imageTags: list.imageTags,
        currentTag: list.currentTag,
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
   * Opens the watcher: the router's websocket, asked for the rooms list.
   *
   * Asking for the list over a socket is what subscribes it (see NRoomRouter's HandleList), and the
   * router then pushes the list to it whenever it changes - so the view keeps up without polling.
   * Nothing is opened when the deployment's endpoint cannot say where its websocket is; the interval
   * is then the only source, exactly as before.
   */
  private startWatcher(): void {
    if (this.watcher !== null) return;
    const wsUrl = roomsWatchUrl(this.client.url);
    if (wsUrl === "") return;

    this.watcher = new NdmspcWsClient({
      wsUrl,
      getToken: () => this.tokenProvider?.() ?? null,
      handlers: [
        {
          name: "rooms-watch",
          match: (frame) => frame.event === "rooms",
          handle: (frame) => this.applyPushed(frame.payload),
        },
      ],
    });
    // A connection that comes up (again) has to subscribe again; one that drops forgets it did.
    this.watcher.subscribe(() => {
      const phase = this.watcher?.getState().phase;
      if (phase === "ready") this.subscribeWatch();
      else {
        this.watching = false;
        this.setState({ watching: false });
      }
    });
    this.watcher.connect();
  }

  /** Closes the watcher (the interval, if any, carries on). */
  private stopWatcher(): void {
    this.watching = false;
    this.setState({ watching: false });
    const watcher = this.watcher;
    this.watcher = null;
    watcher?.dispose();
  }

  /**
   * Reads the list again when this view is shown, if the socket is not carrying it.
   *
   * A view that was put away - a tab in the background, a browser that kept it in its back/forward
   * cache, someone who walked into a room and back out - comes back with whatever it last read, and
   * the socket it was holding is either gone or still reconnecting. Waiting for one of those means
   * the first thing anybody sees when they come back is old (a room they were just in reading idle,
   * say). Asking costs nothing while the view is visible, which is why it only happens on the way
   * back.
   */
  private startVisibilityWatch(): void {
    if (typeof document === "undefined" || this.visibilityHandler !== null) return;
    this.visibilityHandler = () => {
      if (document.visibilityState !== "visible") return;
      if (this.snapshot.watching) return; // the router is pushing; there is nothing to ask for
      void this.loadList();
    };
    document.addEventListener("visibilitychange", this.visibilityHandler);
  }

  private stopVisibilityWatch(): void {
    if (this.visibilityHandler === null) return;
    document.removeEventListener("visibilitychange", this.visibilityHandler);
    this.visibilityHandler = null;
  }

  /** Asks the router to keep this socket's list up to date, as this viewer. */
  private subscribeWatch(): void {
    const watcher = this.watcher;
    if (watcher === null || this.watching) return;
    this.watching = true;
    this.setState({ watching: true });
    void watcher
      // The identity is asserted here the way it is on an HTTP request, so a deployment with no
      // login is shown its own rooms rather than everybody's.
      .request({
        method: "GET",
        path: "room/list",
        payload: { owner: this.viewer.owner, owner_email: this.viewer.email ?? "" },
      })
      .then((reply) => {
        const envelope = reply.payload as { payload?: unknown } | null;
        this.applyPushed(envelope === null ? undefined : envelope.payload);
      })
      .catch(() => {
        this.watching = false; // a later phase change subscribes again
        this.setState({ watching: false });
      });
  }

  /**
   * Applies a list the router pushed (or answered the subscription with), exactly as a poll's answer
   * is applied - so a watched view and a polled one cannot differ.
   */
  private applyPushed(payload: unknown): void {
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return;
    // Read by the same parser a poll's answer goes through, so a field the router leaves out
    // when it is empty cannot mean one thing here and another there.
    const list = this.client.roomList(payload as Record<string, unknown>);
    const rooms = list.rooms;
    this.setState({
      rooms: this.visibleRooms(rooms),
      ttl: list.ttl,
      admin: typeof list.admin === "boolean" ? list.admin : this.snapshot.admin,
      profiles: list.profiles ?? this.snapshot.profiles,
      defaultProfile: list.defaultProfile ?? this.snapshot.defaultProfile,
      imageTags: list.imageTags ?? this.snapshot.imageTags,
      currentTag: list.currentTag ?? this.snapshot.currentTag,
      connected: true,
      error: "",
      message: this.announceFailures(rooms),
      // `lastUpdated` is deliberately left where it was. It is the *interval*'s heartbeat, and the
      // view reads the selected room's session every time it moves (see useNdmspcRooms) - a push
      // every couple of seconds would turn that into a session read every couple of seconds, and
      // the router - one request at a time - would spend itself serving those instead of the rooms.
    });
  }

  /**
   * The message a list implies: a creation this session asked for that failed is announced once, and
   * one that came up is forgotten.
   */
  private announceFailures(rooms: NdmspcRoomInfo[]): string {
    let message = this.snapshot.message === CONNECTING_MESSAGE ? "" : this.snapshot.message;
    for (const room of rooms) {
      const announced = this.asked.get(room.room);
      if (announced === undefined || announced) continue;
      if (room.state === "ready") {
        this.asked.delete(room.room);
        continue;
      }
      if (room.state !== "failed") continue;
      message = `cannot create ${room.room}: ${room.error === "" ? "no reason reported" : room.error}`;
      this.asked.set(room.room, true);
    }
    return message;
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
    // While the router is pushing this list over the websocket there is nothing to poll - and
    // nothing to ask the router for at all, so a watched view costs the router no requests. This
    // interval is the fallback under the push, for the socket being down: it is what carries a view
    // through a lost connection until the watcher is back (it reconnects on its own).
    //
    // What decides is the same flag the view is shown (`watching`): a view that says "live" is one
    // that is not polling, and one that says "polling" says it because the socket is not there.
    if (this.running && !this.busy && !this.snapshot.watching) {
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

/**
 * The router's rooms-websocket URL from the MCP endpoint this service talks to, or "" when that
 * endpoint says nothing about where its server is (a relative one, as a same-origin deployment uses).
 *
 * A watcher asks for the rooms list by opening this socket and calling `room/list` over it; the router
 * pushes the list to it from then on (see NRoomRouter).
 */
function roomsWatchUrl(mcpUrl: string): string {
  const base = mcpUrl.replace(/\/api\/mcp\/?$/i, "").replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) return "";
  const ws = base.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
  return `${ws}/ws/root.websocket?rooms=1`;
}

/** Local wall-clock time as HH:MM:SS. */
function clockNow(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}
