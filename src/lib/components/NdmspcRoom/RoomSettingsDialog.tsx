/**
 * NDMSPC UI — the room's own settings.
 *
 * The room from the inside: what it **is** — the size it runs at, and a config to put into it (the
 * same form the rooms view's Edit opens) — and what this *view* talks to, its `/api` URL and the tool
 * list it reads. Gathering them here is what keeps the room's bar down to what is used while working.
 *
 * Changing the size is applied to the room itself: the cluster replaces its revision, so the dialog
 * says the room is preparing and reads the router until it is back, rather than closing on a change
 * whose outcome the user cannot see.
 */
import { Loader2, Plug, RefreshCw, Trash2, Unplug } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { forgetSavedSteps } from "../../explorer/state";
import { NdmspcRoomClient } from "../../rooms/NdmspcRoomClient";
import type { NdmspcRoomConfig, NdmspcRoomProfile } from "../../rooms/types";
import { RoomForm } from "../NdmspcRooms/dialogs";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";

export interface RoomSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Room router base URL — what the room's `/api` sits under. */
  routerBase: string;
  roomId: string;
  /** Supplies the `Authorization` header; absent leaves the request anonymous. */
  getAuthHeaders?: () => Record<string, string>;
  /** The identity to assert (a user name), which the router matches a room's owner against. */
  owner?: string;
  /** The email to assert beside the owner, when the owner is not it. */
  email?: string;
  /** Called once the room was changed, so the view can say the page it is on is the one it left. */
  onUpdated?: () => void;
  /** Whether the `/api` URL is the viewer's to choose; a room link (`showUrl={false}`) shows it fixed. */
  showUrl?: boolean;
  /** The URL as typed, before it is applied. */
  apiUrl: string;
  onApiUrlChange: (next: string) => void;
  /** Shown in the URL field while it is empty. */
  placeholder?: string;
  /** Whether a connection is live or being made — the URL is fixed while it is. */
  connectionActive: boolean;
  /** Whether the socket is up. */
  connected: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  /** Read the tool list again. */
  onRefreshTools: () => void;
  /** Whether the tool list is being read. */
  toolsLoading?: boolean;
}

/** What the dialog is doing after a change was sent. */
type Outcome = { kind: "done" } | { kind: "failed"; error: string } | null;

/**
 * The steps this browser has saved for the room.
 *
 * A saved step opens on the values it was written with, which outlive the default its tool declares, so
 * this is the way to let them all go at once. It is its own component so the confirmation goes with it:
 * mounting it is what starts a visit to the dialog, and unmounting is what ends one.
 */
function SavedSteps() {
  const [forgotten, setForgotten] = useState(false);
  return (
    <section className="flex items-start justify-between gap-3 border-t border-border pt-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-medium text-foreground">Saved steps</span>
        <span className="text-[11px] leading-5 text-muted-foreground">
          {forgotten
            ? "Forgotten — every step in this room opens on its tool's own defaults again."
            : "Steps kept in this browser, in every session of the room, open on the values they were saved with rather than on their tool's defaults."}
        </span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0"
        disabled={forgotten}
        onClick={() => {
          forgetSavedSteps();
          setForgotten(true);
        }}
        title="Forget every step saved in this browser"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Forget
      </Button>
    </section>
  );
}

