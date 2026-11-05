# Tour and help

`NdmspcTour` is mounted once near the app root. It provides a short **guided tour** that spotlights
real controls on a browser's first visit, and a **Help panel** that replays the tour and carries a
reference for every tool the room offers.

The tour never blocks the app: it highlights and explains, and the user does the work. A step may
wait for something to appear (`await`), advance by itself (`advanceOn`), or run a tool (`run`).

```tsx
import { NdmspcTour } from "@ndmspc/ndmspc-ui";

<NdmspcTour
  showOn={["rooms"]}
  availableViews={["room", "rooms", "tools"]}
  view={activeView}
  onNavigate={(key) => setActiveView(key)}
/>;
```

A step is plain data — `{ id, title, body, target, view, when, run }`. `target` is a `data-tour`
attribute on the control to spotlight, `view` the service it lives on, and `when(context)` gates it.

## Tool reference

The tool reference is generated from the room's own `tools/list`: titles, descriptions, HTTP
methods, argument schemas and prerequisites. A tool the UI has never heard of appears in full with no
UI change.

## Per-tool tours

A tool declares its own tour on the server (`_meta["ndmspc.io/tutorial"]`): a name, a description,
and the steps to walk. Help → Tools lists every tool with a tour and a **Tour** button, and so does
the Inspector when the shown group has no session yet. The UI walks the steps but never runs them for
the user — it points at **Save & Run** (or the object to click, or the pads).

## Settings

| Variable                   | Effect                                                      |
| -------------------------- | ----------------------------------------------------------- |
| `VITE_NDMSPC_TOUR_ENABLED` | Offer the tutorial at all (default on)                      |
| `VITE_NDMSPC_TOUR_FORCE`   | Show the guided tour on every load, ignoring "already seen" |

First-access memory is per browser, under `localStorage` `ndmspc:tour:<version>:done`; bumping the
tour's `version` shows it again to everyone.
