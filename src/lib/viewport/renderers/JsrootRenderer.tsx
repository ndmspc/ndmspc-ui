/**
 * NDMSPC UI — the `jsroot` renderer (registered in `./index`).
 *
 * Draws a ROOT object with jsroot. `value` is the object as the server sent it — a `TBufferJSON`
 * string, or the same JSON as an object, which is parsed into jsroot's own classes before drawing —
 * and `options.drawOpts` is jsroot's draw option string (`"colz"`, `"lego"`, …). A click or hover
 * reports the object's `handlers` together with the renderer's own `args` (the clicked `bin`, the
 * `cont`ainer), which the caller merges into the action — see `NdmspcActionReporter`.
 *
 * `jsroot` is imported **lazily**: a page that never draws a histogram does not download it.
 *
 * Not ported from the legacy viewport: the 3D/VR scene, the ndmvr subjects, the pad-grid controls and
 * the enlarged-canvas overlay. A future `scene` renderer plugs in behind the same contract.
 */
import { useEffect, useRef } from "react";

import { messageOf } from "../../tools";
import { nameTitleOf } from "./named";
import type { NdmspcActionReporter, NdmspcRenderHandlers } from "../types";
import type { NdmspcRendererProps } from "./index";

/** The slice of jsroot this renderer uses (`jsroot` ships no types). */
interface JsrootLike {
  parse: (text: string) => unknown;
  /** Async: it resolves to the painter, which is what the handlers are configured on. */
  draw: (dom: HTMLElement, object: unknown, option?: string) => Promise<unknown>;
  /** Redraw for a new size; `force` repaints even when jsroot thinks nothing changed. */
  resize: (
    dom: HTMLElement,
    options?: { width?: number; height?: number; force?: boolean },
  ) => void;
  cleanup: (dom: HTMLElement) => void;
}

/**
 * jsroot, loaded once on first use. The import lives here rather than in the component because the
 * library's React Compiler rejects a dynamic `import()` in a component body — and a module-level
 * loader keeps it out of the initial bundle either way.
 */
let jsrootModule: Promise<JsrootLike> | undefined;
function loadJsroot(): Promise<JsrootLike> {
  jsrootModule ??= import("jsroot").then((module) => module as unknown as JsrootLike);
  return jsrootModule;
}

export default function JsrootRenderer({ object, onAction }: NdmspcRendererProps) {
  const container = useRef<HTMLDivElement>(null);
  const { value, options, handlers } = object;

  useEffect(() => {
    const element = container.current;
    if (element === null) return;

    let cancelled = false;
    let teardown: (() => void) | undefined;
    /** Whether the draw has been asked for, and whether it has landed (a resize needs the latter). */
    let started = false;
    let drawn = false;
    /** The size the canvas was last told about, so only real changes cost a repaint. */
    let lastSize = "";

    void loadJsroot()
      .then((jsroot) => {
        if (cancelled) return;

        const root = parseJsroot(jsroot, value);
        if (root === undefined) {
          element.textContent = "Not a ROOT object.";
          return;
        }

        const drawOpts = typeof options?.["drawOpts"] === "string" ? options["drawOpts"] : "";

        /** The size worth telling jsroot about, or nothing while the element has none. */
        const currentSize = (): string | undefined => {
          const { width, height } = element.getBoundingClientRect();
          if (width <= 0 || height <= 0) return undefined;
          return `${Math.floor(width)}x${Math.floor(height)}`;
        };

        /**
         * Tell jsroot the container changed size: a **forced** repaint at the new one, rather than a
         * mere re-measure. That is a pad growing to the whole window (maximize, a grid a viewer
         * reshaped) or shrinking back, and it is what the legacy viewport did with its measured
         * `JSROOT.resize(container, {width, height, force})`.
         */
        const applySize = () => {
          const size = currentSize();
          if (size === undefined || size === lastSize) return;
          lastSize = size;
          const [width, height] = size.split("x").map(Number);
          jsroot.resize(element, { width, height, force: true });
        };

        /**
         * Draw — but only into a container that has room.
         *
         * A pad whose body is not on screen yet (the room's Pads body while the tools are up, a tab
         * that has not been opened) measures 0×0, and a scene drawn into that is fitted to nothing:
         * that is how a 3D view ends up zoomed in with only part of the object in sight. The legacy
         * viewport waited for a size for the same reason. The observer below calls this again the
         * moment there is one.
         */
        const start = () => {
          if (started || cancelled) return;
          const size = currentSize();
          if (size === undefined) return;
          started = true;
          lastSize = size;

          // Draw into a fresh container. A pad re-draws the same element when its object changes (a
          // projection over the previous one, say), and a leftover drawing would otherwise stay beneath
          // the new one — jsroot appends where the element already holds a canvas.
          element.replaceChildren();

          // The handlers are configured on the painter the draw resolves to, not on the promise.
          void jsroot
            .draw(element, root, drawOpts)
            .then((painter) => {
              if (cancelled) return;
              drawn = true;
              attachHandlers(painter, handlers, onAction);
              // Anything that changed while the draw was in flight is applied now.
              applySize();
            })
            .catch((reason: unknown) => {
              if (cancelled) return;
              // A class with a name and a title but nothing to paint ("cannot be shown with draw"):
              // printing what the object is beats printing the refusal.
              const named = nameTitleOf(root);
              if (named === null) {
                element.textContent = messageOf(reason);
                return;
              }
              element.textContent =
                named.title === "" ? named.name : `${named.name} — ${named.title}`;
            });
        };

        const observer = new ResizeObserver(() => {
          if (!started) start();
          else if (drawn) applySize();
        });
        observer.observe(element);
        start();
        teardown = () => {
          observer.disconnect();
          jsroot.cleanup(element);
          // Leave nothing behind: the next draw (of a new object in this pad) starts from an empty box.
          element.replaceChildren();
        };
      })
      .catch((reason: unknown) => {
        if (!cancelled) element.textContent = messageOf(reason);
      });

    return () => {
      cancelled = true;
      teardown?.();
    };
  }, [value, options, handlers, onAction]);

  return <div ref={container} className="h-full w-full" />;
}

