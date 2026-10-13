/**
 * NDMSPC UI — the room's own settings.
 *
 * The room from the inside: what it **is** — the size it runs at, and a config to put into it (the
 * same form the rooms view's Edit opens) — and what this *view* talks to, its `/api` URL. Gathering
 * them here is what keeps the room's bar down to what is used while working.
 *
 * Each is a **tab** of its own, so the dialog opens on the room without pushing the rest down the page.
 * Saving the room hands the change to the cluster and **closes**: the room rolls its revision on its
 * own, and the room pane behind the dialog is what shows it. A refusal keeps the dialog up with its
 * reason, so the choice can be corrected.
 */
import { Plug, Trash2, Unplug } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { forgetSavedSteps } from "../../explorer/state";
import { NdmspcRoomClient } from "../../rooms/NdmspcRoomClient";
import type { NdmspcRoomConfig, NdmspcRoomProfile } from "../../rooms/types";
import { RoomForm } from "../NdmspcRooms/dialogs";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";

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
  onConnect: () => void;
  onDisconnect: () => void;
}

/**
 * The steps this browser has saved for the room.
 *
 * A saved step opens on the values it was written with, which outlive the default its tool declares, so
 * this is the way to let them all go at once. It is its own component so the confirmation goes with it:
 * mounting it is what starts a visit to the tab, and unmounting is what ends one.
 */
function SavedSteps() {
  const [forgotten, setForgotten] = useState(false);
  return (
    <section className="flex items-start justify-between gap-3">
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
  onConnect,
  onDisconnect,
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
  /** Why the last save was refused; "" while none was. */
  const [applyError, setApplyError] = useState("");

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

  const submit = (room: string, profile: string, config: NdmspcRoomConfig | null) => {
    setApplying(true);
    setApplyError("");
    const applied =
      config === null
        ? client.open(room, { profile }).then(() => undefined)
        : client.importRoom(room, config, profile).then(() => undefined);
    void applied
      .then(() => {
        // The change is handed to the room, which rolls its revision on its own. The dialog's own work
        // is done, so it closes rather than narrating what the room pane behind it already shows.
        onUpdated?.();
        onOpenChange(false);
      })
      .catch((error: unknown) => {
        setApplyError(error instanceof Error ? error.message : "Could not update the room");
      })
      .finally(() => setApplying(false));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[70vh] flex-col gap-3">
        <DialogHeader className="shrink-0">
          <DialogTitle>Room settings</DialogTitle>
          <DialogDescription>
            What the room is — the size it runs at, and a config to put into it — and what this view
            talks to.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="room" className="flex min-h-0 flex-1 flex-col">
          <TabsList className="shrink-0">
            <TabsTrigger value="room">The room</TabsTrigger>
            {showUrl ? <TabsTrigger value="view">This view</TabsTrigger> : null}
            <TabsTrigger value="steps">Saved steps</TabsTrigger>
          </TabsList>

          {/* The tabs share one height, so switching them neither resizes nor re-centres the dialog; the
              panel scrolls when what a tab holds is taller than the dialog. */}
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {/* The room itself: the same fields, and the same operation, as the rooms view's Edit. */}
            <TabsContent value="room" className="pt-1">
              <section className="flex flex-col gap-2">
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
                {applyError === "" ? null : (
                  <p className="text-[11px] text-destructive">{applyError}</p>
                )}
              </section>
            </TabsContent>

            {/* This view: where it points, and what the room offers through it. */}
            {showUrl ? (
              <TabsContent value="view" className="pt-1">
                <section className="flex flex-col gap-1.5">
                  <span className="text-[11px] leading-5 text-muted-foreground">
                    The socket, the tools and the pads all go through it. Press Enter, or Connect,
                    to apply it.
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
              </TabsContent>
            ) : null}

            {/* The steps saved in this browser: a saved step opens on the values it was written with, which
              can outlive the default its tool declares. This is the way to let them all go at once. */}
            <TabsContent value="steps" className="pt-1">
              <SavedSteps />
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
