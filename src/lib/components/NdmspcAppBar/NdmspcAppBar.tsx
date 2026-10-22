/**
 * NDMSPC UI — `NdmspcAppBar`.
 *
 * The app's single chrome bar: the brand on the left, and the app-level utilities on the right — a
 * Help button and the account-and-preferences menu (`NdmspcUserMenu`). Mount it once, at the top of
 * the app shell, above the views; each view keeps its own toolbar below it.
 *
 * It wires in the two app-wide pieces the bar owns: the theme (`initTheme()`, applied on mount) and
 * the Help panel (the button opens the tutorial's Help panel). Give it the app's auth service so the
 * user menu shares the same session as the views.
 */
import { Activity, HelpCircle } from "lucide-react";
import { useEffect, useState } from "react";

import type { NdmspcAuthService } from "../../auth";
import NdmspcAuthProvider from "../../react/NdmspcAuthProvider";
import { initTheme } from "../../theme";
import { openHelp } from "../../tour";
import { cn } from "../../utils";
import {
  isAnalyticsConfigured,
  isAnalyticsGranted,
  openAnalyticsConsent,
} from "../../utils/analytics";
import NdmspcLogo from "../NdmspcLogo";
import NdmspcUserMenu from "../NdmspcUserMenu/NdmspcUserMenu";
import { Button } from "../ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip";

export interface NdmspcAppBarProps {
  /**
   * Brand shown on the left, as inline markdown — `**bold**`, `*italic*`, `` `code` `` and
   * `[label](url)`. A deployment sets it (the page's `VITE_NDMSPC_BRAND`); without it the logo's own
   * default (the NDMSPC documentation link) is used.
   */
  title?: string;
  /**
   * The app's auth service, shared with the views. Give it so the user menu shows the same session;
   * without one the menu renders signed out (a build with no sign-in method).
   */
  authService?: NdmspcAuthService;
  /** Offer the Help button (opens the tutorial's Help panel). Defaults to `true`. */
  showHelp?: boolean;
  /**
   * The UI build label shown in the user menu (e.g. `v1.2.3`, `dev · index-abc.js`). The app passes
   * it so the library does not have to read the build environment; omitted means no version line.
   */
  uiVersion?: string;
  className?: string;
}

export default function NdmspcAppBar({
  title,
  authService,
  showHelp = true,
  uiVersion,
  className,
}: NdmspcAppBarProps) {
  useEffect(() => {
    initTheme();
  }, []);

  // The analytics button says one thing at a glance: the pulse in the app's active colour while the
  // counting is on, muted while it is not. A choice made in the prompt is what dispatches
  // `analytics-consent`, so the colour follows it without this knowing anything about the prompt; a
  // choice made in another tab arrives as a storage event.
  const [analyticsOn, setAnalyticsOn] = useState(() => isAnalyticsGranted());
  useEffect(() => {
    const sync = () => setAnalyticsOn(isAnalyticsGranted());
    window.addEventListener("analytics-consent", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("analytics-consent", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  // A deployment that counts nothing has nothing to manage - and the prompt never shows either.
  const manageableAnalytics = isAnalyticsConfigured();

  const content = (
    <header
      className={cn(
        "flex h-10 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-3 backdrop-blur-md",
        className,
      )}
    >
      <NdmspcLogo text={title} />

      <div className="ml-auto flex items-center gap-1">
        {/* The analytics choice, brought back to where a choice is shown: the pulse carried by the
            older header, in the same place - beside Help, before the account. Clicking it opens the
            prompt again (anchored to the button), so a decision is never one-way. */}
        {manageableAnalytics ? (
          <TooltipProvider delay={300}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Anonymous usage analytics"
                    onClick={(event) => openAnalyticsConsent(event.currentTarget)}
                  />
                }
              >
                <Activity
                  className={cn(
                    "h-4 w-4",
                    analyticsOn ? "text-emerald-600" : "text-muted-foreground",
                  )}
                />
              </TooltipTrigger>
              <TooltipContent>
                Anonymous usage analytics — counted in aggregate only, and your choice
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : null}
        {showHelp ? (
          <TooltipProvider delay={300}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Help"
                    data-tour="help"
                    onClick={openHelp}
                  />
                }
              >
                <HelpCircle className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent>Help — tour and tool reference</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : null}
        <NdmspcUserMenu version={uiVersion} />
      </div>
    </header>
  );

  if (authService === undefined) return content;

  return <NdmspcAuthProvider service={authService}>{content}</NdmspcAuthProvider>;
}
