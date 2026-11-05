# NDMSPC UI

`@ndmspc/ndmspc-ui` is the React component library behind the NDMSPC web interface: rooms, the ROOT
browser and NGnTree explorer, the pad viewport, authentication, and the guided tour.

|                |                                                   |
| -------------- | ------------------------------------------------- |
| **Demo**       | <https://ndmspc.gitlab.io/ndmspc-ui/>             |
| **npm**        | <https://www.npmjs.com/package/@ndmspc/ndmspc-ui> |
| **Source**     | <https://gitlab.com/ndmspc/ndmspc-ui>             |
| **User guide** | <https://ndmspc.gitlab.io/docs/>                  |

## What it provides

- **Room management** — `NdmspcRooms`, `NdmspcRoomClient`, `NdmspcRoomService`, `useNdmspcRooms`.
  A room's state, links, access tokens and ownership, polled or pushed.
- **Authentication** — Keycloak (brokered), direct OIDC and X509, usable without React through
  `NdmspcAuthService`, or with `NdmspcAuthProvider` / `NdmspcLogin`.
- **The app shell** — `NdmspcApp`, the inspector, pads, tabs and the room link handler.
- **Tour and help** — `NdmspcTour`, driven by the server's own tool schemas and per-tool tours.
- **UI primitives** — shadcn/ui on Base UI, internal to the library.

## Install

```bash
npm install @ndmspc/ndmspc-ui
```

```tsx
import "@ndmspc/ndmspc-ui/styles.css";
import { NdmspcRooms } from "@ndmspc/ndmspc-ui";

<NdmspcRooms baseUrl="http://localhost:8080" />;
```

Add the `.dark` class on an ancestor for dark mode. `@base-ui/react`,
`class-variance-authority` and `lucide-react` stay external, so they resolve from your install.

## Next

[Getting started](getting-started.md) — the demo app, the dev server and environment variables.
