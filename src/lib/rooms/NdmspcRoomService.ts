/**
 * NDMSPC UI — room router service.
 *
 * A framework-agnostic snapshot store (`getState` / `subscribe`): the list arrives over the router's
 * websocket while it is up (the router pushes it to a socket that asked for it, and only while the view
 * is on screen) and on an interval as the fallback, which slows while the push is live. One mutating
 * action runs at a time, the last known list is kept when the router is briefly unreachable, and a
 * failed creation is announced once. React binds to it through `useNdmspcRooms`.
 */
import { showAccessDenied, USER_NOT_ALLOWED_CODE } from "../access/accessDenied";
import { NdmspcWsClient } from "../room/NdmspcWsClient";
import { NdmspcPresence } from "./NdmspcPresence";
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

/**
 * Seconds between automatic refreshes. Short enough that a room coming up shows on its own, and only
 * the default - a deployment sets `VITE_NDMSPC_ROOM_REFRESH_SECONDS`, and `0` turns it off (manual
 * only). The interval actually used is slower once nothing is happening - see `pollIntervalMs`.
 */
const DEFAULT_REFRESH_SECONDS = 2;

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

/** What deleting one room or several came to: what went, and what would not. */
export interface NdmspcRoomDeleteReport {
  deleted: string[];
  failed: { room: string; error: string }[];
}

/** What several rooms are to be changed to at once; a field that is absent is left as it is. */
export interface NdmspcRoomChange {
  /** The pod profile to resize them to. */
  profile?: string;
  /** The image tag to roll them onto. */
  tag?: string;
  /** The rooms' own answer about their image - `false` locks them to what they are rolled onto, `true`
   *  follows the deployment on the next entry. Absent leaves what each room already answered. */
  autoUpdate?: boolean;
}

