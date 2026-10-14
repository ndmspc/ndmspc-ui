/**
 * NDMSPC UI — `NdmspcPad`.
 *
 * One pad: a header with its title, a tab picker and its tab strip, and the active tab's objects,
 * each drawn by the renderer its `kind` names. A pad performs no request: whatever an object's click
 * means is reported through `onAction`, so the caller decides how to carry it out.
 *
 * A pad can hold more tabs than its strip can show (a drill-down adds one per histogram), so the
 * strip scrolls — with the arrows that flank it — and the picker names every tab at once. Both are
 * shown whenever the pad has a tab, not only when it has several, so the header does not shift as
 * tabs come and go (the arrows stay disabled until the strip actually overflows).
 *
 * A pad can also take the whole window (the header's maximize toggle, Escape to leave), which is
 * worth having in a grid of small cells. It does so **in place**: the same element is styled
 * `fixed inset-2`, so its contents — a jsroot canvas among them — are never torn down. The legacy
 * viewport moved the pad into a portal instead, which remounts it and leaves the canvas blank until
 * a forced resize catches up; keeping the DOM means a maximized plot is simply a bigger one.
 *
 * The shown tab is the pad's own state unless the layout pins `activeTabId` (a server that decides
 * what is on screen sets it; the user's own choice otherwise).
 */
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize2,
  Minimize2,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "../../utils";
import { findRenderer, renderers } from "../../viewport/renderers";
import type {
  NdmspcActionReporter,
  NdmspcPad as NdmspcPadModel,
  NdmspcRenderable,
} from "../../viewport/types";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";

/** How far an arrow scrolls the tab strip. */
const TAB_SCROLL_STEP = 120;

export interface NdmspcPadProps {
  /** The pad to draw. */
  pad: NdmspcPadModel;
  /** Report what an object produced to the caller, with the renderer's own `args`. */
  onAction?: NdmspcActionReporter;
  /** Called when the shown tab changes (a server that tracks it can react). */
  onActiveTabChange?: (padId: string, tabId: string) => void;
  /**
   * Remove one tab. Without it the tabs offer no close button, so a caller that keeps the content
   * elsewhere is the only one that can drop a tab.
   */
  onCloseTab?: (tabId: string) => void;
  /**
   * Clear what the pad shows. Without it the pad offers no Clear button, so a caller that keeps the
   * content elsewhere is the only one that can empty it.
   */
  onClear?: () => void;
  /**
   * Set whether new drawings add a tab (`true`) or replace the previous one (`false`). Without it the
   * pad offers no toggle, so a caller that decides this elsewhere is the only one that can.
   */
  onToggleAddTabs?: (padId: string, addTabs: boolean) => void;
  className?: string;
}

