# Rooms

The library drives the ndmspc **room router** over the same MCP endpoint as every other client
(`POST /api/mcp`, tools `room_list`, `room_open`, `room_status`, `room_close`, `room_backup`,
`room_restore`, `room_import`). A room created anywhere appears everywhere.

## Components

| Export              | Role                                                             |
| ------------------- | ---------------------------------------------------------------- |
| `NdmspcRoomClient`  | The MCP transport (list/open/status/close/backup/restore/import) |
| `NdmspcRoomService` | Framework-agnostic polling store (`getState()` / `subscribe()`)  |
| `useNdmspcRooms()`  | React binding for the service                                    |
| `NdmspcRooms`       | Ready-made rooms management view                                 |
| `NdmspcRoomLink`    | Handles `?room=<id>&token=<hex>&access=rw\|ro` links             |

```tsx
import { NdmspcRooms } from "@ndmspc/ndmspc-ui";

<NdmspcRooms
  baseUrl="http://localhost:8080"
  refreshSeconds={2}
  admins={["you@example.com"]}
  currentUser="you@example.com"
/>;
```

With `baseUrl` empty the UI uses its own origin, which is the case when the router serves the page.
A cross-origin router must answer the CORS `OPTIONS` preflight for `POST /api/mcp`, including the
`Authorization` header.

## States

A room is listed with the router's own state: `preparing`, **waiting** (`pending` on the wire, i.e.
the cluster has no resources yet), `idle`, `active`, `failed` / `killed`. A waiting room is kept and
comes up on its own; its **Enter** button stays disabled until it is ready, and the row says how long
it has been waiting (`pendingSince`).

An **idle** room stays **`idle`** even when the router's probe finds no node to start it on: the
capacity reading is a warning about the next start, not the room's state. The detail pane shows it in
amber (`wakeError`) and Enter stays available — the room reads `waiting` only once a start is actually
requested and its pod cannot be placed. If it still cannot start after entering, a dialog explains why
and offers the way back to the rooms list.

The view polls every 2 s (pausable). A room the router reports no tokens for shows plain URLs; one
with tokens carries them in every link.

## Links and access tokens

A room can be opened at two levels:

| Level | Allows                                                                                                       |
| ----- | ------------------------------------------------------------------------------------------------------------ |
| `rw`  | Anything in the room                                                                                         |
| `ro`  | GET requests and the read-only MCP methods (`initialize`, `notifications/initialized`, `tools/list`, `ping`) |

The detail pane's `link` switch picks which token is appended and labels the rows `(rw)` / `(ro)`,
so the link that is handed on is chosen where it is copied. The page URL is the room's own page, so
opening it in another browser lands in the room at that level. `Back` returns to the app and drops
the parameters.

Set `VITE_NDMSPC_ROOM_LINK_ENABLED=false` to ignore links and always open the app's own views. The
component is exported for apps that mount their own shell:

```tsx
<NdmspcRoomLink authService={auth} baseUrl={routerUrl}>
  <App />
</NdmspcRoomLink>
```

## Ownership

A room belongs to whoever created it. The owner is part of the room **id** (`mine` created by
`alice` is `alice-mine`), so two people can each own a room called "mine".

The view claims both names it has (user name and email) with every request; the router matches on
either and answers with the caller's rooms. An admin sees every room, with an `OWNER` column and an
`admin` badge in the toolbar — the badge is the router's own answer, not a second copy of the list.

With nobody signed in the view has no identity, which the router answers with every room, exactly as
it answers a script. `currentUser` supplies an asserted identity for a deployment without OIDC.

## Export, import and restore

- **Export** writes one room's _configuration_: the file it opened, the steps that were run, its size
  and what was on screen — and nothing about the room (no id, owner or link). It is meant to be passed on.
- **Import** replaces the selected room with that configuration. It is all or nothing: the room is
  deleted and recreated carrying the configuration.
- **Restore** reads a backup document and reviews it before creating anything. A room the router
  already has is the one choice: **replace them** (default) or **keep them**. Missing rooms are
  created; rooms the document does not name are untouched.