/**
 * The object to draw.
 *
 * jsroot wants **its own** classes: a `TBufferJSON` string, or the JSON a server sends, has to be
 * parsed into them. A plain object handed straight to `draw` paints until it reaches a method its
 * classes carry and plain JSON does not — an axis, say, whose `TestBit` is missing — and then throws
 * mid-paint. The ngnt payloads are exactly that JSON, so everything goes through `parse` here. The
 * legacy viewport did the same, with `JSROOT.parse(JSON.stringify(object))` at every entry point.
 */
function parseJsroot(jsroot: JsrootLike, value: unknown): unknown {
  let text: string;
  try {
    text = typeof value === "string" ? value : (JSON.stringify(value) ?? "");
  } catch {
    // Not something that can be serialized (a cycle, a function): nothing to draw.
    return undefined;
  }

  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return undefined;
  try {
    return jsroot.parse(trimmed);
  } catch {
    return undefined;
  }
}

/** Give the painter jsroot's own click/dblclick/hover hooks, each forwarding its `args`. */
function attachHandlers(
  painter: unknown,
  handlers: NdmspcRenderHandlers | undefined,
  onAction?: NdmspcActionReporter,
): void {
  if (handlers === undefined || onAction === undefined) return;
  if (typeof painter !== "object" || painter === null) return;
  const target = painter as Record<string, unknown>;

  configure(target, "configureUserClickHandler", handlers.click, onAction);
  configure(target, "configureUserDblclickHandler", handlers.dblclick, onAction);
  configure(target, "configureUserTooltipHandler", handlers.hover, onAction);
}

function configure(
  painter: Record<string, unknown>,
  method: string,
  handler: NdmspcRenderHandlers["click"],
  onAction: NdmspcActionReporter,
): void {
  if (handler === undefined) return;
  const configureFn = painter[method];
  if (typeof configureFn !== "function") return;

  const actions = Array.isArray(handler) ? handler : [handler];
  (configureFn as (callback: (args: Record<string, unknown>) => void) => void).call(
    painter,
    (args: Record<string, unknown>) => {
      const numbered = rootArgs(args);
      for (const action of actions) onAction(action, numbered);
    },
  );
}

/**
 * A click's args, with jsroot's one numbering quirk undone.
 *
 * jsroot counts a `TH1`'s bin from 0 (`TH1Painter.mjs:1258` `bin: findbin`) while it counts every
 * other histogram's from 1 (`TH2Painter.mjs:3717` `bin: i + 1`), and ROOT — which is what a server
 * speaks — counts from 1 throughout. Only the `TH1` case is adjusted.
 *
 * Nothing else is interpreted: `cont` is the clicked bin's *content*, `x`/`y` are coordinates, and
 * what any of that means is the tool's business (the ngnt tools, for instance, read `cont` as the
 * entry they should fetch). Tools are told so in `http/README.md`.
 */
function rootArgs(args: Record<string, unknown>): Record<string, unknown> {
  const numbered: Record<string, unknown> = { ...args };

  const object = args["obj"];
  const typename =
    typeof object === "object" && object !== null
      ? String((object as Record<string, unknown>)["_typename"] ?? "")
      : "";
  if (typename.startsWith("TH1") && typeof numbered["bin"] === "number") {
    numbered["bin"] = numbered["bin"] + 1;
  }

  return numbered;
}
