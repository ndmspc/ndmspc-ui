import type { NdmspcAuthConfig } from "../../auth/types";
import NdmspcAuthProvider from "../../react/NdmspcAuthProvider";
import NdmspcLogin from "../NdmspcLogin/NdmspcLogin";

export interface NdmspcAppProps {
  /**
   * Authentication configuration. When provided, the app is gated behind
   * `NdmspcLogin` and its content is shown only once the user is authenticated.
   * The consuming app supplies this (from its own env), so the library still
   * reads no environment variables.
   */
  auth?: NdmspcAuthConfig;
}

export default function NdmspcApp({ auth }: NdmspcAppProps) {
  const content = (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-background text-foreground">
      <h1 className="text-lg font-semibold tracking-tight">NDMSPC UI</h1>
      <p className="text-xs text-muted-foreground">Next UI — under construction</p>
    </div>
  );

  if (!auth) return content;

  return (
    <NdmspcAuthProvider config={auth}>
      <NdmspcLogin>{content}</NdmspcLogin>
    </NdmspcAuthProvider>
  );
}
