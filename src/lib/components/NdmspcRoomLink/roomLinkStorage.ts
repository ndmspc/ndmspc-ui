/**
 * NDMSPC UI — the room link a page was opened with, and the copy a reload keeps.
 *
 * Apart from `NdmspcRoomLink.tsx` so that file exports only its component (fast refresh), and so
 * anything that has to *forget* the link — the app, when the room it showed was deleted from another
 * browser — shares one definition of the key rather than repeating the string.
 */
import type { NdmspcRoomAccessLevel } from "../../rooms/types";

/** The link a page was opened with: the room, the token that opens it, and its level. */
export interface NdmspcRoomLinkValue {
  /** Room id (the `?room=` value). */
  room: string;
  /** Access token that opens the room; "" for a room that enforces nothing. */
  token: string;
  /** The level the link was handed out at, or `null` when it carries no token. */
  level: NdmspcRoomAccessLevel | null;
}

const LINK_KEY = "ndmspc:room-link";

/** Keeps the link for this tab, so a redirect that drops the query still comes back to the room. */
export function rememberRoomLink(link: NdmspcRoomLinkValue): void {
  try {
    sessionStorage.setItem(LINK_KEY, JSON.stringify(link));
  } catch {
    // Storage unavailable: the link simply does not survive a redirect.
  }
}

/** The link this tab remembered, or null when there is none (or it cannot be read). */
export function readRememberedRoomLink(): NdmspcRoomLinkValue | null {
  try {
    const raw = sessionStorage.getItem(LINK_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { room, token, level } = parsed as Record<string, unknown>;
    if (typeof room !== "string" || room === "") return null;
    return {
      room,
      token: typeof token === "string" ? token : "",
      level: level === "ro" || level === "rw" ? level : null,
    };
  } catch {
    return null;
  }
}

/**
 * Forgets the remembered link.
 *
 * Used when leaving a room — and when the room was **deleted** elsewhere: the link names a room that no
 * longer exists, and keeping it would re-enter the dead room on the next load.
 */
export function clearRememberedRoomLink(): void {
  try {
    sessionStorage.removeItem(LINK_KEY);
  } catch {
    // Nothing to clear.
  }
}
