import { NdmspcAuthProvider, NdmspcLogin, NdmspcStats, useOptionalNdmspcAuth } from "@/lib";
import { env } from "@/lib/utils/runtimeEnv";

import { AUTH_SERVICE } from "../services";
import { numberFromEnv } from "./shared";

/**
 * The usage statistics view: the same pane the rooms view opens, on its own page.
 *
 * It is behind the same sign-in the other authenticated views use; the aggregate totals on the
 * landing page (`NdmspcLogin`'s strip) are the anonymous form of the same numbers.
 */
export default function StatsView() {
  const content = <StatsPage />;
  if (AUTH_SERVICE === undefined) return content;
  return (
    <NdmspcAuthProvider service={AUTH_SERVICE}>
      <NdmspcLogin showUserInfo={false}>{content}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}

function StatsPage() {
  const auth = useOptionalNdmspcAuth();
  return (
    <div className="h-full w-full overflow-auto p-4">
      <div className="mx-auto max-w-6xl">
        <NdmspcStats
          variant="page"
          baseUrl={env("VITE_NDMSPC_ROOM_URL")}
          getAuthHeaders={auth?.getAuthHeaders}
          refreshSeconds={numberFromEnv(env("VITE_NDMSPC_STATS_REFRESH_SECONDS"))}
        />
      </div>
    </div>
  );
}
