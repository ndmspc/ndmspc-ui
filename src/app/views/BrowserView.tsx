import { useState } from "react";
import { Plug, Unplug } from "lucide-react";

import {
  NDMSPC_ROOM_DEFAULT_API_URL,
  NdmspcAuthProvider,
  NdmspcExplorer,
  NdmspcLogin,
  roomWsUrl,
  useNdmspcRoom,
} from "@/lib";
import { Button } from "@/lib/components/ui/button";
import { Input } from "@/lib/components/ui/input";

import { AUTH_SERVICE } from "../services";
import { ROOM_API_URL } from "./shared";

/**
 * The browser view — the Explorer scoped to the browser tool, and nothing else.
 *
 * A browser is the general analysis view with the `browser` group pinned: connect to a room that runs
 * `toolBrowser.C`, and the Explorer's open step takes a file (the tool's default is pre-filled) and its
 * browse step shows the file's tree. There is no browser-specific UI here — the connection chrome, and
 * the same `NdmspcExplorer` a room shows.
 */
export default function BrowserView() {
  const [draftUrl, setDraftUrl] = useState(ROOM_API_URL);
  const { session, connect, disconnect, connected, phase } = useNdmspcRoom({
    apiUrl: draftUrl,
    autoConnect: false,
  });
  const busy = phase === "connecting" || phase === "authenticating";

  const view = (
    <div className="flex h-full w-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Input
          value={draftUrl}
          disabled={connected || busy}
          onChange={(event) => setDraftUrl(event.target.value)}
          aria-label="Room API URL"
          placeholder={NDMSPC_ROOM_DEFAULT_API_URL}
          className="max-w-md"
        />
        {connected || busy ? (
          <Button type="button" variant="outline" size="sm" onClick={disconnect} title="Disconnect">
            <Unplug className="h-3.5 w-3.5" />
            Disconnect
          </Button>
        ) : (
          <Button type="button" size="sm" onClick={connect} title="Connect">
            <Plug className="h-3.5 w-3.5" />
            Connect
          </Button>
        )}
        <span
          className="ml-auto truncate font-mono text-[10px] text-muted-foreground"
          title={roomWsUrl(draftUrl)}
        >
          {roomWsUrl(draftUrl)}
        </span>
      </div>
      <NdmspcExplorer
        session={session}
        group="browser"
        title="Browser"
        padsEmpty="Open a ROOT file to draw from it."
      />
    </div>
  );

  if (AUTH_SERVICE === undefined) return view;
  return (
    <NdmspcAuthProvider service={AUTH_SERVICE}>
      <NdmspcLogin>{view}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}