/** What changing several rooms came to: what was changed, what was left alone, and what would not. */
export interface NdmspcRoomApplyReport {
  applied: string[];
  /** Rooms somebody is in, which the router refused as `in_use` because no `force` was given. */
  skipped: string[];
  failed: { room: string; error: string; code: string }[];
}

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
   * The watcher over the router's websocket, when there is one: the router pushes the list to a socket
   * that asked for it, so the view does not have to poll for freshness. Opened only while the view is
   * on screen - a socket holds a router thread for as long as it is open.
   */
  private watcher: NdmspcWsClient | null = null;
  /**
   * The topics the current socket has been told to watch, or null until it is told (and again after a
   * drop, so a new connection is told from scratch).
   *
   * This is what keeps asking from repeating: a watch request is logged, a log entry changes the
   * client's state, and the listener that got us here runs again - so what was already sent is
   * remembered and the second call does nothing.
   */
  private sentTopics: string[] | null = null;
  /**
   * The router process the last full list came from ("" when it did not name itself).
   *
   * A push socket can outlive the rollout that replaced its router: the old pod keeps serving the
   * connections it already has, and its registry can disagree with the one the polls reach. The
   * view treats the poll as the truth and ignores pushes from any other process (see `applyPushed`).
   */
  private routerInstance = "";
  /**
   * The foreign router instances whose pushes have already been ignored and reconnected away from,
   * so a socket that lands on one again cannot make the view reconnect in a loop.
   */
  private readonly foreignPushes = new Set<string>();
  /** The topics this view is showing: the rooms list, and the selected room's session. */
  private topics: string[] = ["rooms"];
  /** The document listener that reads the list again when this view is shown (see below). */
  private visibilityHandler: (() => void) | null = null;
  /** Reports this tab to the router while the view is mounted, for the usage statistics. */
  private presence: NdmspcPresence | null = null;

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

  /** Loads the list, opens the push, starts the refresh and watches for the view being shown again. */
  start = (): void => {
    if (this.running) return;
    this.running = true;
    this.setState({ message: CONNECTING_MESSAGE });
    this.startWatcher();
    this.startVisibilityWatch();
    // The page being on screen is what a UI session measures; the router writes it down.
    this.presence = new NdmspcPresence({ client: this.client });
    this.presence.start();
    void this.loadList();
    this.schedule();
  };

  /** Stops the refresh and closes the push. */
  stop = (): void => {
    this.running = false;
    this.stopWatcher();
    this.stopVisibilityWatch();
    this.clearTimer();
    this.presence?.stop();
    this.presence = null;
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
    options: { force?: boolean; wait?: boolean; autoUpdate?: boolean } = {},
  ): Promise<{ ok: boolean; code: string; error: string }> => {
    if (this.refuseWhileBusy()) return { ok: false, code: "", error: this.snapshot.message };
    const wanted = target.image ?? target.tag ?? "";
    const failure = await this.run(`updating ${room}`, async () => {
      const result = await this.client.upgrade(room, {
        tag: target.tag,
        image: target.image,
        force: options.force,
        // Waiting is what lets a caller *enter* the room on the new revision: without it the router
        // answers as soon as the roll is under way, and the old revision keeps serving until the new one
        // is ready (see the entry path in `NdmspcRooms`).
        wait: options.wait,
        // Whether the room follows the deployment from here on - the room's own answer, kept on it rather
        // than in the browser that asked (see `room/list`'s `autoUpdate`).
        autoUpdate: options.autoUpdate,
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
    await this.closeMany([room]);
  };

  /**
   * Forgets a room's stored session, so the next time it is entered it starts empty.
   *
   * The pane shows what it would have restored from, so the session is read back after the clear: the
   * empty result is the confirmation that it took.
   */
  clearSession = async (room: string): Promise<void> => {
    if (this.refuseWhileBusy()) return;
    await this.run(`clearing the session of ${room}`, async () => {
      const result = await this.client.clearSession(room);
      let session: unknown;
      try {
        session = await this.client.session(room);
      } catch {
        session = undefined;
      }
      // The router clears the stored session and asks a running room to forget its own; when that
      // second half fails it still answers success, with a warning, so the pane must say the live room
      // kept its session rather than showing the clear as complete.
      const warning = result.warning ?? "";
      this.setState({
        error: warning === "" ? "" : `The running room still holds its session (${warning})`,
        session,
        sessionRoom: room,
        message: `cleared the session of ${room}`,
      });
    });
  };

  /**
   * Deletes several rooms.
   *
   * They are closed one at a time - the router serves a single request at a time, so that is the order
   * anyway - and a room that could not be closed does not stop the rest: what happened is reported for
   * each of them, and the wait names the room it is on, so a batch of rooms does not look stuck.
   */
  closeMany = async (rooms: readonly string[]): Promise<NdmspcRoomDeleteReport> => {
    const report: NdmspcRoomDeleteReport = { deleted: [], failed: [] };
    if (rooms.length === 0 || this.refuseWhileBusy()) return report;

    await this.run(
      rooms.length === 1 ? `deleting ${rooms[0]}` : `deleting ${rooms.length} rooms`,
      async () => {
        let done = 0;
        for (const room of rooms) {
          ++done;
          this.setState({ busyLabel: `deleting ${room} (${done} of ${rooms.length})` });
          try {
            await this.client.close(room);
            report.deleted.push(room);
            // The pane cannot go on showing what was just deleted.
            if (this.snapshot.detailRoom === room) this.setState({ detailRoom: "", detail: null });
          } catch (error) {
            report.failed.push({ room, error: messageOf(error) });
          }
        }
        this.setState({
          error: "",
          message:
            report.failed.length === 0
              ? `deleted ${report.deleted.length} room(s)`
              : `deleted ${report.deleted.length} room(s); ${report.failed.length} could not be deleted`,
        });
      },
    );
    return report;
  };

  /**
   * Changes several rooms at once - their size, their image, or both.
   *
   * They are changed one at a time, for the same reason they are deleted one at a time: the router
   * serves a single request at a time, so that is the order anyway. A room that would not change does
   * not stop the rest, and what happened comes back per room: `applied`, `skipped` for one somebody is
   * in (the router refuses it as `in_use` unless `force`), or `failed` with the reason and its code.
   *
   * The size goes through `room/open`, which resizes the room and rolls it onto a new revision, and the
   * image through `room/upgrade`. A room given both is resized first, so it ends on the new size **and**
   * the new image.
   */
  applyMany = async (
    rooms: readonly string[],
    change: NdmspcRoomChange,
    options: { force?: boolean } = {},
  ): Promise<NdmspcRoomApplyReport> => {
    const report: NdmspcRoomApplyReport = { applied: [], skipped: [], failed: [] };
    const profile = change.profile ?? "";
    const tag = change.tag ?? "";
    if (rooms.length === 0 || this.refuseWhileBusy()) return report;
    // Nothing to change: not worth calling the router, and not worth a busy label either.
    if (profile === "" && tag === "") return report;

    await this.run(
      rooms.length === 1 ? `updating ${rooms[0]}` : `updating ${rooms.length} rooms`,
      async () => {
        let done = 0;
        for (const room of rooms) {
          ++done;
          this.setState({ busyLabel: `updating ${room} (${done} of ${rooms.length})` });
          try {
            // The size first, then the image: each is a roll of its own, and a room that gets both has
            // to come out on both.
            if (profile !== "") await this.client.open(room, { wait: false, profile });
            if (tag !== "") {
              await this.client.upgrade(room, {
                tag,
                force: options.force,
                autoUpdate: change.autoUpdate,
              });
            }
            report.applied.push(room);
          } catch (error) {
            const code = error instanceof NdmspcRoomError ? error.code : "";
            // A room somebody is in: left alone rather than failed - the view offered that choice
            // before anything ran, and this is only the room that woke since.
            if (code === "in_use") report.skipped.push(room);
            else report.failed.push({ room, error: messageOf(error), code });
          }
        }
        const summary = [`changed ${report.applied.length} room(s)`];
        if (report.skipped.length > 0) {
          summary.push(`${report.skipped.length} in use and left alone`);
        }
        if (report.failed.length > 0) summary.push(`${report.failed.length} could not be changed`);
        this.setState({ error: "", message: summary.join("; ") });
      },
    );
    return report;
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
      // A timer set before the action may still hold the slow floor (nothing was unsettled then):
      // start the next read from now, so a room that is being created is polled at the configured
      // rate instead of waiting out the old deadline.
      this.clearTimer();
      this.schedule();
    }
    return failure;
  }

  private async loadList(): Promise<void> {
    if (this.listing) return;
    this.listing = true;
    // Abort the request itself on timeout, not just stop waiting for it: a request left pending
    // holds a dead connection (the router rolled, a socket went away) and the next attempt would
    // queue behind it. Aborting lets the next poll start a fresh one.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIST_TIMEOUT_MS);
    try {
      // A cheap read, and the thing the whole view waits on, so it is given a short leash. A router
      // whose threads are all held refuses the connection and the client then waits for one to free
      // - which may be never - so without this the view would sit on the client's own five minutes
      // with every action queued behind it. A timeout says what happened and leaves the next tick to
      // try again.
      const list = await this.client.list(controller.signal);
      // The full list is the poll's own truth, and it names the process it came from: pushes are
      // accepted only from that process (see `applyPushed`). A router that does not name itself
      // leaves the guard off rather than freezing the view on one process.
      this.routerInstance = list.instance ?? "";
      // Drop the "connecting" placeholder once the router answered, and let a waiting the message
      // announces end with the waiting itself: a poll must clear `preparing X` the same way a push
      // does, or a create whose push is a tick late would keep the words on screen after the row is
      // already ready. Every other message is a deliberate action result and is kept.
      const message = this.announceFailures(list.rooms);
      // The router's answer decides whether this is an admin *before* the list is filtered: on the
      // first load the stored snapshot does not know yet, and filtering first showed an admin only
      // their own rooms until the next refresh.
      const isAdmin = list.admin === true || this.snapshot.admin === true;
      this.setState({
        rooms: this.visibleRooms(list.rooms, isAdmin),
        ttl: list.ttl,
        admin: list.admin,
        guest: list.guest,
        // What a room can be created as: the view offers these when it creates one, and shows none
        // when the deployment defines no profiles.
        profiles: list.profiles,
        defaultProfile: list.defaultProfile,
        // The tags a room may be rolled onto, and the deployment's current one: what the update dialog
        // offers, and what a view compares each room's own tag against.
        imageTags: list.imageTags,
        currentTag: list.currentTag,
        // The image the deployment names, whole: the exact thing a room's own image is compared against,
        // since a tag can be moved onto another image (see `needsUpdateOnEntry`).
        currentImage: list.currentImage,
        connected: true,
        error: "",
        message,
        lastUpdated: clockNow(),
      });
    } catch (error) {
      // The handshake may have been pinned to a connection that is gone: drop it so the next poll
      // starts a fresh one instead of waiting out the same dead socket again.
      this.client.reset();
      if (controller.signal.aborted) {
        this.handleError(
          new Error(`the room list did not answer within ${LIST_TIMEOUT_MS / 1000}s`),
        );
      } else {
        this.handleError(error);
      }
    } finally {
      clearTimeout(timer);
      this.listing = false;
    }
  }

  /**
   * Follows the view on and off screen: the interval and the push socket run only while it is visible.
   *
   * A tab nobody is looking at must neither poll (the router serves one request at a time) nor hold a
   * watcher (each subscribed socket holds an engine thread) - so both stop when the document is hidden
   * and start again on the way back, with a read first, so the first thing anybody sees is current (a
   * room they were just in reading idle, say, or one that came up while they were away).
   */
  private startVisibilityWatch(): void {
    if (typeof document === "undefined" || this.visibilityHandler !== null) return;
    this.visibilityHandler = () => {
      if (document.visibilityState === "visible") {
        void this.loadList();
        this.schedule();
        this.startWatcher();
        return;
      }
      this.clearTimer();
      this.stopWatcher();
    };
    document.addEventListener("visibilitychange", this.visibilityHandler);
  }

  private stopVisibilityWatch(): void {
    if (this.visibilityHandler === null) return;
    document.removeEventListener("visibilitychange", this.visibilityHandler);
    this.visibilityHandler = null;
  }

  /**
   * Opens the push socket, if the view is on screen and the endpoint says where its websocket is.
   *
   * The router pushes the rooms list to a socket that asked for it (see NRoomRouter), which is what
   * keeps the view current without polling. A hidden tab does not open one: each subscribed socket holds
   * a router thread, so only what is being looked at holds one.
   */
  private startWatcher(): void {
    if (this.watcher !== null) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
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
        {
          name: "room-watch",
          match: (frame) => frame.event === "room",
          handle: (frame) => this.applyRoom(frame.payload),
        },
      ],
    });
    // A connection that comes up (again) has to be told what to watch again; one that drops forgets it
    // was told.
    this.watcher.subscribe(() => {
      const phase = this.watcher?.getState().phase;
      if (phase === "ready") this.subscribeWatch();
      else {
        this.sentTopics = null; // a new connection is told from scratch
        this.setState({ watching: false });
      }
    });
    this.watcher.connect();
  }

  /** Closes the push socket (the interval carries on as the net under it). */
  private stopWatcher(): void {
    this.sentTopics = null;
    this.setState({ watching: false });
    const watcher = this.watcher;
    this.watcher = null;
    watcher?.dispose();
  }

  /**
   * Closes a push socket that belongs to a router other than the one the polls reach, and opens a
   * new one through the route - which sends new connections to the router that is current now.
   *
   * The list is read first, so the view is right even if the socket cannot open; the interval is
   * scheduled as the net under it.
   */
  private reconnectWatcher(): void {
    if (this.watcher === null) return;
    this.stopWatcher();
    void this.loadList();
    this.schedule();
    this.startWatcher();
  }

  /**
   * Says what the view is showing, so the router pushes exactly that: the list, and one room's session.
   * Sent again when the set changes - the router replaces a socket's topics, so a room the view has
   * moved off costs nothing. An empty room means the list alone.
   */
  watchRoom = (room: string): void => {
    const topics = room === "" ? ["rooms"] : ["rooms", `room/${room}`];
    if (sameTopics(this.topics, topics)) return;
    this.topics = topics;
    this.subscribeWatch();
  };

  /**
   * Tells the router what this socket is showing.
   *
   * `ndmspc/room/watch` replaces a socket's topics, so this is sent whenever the set changes (a new
   * selection) and once per connection. What was sent is remembered first, because the request is
   * logged and that log entry runs this listener again.
   */
  private subscribeWatch(): void {
    const watcher = this.watcher;
    if (watcher === null || watcher.getState().phase !== "ready") return;
    if (this.sentTopics !== null && sameTopics(this.sentTopics, this.topics)) return;
    this.sentTopics = [...this.topics];
    void watcher
      // The identity is asserted here the way it is on an HTTP request, so a deployment with no login is
      // shown its own rooms rather than everybody's.
      .request({
        method: "POST",
        path: "ndmspc/room/watch",
        payload: {
          topics: this.topics,
          owner: this.viewer.owner,
          owner_email: this.viewer.email ?? "",
        },
      })
      .then((reply) => {
        // A router that serves no pushes answers with a failure envelope, which is not a socket to rely
        // on - the interval carries the view instead.
        const out = reply.payload as { result?: unknown } | null;
        if (out === null || out["result"] !== "success") {
          this.sentTopics = null; // a later phase change asks again
          this.setState({ watching: false });
          return;
        }
        this.setState({ watching: true });
      })
      .catch(() => {
        this.sentTopics = null; // a later phase change asks again
        this.setState({ watching: false });
      });
  }

  /**
   * The list out of a handler envelope.
   *
   * A reply and a push carry the same shape (`{"result":"success","payload":<the list>}`), so both go
   * through here - a pushed list cannot be read differently from an asked-for one.
   */
  private listFromEnvelope(envelope: unknown): Record<string, unknown> | null {
    const out =
      typeof envelope === "object" && envelope !== null
        ? (envelope as { payload?: unknown })
        : null;
    const list = out === null ? undefined : out.payload;
    if (typeof list !== "object" || list === null || Array.isArray(list)) return null;
    return list as Record<string, unknown>;
  }

  /** Applies a list the router pushed, exactly as a poll's answer is applied. */
  private applyPushed(envelope: unknown): void {
    const raw = this.listFromEnvelope(envelope);
    if (raw === null) return;
    const list = this.client.roomList(raw);
    if (
      list.instance !== undefined &&
      list.instance !== "" &&
      this.routerInstance !== "" &&
      list.instance !== this.routerInstance
    ) {
      // This socket is still attached to a router the rollout replaced. Its registry is not the one
      // the polls read - it can call a room pending that is already active - so this push is not
      // news. Read the list again and reopen the socket through the route, once per foreign router:
      // the new connection lands on the process that is current now, and its pushes count again.
      if (!this.foreignPushes.has(list.instance)) {
        this.foreignPushes.add(list.instance);
        setTimeout(() => this.reconnectWatcher(), 0);
      }
      return;
    }
    // A push is registry-only, and its live snapshot can be a tick older than the poll that saw the
    // pod. Do not let it downgrade a room the view has just seen active to pending/waiting: the full
    // read is the authority for the live view, and the next one settles it. This is what made an
    // active room blink between active and waiting.
    const previous = new Map(this.snapshot.rooms.map((room) => [room.room, room]));
    const rooms = list.rooms.map((room) => {
      const old = previous.get(room.room);
      if (old === undefined || old.active !== true || room.active === true) return room;
      if (room.state !== "pending") return room;
      return { ...room, active: true, replicas: old.replicas };
    });
    const isAdmin = list.admin === true || this.snapshot.admin === true;
    this.setState({
      rooms: this.visibleRooms(rooms, isAdmin),
      ttl: list.ttl,
      admin: typeof list.admin === "boolean" ? list.admin : this.snapshot.admin,
      guest: typeof list.guest === "boolean" ? list.guest : this.snapshot.guest,
      // A registry-only push leaves these out; an empty list is what the reader gives an absent
      // one, so keep what the last full list said rather than blanking the create/update dialogs.
      profiles:
        list.profiles !== undefined && Object.keys(list.profiles).length > 0
          ? list.profiles
          : this.snapshot.profiles,
      defaultProfile: list.defaultProfile ?? this.snapshot.defaultProfile,
      imageTags:
        list.imageTags !== undefined && list.imageTags.length > 0
          ? list.imageTags
          : this.snapshot.imageTags,
      currentTag: list.currentTag ?? this.snapshot.currentTag,
      currentImage: list.currentImage ?? this.snapshot.currentImage,
      connected: true,
      error: "",
      message: this.announceFailures(rooms),
      // `lastUpdated` is deliberately left where it was: it is the interval's heartbeat, and the view
      // reads the selected room's session when it moves - a push every couple of seconds would turn
      // that into a session read every couple of seconds.
    });
  }

  /**
   * Applies a room's session the router pushed (topic `room/<id>`): the document `room/backup` answers
   * with, holding that one room - so the pane shows what a backup would store for it, kept up to date
   * rather than read once when it was selected.
   */
  private applyRoom(envelope: unknown): void {
    const document = this.listFromEnvelope(envelope);
    if (document === null) return;
    const rooms = document["rooms"];
    const entry =
      Array.isArray(rooms) && rooms.length > 0 ? (rooms[0] as Record<string, unknown>) : null;
    if (entry === null) return;
    const room = typeof entry["room"] === "string" ? entry["room"] : "";
    if (room === "") return;
    const snapshot = entry["snapshot"];
    this.setState({ session: snapshot === undefined ? null : snapshot, sessionRoom: room });
  }

  /**
   * The message a list implies: a creation this session asked for that failed is announced once, and
   * one that came up is forgotten - along with the waiting the message was announcing.
   */
  private announceFailures(rooms: NdmspcRoomInfo[]): string {
    let message = this.snapshot.message === CONNECTING_MESSAGE ? "" : this.snapshot.message;
    for (const room of rooms) {
      // A waiting the message announces ends with the waiting itself: `preparing X` is the row's own
      // state written as words (see `open`/`upgrade`), and once the room is no longer preparing the row
      // says what became of it - so keeping the words would leave the view announcing a creation that is
      // over, which reads as a room that never comes up.
      if (room.state !== "preparing" && this.announcesRoom(message, room.room)) message = "";
      const announced = this.asked.get(room.room);
      if (announced === undefined || announced) continue;
      // An idle room the router cannot start: it exists, so a bare `ready` would clear the message -
      // but entering it would fail, which is what the person who just asked for it needs to know.
      if (room.state === "ready" && room.wakeable === false) {
        message = `cannot start ${room.room}: ${
          room.wakeError === undefined || room.wakeError === ""
            ? "the cluster has no room for it right now"
            : room.wakeError
        }`;
        this.asked.set(room.room, true);
        continue;
      }
      if (room.state === "ready") {
        this.asked.delete(room.room);
        continue;
      }
      // Waiting for cluster resources is not a failure: say what it is waiting for, once, and keep
      // looking - the router is polled faster while any room is in this state.
      if (room.state === "pending" || room.code === "no_capacity") {
        message = `waiting for cluster resources for ${room.room}: ${
          room.error === "" ? "the cluster has not placed its pod" : room.error
        }`;
        this.asked.set(room.room, true);
        continue;
      }
      if (room.state !== "failed") continue;
      message = `cannot create ${room.room}: ${room.error === "" ? "no reason reported" : room.error}`;
      this.asked.set(room.room, true);
    }
    return message;
  }

  /** Whether a message is the waiting one this service set for a room: `preparing X`, `updating X …`. */
  private announcesRoom(message: string, room: string): boolean {
    return (
      message === `preparing ${room}` ||
      message === `updating ${room}` ||
      message.startsWith(`updating ${room} to `)
    );
  }

  /**
   * The rooms this viewer may see.
   *
   * The router is what enforces this, so this only matters where it could not tell who was asking:
   * the same rule, applied to what came back, so a viewer never sees someone else's room by accident
   * - and a room with no owner belongs to nobody, so only an admin (or a viewer that says nothing
   * about itself) is shown it.
   */
  private visibleRooms(rooms: NdmspcRoomInfo[], routerAdmin = false): NdmspcRoomInfo[] {
    const { owner, admin } = this.viewer;
    // An admin - as the router sees it, as this view was configured, or as the answer just said -
    // is shown everything.
    if (admin || routerAdmin || this.snapshot.admin === true || owner === "") return rooms;
    const wanted = owner.toLowerCase();
    return rooms.filter((room) => (room.owner ?? "").toLowerCase() === wanted);
  }

  private handleError(error: unknown): void {
    if (error instanceof NdmspcRoomError && error.isAuthError) this.onAuthError();
    // A user the router refuses as "not allowed" is not a transport hiccup: it covers the app, with the
    // router's own message (see accessDenied). No room this view could ask for would be served either.
    if (error instanceof NdmspcRoomError && error.code === USER_NOT_ALLOWED_CODE) {
      showAccessDenied(error.message);
    }
    // Keep the last known list on screen: a briefly unreachable router should not
    // wipe what the user was looking at.
    this.setState({ error: messageOf(error), connected: false });
  }

  /**
   * How long to wait before reading the list again.
   *
   * The push is registry-only: it reports a room being created or coming ready, but the **live** view
   * (replicas, active, and a pending room's convergence) comes from a full read. So a watching view
   * still needs a regular one, and while anything is unsettled it needs the configured interval:
   * a room waiting for resources is converged by the read, and an idle room the cluster could not
   * start changes the moment capacity frees. Otherwise 5s keeps a room that woke (or went idle) from
   * looking stuck for the old 20s floor.
   */
  private pollIntervalMs(): number {
    const configured = this.refreshSeconds * 1000;
    const slow = Math.max(configured * 2, 5000);
    const busy =
      this.asked.size > 0 ||
      this.snapshot.error !== "" ||
      this.snapshot.rooms.some(
        (room) =>
          room.preparing ||
          room.state === "preparing" ||
          room.state === "pending" ||
          // An idle room with nowhere to start changes as soon as capacity frees, and that is the
          // moment the view has to stop calling it unstartable.
          (room.ready && room.wakeable === false),
      );
    return busy ? configured : slow;
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private schedule(): void {
    // Nothing to schedule: off, manual, already scheduled, or off screen (the visibility watch starts
    // it again). The hidden check is here rather than only in the handler because a read already in
    // flight when the tab went away would otherwise reschedule on its way out.
    if (!this.running || this.refreshSeconds <= 0 || this.timer !== null) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, this.pollIntervalMs());
  }

  private async tick(): Promise<void> {
    // One read of the list, at whatever rate `pollIntervalMs` decided. A mutating action reloads the
    // list itself (see `run`), so this is only the background refresh.
    if (this.running && !this.busy) {
      await this.loadList();
    }
    this.schedule();
  }

  private setState(patch: Partial<NdmspcRoomStateSnapshot>): void {
    this.snapshot = Object.freeze({ ...this.snapshot, ...patch });
    for (const listener of this.listeners) listener();
  }
}

/**
 * How long the list read may take. Short on purpose: it is a cheap read, it is what the whole view
 * waits on, and a router that is not answering must not hold the view - see `loadList`. A request
 * that exceeds this is aborted, so the next poll starts a fresh connection instead of queueing
 * behind a dead one.
 */
const LIST_TIMEOUT_MS = 5_000;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/** Whether two topic sets name the same topics, in the same order. */
function sameTopics(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((topic, index) => topic === b[index]);
}

/**
 * The router's rooms-websocket URL from the MCP endpoint this service talks to, or "" when that
 * endpoint says nothing about where its server is (a relative one, as a same-origin deployment uses).
 *
 * A watcher opens this socket and asks for the rooms list over it; the router pushes the list to it from
 * then on (see NRoomRouter's PublishRooms).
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