export default function RoomSettingsDialog({
  open,
  onOpenChange,
  routerBase,
  roomId,
  getAuthHeaders,
  owner = "",
  email = "",
  onUpdated,
  showUrl = true,
  apiUrl,
  onApiUrlChange,
  placeholder,
  connectionActive,
  connected,
  onConnect,
  onDisconnect,
  onRefreshTools,
  toolsLoading = false,
}: RoomSettingsDialogProps) {
  const client = useMemo(
    () =>
      new NdmspcRoomClient({
        baseUrl: routerBase,
        ...(getAuthHeaders === undefined ? {} : { getAuthHeaders }),
        getOwner: () => owner,
        getOwnerEmail: () => email,
      }),
    [routerBase, getAuthHeaders, owner, email],
  );

  const [profiles, setProfiles] = useState<Record<string, NdmspcRoomProfile>>({});
  const [defaultProfile, setDefaultProfile] = useState("");
  const [currentProfile, setCurrentProfile] = useState("");
  const [applying, setApplying] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);

  // Read the deployment's sizes and this room's own, so the form opens on what the room is now.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    client
      .list()
      .then((answer) => {
        if (cancelled) return;
        setProfiles(answer.profiles ?? {});
        setDefaultProfile(answer.defaultProfile ?? "");
        setCurrentProfile(answer.rooms.find((room) => room.room === roomId)?.profile ?? "");
      })
      .catch(() => {
        // The sizes are a convenience: a router that cannot be read leaves the form on its defaults.
      });
    return () => {
      cancelled = true;
    };
  }, [open, client, roomId]);

  // The room was changed, so the cluster is rolling it. Read the router until it is up again, so the
  // dialog says what is happening; bounded, so a room that never comes back does not leave it reading.
  useEffect(() => {
    if (outcome?.kind !== "done") return;
    const read = () => {
      client
        .list()
        .then((answer) => {
          if (answer.rooms.find((room) => room.room === roomId)?.ready === true) setOutcome(null);
        })
        .catch(() => {});
    };
    const timer = window.setInterval(read, 3000);
    const stop = window.setTimeout(() => setOutcome(null), 120_000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [outcome, client, roomId]);

  const submit = (room: string, profile: string, config: NdmspcRoomConfig | null) => {
    setApplying(true);
    const applied =
      config === null
        ? client.open(room, { profile }).then(() => undefined)
        : client.importRoom(room, config, profile).then(() => undefined);
    void applied
      .then(() => {
        setOutcome({ kind: "done" });
        onUpdated?.();
      })
      .catch((error: unknown) => {
        setOutcome({
          kind: "failed",
          error: error instanceof Error ? error.message : "Could not update the room",
        });
      })
      .finally(() => setApplying(false));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-auto">
        <DialogHeader>
          <DialogTitle>Room settings</DialogTitle>
          <DialogDescription>
            What the room is — the size it runs at, and a config to put into it — and what this view
            talks to.
          </DialogDescription>
        </DialogHeader>

        {outcome === null ? (
          <div className="flex flex-col gap-4">
            {/* The room itself: the same fields, and the same operation, as the rooms view's Edit. */}
            <section className="flex flex-col gap-2">
              <span className="text-xs font-medium text-foreground">The room</span>
              <span className="text-[11px] leading-5 text-muted-foreground">
                Changing the size is applied to the room itself: the cluster rolls it onto a new
                revision and it comes back with its session. A config put in here is imported into
                it.
              </span>
              <RoomForm
                room={roomId}
                busy={applying}
                busyLabel={`updating ${roomId}`}
                profiles={profiles}
                defaultProfile={currentProfile === "" ? defaultProfile : currentProfile}
                onSubmit={submit}
                onCancel={() => onOpenChange(false)}
              />
            </section>

            {/* This view: where it points, and what the room offers through it. */}
            {showUrl ? (
              <section className="flex flex-col gap-1.5 border-t border-border pt-3">
                <span className="text-xs font-medium text-foreground">
                  This view — the room API URL
                </span>
                <span className="text-[11px] leading-5 text-muted-foreground">
                  The socket, the tools and the pads all go through it. Press Enter, or Connect, to
                  apply it.
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    value={apiUrl}
                    disabled={connectionActive}
                    onChange={(event) => onApiUrlChange(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") onConnect();
                    }}
                    placeholder={placeholder}
                    aria-label="Room API URL"
                  />
                  {connectionActive ? (
                    <Button type="button" variant="outline" size="sm" onClick={onDisconnect}>
                      <Unplug className="h-3.5 w-3.5" />
                      Disconnect
                    </Button>
                  ) : (
                    <Button type="button" size="sm" onClick={onConnect}>
                      <Plug className="h-3.5 w-3.5" />
                      Connect
                    </Button>
                  )}
                </div>
              </section>
            ) : null}

            <section className="flex items-start justify-between gap-3 border-t border-border pt-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground">Tool list</span>
                <span className="text-[11px] leading-5 text-muted-foreground">
                  Read what the room offers again — its tools are listed once when it connects.
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                disabled={!connected || toolsLoading}
                onClick={onRefreshTools}
                title="Refresh the tool list"
              >
                {toolsLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Refresh
              </Button>
            </section>

            {/* The steps saved in this browser: a saved step opens on the values it was written with, which
                can outlive the default its tool declares. This is the way to let them all go at once. */}
            {open ? <SavedSteps /> : null}
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-foreground">
                {outcome.kind === "failed" ? "Could not update the room" : "The room is preparing"}
              </span>
              <span className="text-[11px] leading-5 text-muted-foreground">
                {outcome.kind === "failed"
                  ? outcome.error
                  : "What it runs at has changed, so the cluster is replacing its revision — it comes back on its own. This page is the one it served before, so reload to reconnect to it."}
              </span>
              {outcome.kind === "failed" ? null : (
                <span className="flex items-center gap-1.5 text-[11px] text-amber-600">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Waiting for the room to come back…
                </span>
              )}
            </div>
            <DialogFooter>
              {outcome.kind === "failed" ? null : (
                <Button variant="outline" onClick={() => window.location.reload()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reload
                </Button>
              )}
              <Button onClick={() => setOutcome(null)}>Close</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
