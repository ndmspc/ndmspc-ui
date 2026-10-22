/**
 * NDMSPC UI — the room's own menu.
 *
 * The room toolbar's actions, in the shape the app bar's account menu uses: the odd jobs that would
 * otherwise each take a button of the row. What stays in the row is what is used while working —
 * Storage, and the connection's own state beside it; everything that changes how the room is reached
 * (its access level, connecting, the message log, reading its tools again) and what is done *to* it
 * (editing it) lives here.
 */
import { Loader2, MoreVertical, Plug, RefreshCw, ScrollText, Settings, Unplug } from "lucide-react";

import type { NdmspcRoomAccessLevel } from "../../rooms/types";
import { cn } from "../../utils";
import { Button } from "../ui/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";

export interface RoomMenuProps {
  /** The room this menu is for, shown as its heading so what is being acted on is named. */
  title: string;
  /** The access level, when the room offers a choice of it. Omitted for a room whose link decides it. */
  level?: NdmspcRoomAccessLevel;
  onLevelChange?: (next: NdmspcRoomAccessLevel) => void;
  /** Whether a connection is live or being made: the one thing the item says instead of Connect. */
  connectionActive: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  /** Show or hide the room logs (messages and server output). */
  onLogs: () => void;
  /** Whether the room logs are showing. */
  logsOpen?: boolean;
  /** Read the room's tool list again; omitted hides the item. */
  onRefreshTools?: () => void;
  /** Whether the tool list is being read. */
  toolsLoading?: boolean;
  /** Open the room's settings — what the room is, and what this view talks to. */
  onSettings: () => void;
  className?: string;
}

const ICON = "h-3.5 w-3.5 shrink-0";

export default function RoomMenu({
  title,
  level,
  onLevelChange,
  connectionActive,
  onConnect,
  onDisconnect,
  onLogs,
  logsOpen = false,
  onRefreshTools,
  toolsLoading = false,
  onSettings,
  className,
}: RoomMenuProps) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Room menu"
            // The room walkthrough's "open the room" step points here: connecting is an item of this
            // menu, so the menu is what the step can point at.
            data-tour="room-connect"
            className={cn("h-7 w-7 rounded-sm", className)}
          />
        }
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </MenuTrigger>

      <MenuContent className="w-56">
        <div className="px-2 py-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          {title}
        </div>

        {/* Which level the link works at: the same choice the room's own link carries, so switching
            it here is switching which link this view is using. */}
        {level === undefined || onLevelChange === undefined ? null : (
          <>
            <MenuSeparator />
            <MenuRadioGroup
              value={level}
              onValueChange={(value) => onLevelChange(value as NdmspcRoomAccessLevel)}
            >
              <MenuRadioItem value="rw">
                Read-write
                <MenuRadioItemIndicator />
              </MenuRadioItem>
              <MenuRadioItem value="ro">
                Read-only
                <MenuRadioItemIndicator />
              </MenuRadioItem>
            </MenuRadioGroup>
          </>
        )}

        <MenuSeparator />

        {connectionActive ? (
          <MenuItem onClick={onDisconnect}>
            <Unplug className={ICON} />
            Disconnect
          </MenuItem>
        ) : (
          <MenuItem onClick={onConnect}>
            <Plug className={ICON} />
            Connect
          </MenuItem>
        )}
        <MenuItem onClick={onLogs}>
          <ScrollText className={cn(ICON, logsOpen && "text-primary")} />
          {logsOpen ? "Hide the logs" : "Logs"}
        </MenuItem>
        {onRefreshTools === undefined ? null : (
          <MenuItem onClick={onRefreshTools} disabled={toolsLoading}>
            {toolsLoading ? (
              <Loader2 className={cn(ICON, "animate-spin")} />
            ) : (
              <RefreshCw className={ICON} />
            )}
            Refresh tools
          </MenuItem>
        )}

        <MenuSeparator />

        <MenuItem onClick={onSettings}>
          <Settings className={ICON} />
          Room settings…
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