export default function NdmspcPad({
  pad,
  onAction,
  onActiveTabChange,
  onCloseTab,
  onClear,
  onToggleAddTabs,
  className,
}: NdmspcPadProps) {
  const [chosen, setChosen] = useState("");
  const tabs = pad.tabs;
  const first = tabs.length > 0 ? tabs[0].id : "";
  // A pinned tab wins — but only while it still exists, so a cleared or replaced tab cannot leave the
  // pad pointing at nothing (which would show no content at all).
  const pinned =
    pad.activeTabId !== undefined && tabs.some((tab) => tab.id === pad.activeTabId)
      ? pad.activeTabId
      : undefined;
  const activeTabId = pinned ?? (tabs.some((tab) => tab.id === chosen) ? chosen : first);

  const select = (tabId: string) => {
    setChosen(tabId);
    onActiveTabChange?.(pad.id, tabId);
  };

  // The tab strip scrolls; the arrows are only useful when it actually does, which a measurement
  // (on scroll, on resize, and when the tabs change) decides.
  const scroller = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });

  useEffect(() => {
    const element = scroller.current;
    if (element === null) return;

    const measure = () => {
      const rest = element.scrollWidth - element.clientWidth - element.scrollLeft;
      setOverflow({ left: element.scrollLeft > 1, right: rest > 1 });
    };

    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [tabs.length]);

  const scrollTabs = (by: number) => {
    scroller.current?.scrollBy({ left: by, behavior: "smooth" });
  };

  // Taking the whole window is the pad's own business — no caller has to wire it.
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!maximized) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // jsroot owns Escape while its own enlarged canvas is open, so that one closes first (the
      // legacy viewport had the same rule).
      if (document.getElementById("jsroot_enlarge_div") !== null) return;
      setMaximized(false);
    };

    // Capture phase: a renderer that swallows the key inside the pad must not trap the overlay.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [maximized]);

  const content = (
    <div
      // A pad goes by its own name here, so a tour can point at the one it is talking about (`pad:pad1`) —
      // the element exists once a drawing has made the pad, which is exactly when there is something to
      // point at.
      data-tour={`pad:${pad.id}`}
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-background",
        // Maximized: the same element, lifted over the window (`fixed` takes it out of the grid, so
        // nothing about it — or its canvas — is rebuilt). Below the portalled popups (z-50), so a
        // picker opened inside it is not hidden behind it.
        maximized ? "fixed inset-2 z-30 shadow-lg" : null,
        className,
      )}
    >
      <Tabs
        value={activeTabId}
        onValueChange={select}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <div className="flex items-center gap-1 border-b border-border px-2 py-1">
          <span className="max-w-[8rem] shrink-0 truncate text-[11px] font-semibold text-foreground">
            {pad.title ?? pad.id}
          </span>

          {tabs.length > 0 ? (
            // The whole tab list in one place: a strip that scrolls hides the far tabs, and a pad can
            // have a lot of them.
            <Select
              items={Object.fromEntries(tabs.map((tab) => [tab.id, tab.label]))}
              value={activeTabId}
              onValueChange={(tabId: string | null) => {
                if (tabId !== null) select(tabId);
              }}
            >
              <SelectTrigger
                className="h-6 w-24 shrink-0 px-1.5 text-[11px]"
                title="Select tab"
                aria-label="Select tab"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tabs.map((tab) => (
                  <SelectItem key={tab.id} value={tab.id} className="text-[11px]">
                    {tab.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          {tabs.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="shrink-0"
              title="Scroll tabs left"
              aria-label="Scroll tabs left"
              disabled={!overflow.left}
              onClick={() => scrollTabs(-TAB_SCROLL_STEP)}
            >
              <ChevronLeft />
            </Button>
          ) : null}

          <TabsList
            variant="line"
            viewportRef={scroller}
            viewportClassName="[scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            className="min-w-0 flex-1"
          >
            {tabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id} className="text-[11px]">
                {tab.label}
                {onCloseTab === undefined || tabs.length <= 1 ? null : (
                  // A span, not a button: the trigger is already one, and a button inside a button is
                  // invalid. Stopping the event keeps the close from also selecting the tab.
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Close ${tab.label}`}
                    title={`Close ${tab.label}`}
                    className="pointer-events-auto -mr-0.5 ml-0.5 inline-flex shrink-0 items-center rounded p-0.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    onClick={(event) => {
                      event.stopPropagation();
                      event.preventDefault();
                      onCloseTab(tab.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.stopPropagation();
                      event.preventDefault();
                      onCloseTab(tab.id);
                    }}
                  >
                    <X className="size-3" />
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          {tabs.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="shrink-0"
              title="Scroll tabs right"
              aria-label="Scroll tabs right"
              disabled={!overflow.right}
              onClick={() => scrollTabs(TAB_SCROLL_STEP)}
            >
              <ChevronRight />
            </Button>
          ) : null}

          {/* Whether a new drawing gets its own tab, or replaces the one in front of you. Sits with the
              pad's other view controls, left of Fullscreen. */}
          {onToggleAddTabs === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="shrink-0"
              title={
                pad.addTabs === false
                  ? "New drawings replace the current tab"
                  : "New drawings open in a new tab"
              }
              aria-label={
                pad.addTabs === false
                  ? "New drawings replace the current tab"
                  : "New drawings open in a new tab"
              }
              aria-pressed={pad.addTabs === false}
              onClick={() => onToggleAddTabs(pad.id, pad.addTabs === false)}
            >
              {pad.addTabs === false ? <Square /> : <Layers />}
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="shrink-0"
            title={maximized ? "Exit fullscreen" : "Fullscreen"}
            aria-label={maximized ? "Exit fullscreen" : "Fullscreen"}
            aria-pressed={maximized}
            // Nothing to fill the window with yet.
            disabled={tabs.length === 0}
            onClick={() => setMaximized((on) => !on)}
          >
            {maximized ? <Minimize2 /> : <Maximize2 />}
          </Button>

          {onClear === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="shrink-0 hover:bg-destructive/10 hover:text-destructive"
              title="Clear"
              aria-label="Clear pad"
              // Nothing to clear already: the button would do nothing.
              disabled={tabs.length === 0}
              onClick={onClear}
            >
              <Trash2 />
            </Button>
          )}
        </div>

        {tabs.length === 0 ? (
          // An emptied pad: its cell, its name and the grid around it stay; only the content is gone.
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <span className="text-xs font-bold text-muted-foreground/40">
              {pad.title ?? pad.id}
            </span>
          </div>
        ) : null}

        {tabs.map((tab) =>
          // Only the shown tab is mounted. A hidden one is not "nothing": it is a drawing that stays
          // alive — a jsroot canvas keeps rendering while it is merely hidden, and `jsroot.cleanup`
          // only runs when the drawing unmounts — so a pad holding a heavy projection nobody is looking
          // at goes on burning CPU until the pad is cleared. Switching tabs draws the other one again,
          // which is the cheap side of that trade.
          tab.id === activeTabId ? (
            <TabsContent
              key={tab.id}
              value={tab.id}
              className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2"
            >
              {tab.objects.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">Nothing to show.</p>
              ) : (
                tab.objects.map((object, index) => (
                  <div
                    // Objects of a tab are an ordered list (a plot above its log), so position is
                    // their identity.
                    key={index}
                    className="min-h-0 flex-1 overflow-auto"
                  >
                    <RenderedObject object={object} onAction={onAction} />
                  </div>
                ))
              )}
            </TabsContent>
          ) : null,
        )}
      </Tabs>
    </div>
  );

  return content;
}

/** One object, drawn by the renderer its `kind` names. */
function RenderedObject({
  object,
  onAction,
}: {
  object: NdmspcRenderable;
  onAction?: NdmspcActionReporter;
}) {
  const renderer = findRenderer(object);
  if (renderer === undefined) {
    // Say what is missing and what exists: a developer adding a renderer reads this line.
    const known = renderers()
      .map((candidate) => candidate.id)
      .join(", ");
    return (
      <p className="text-[11px] text-muted-foreground">
        No renderer for “{object.kind}”. Registered: {known === "" ? "none" : known}.
      </p>
    );
  }
  const { Component } = renderer;
  return <Component object={object} onAction={onAction} />;
}
