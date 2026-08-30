import { useStore } from '../../store/useStore';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, Maximize2, Minimize2, Columns, Rows, Trash2, RefreshCw } from "lucide-react";
import { parse as jsrootParse, draw as jsrootDraw, resize as jsrootResize, cleanup as jsrootCleanup } from "jsroot";
import useNdmspcWebsocket from "../../hooks/useNdmspcWebsocket";
import { parseWebsocketMessage } from "../../lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { attachClickHandler, attachDblClickHandler, attachHoverHandler } from "./userHandlers";

import { histogramSubjectGet } from '@ndmspc/ndmvr';
import { useCanvasStore } from '@/store/useCanvasStore';
import {VRButton} from "@/components/visualization/VRButton.tsx";
import { xrStore } from "@/components/visualization/Scene";
// import { histogramSubjectGet, configSubjectGet } from '@ndmspc/ndmvr';


interface ViewportProps {
  workspaceId: string;
  gridRows: number;
  gridCols: number;
  totalPads: number;
  padIds: string[];
  maxPads: number;
  onRowsIncrease: () => void;
  onRowsDecrease: () => void;
  onColsIncrease: () => void;
  onColsDecrease: () => void;
  onMaxPadsChange: (value: number) => void;
  padTabs: any;
  sceneProps?: Record<string, any>;
}

interface ViewportPadProps {
  padId: string;
  entry?: { obj: any; opts: string; handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any } };
  forceRemount?: string;
  workspaceId?: string;
}

type ViewportPadEntry = NonNullable<ViewportPadProps["entry"]>;
const JSROOT_RESIZE_DEBOUNCE_MS = 300;
const VIEWPORT_FLOATING_CONTROLS_Z_INDEX = 20;
const VIEWPORT_FULLSCREEN_FLOATING_CONTROLS_Z_INDEX = 10002;

interface SceneTargetProps {
  targetId: string;
  className: string;
  onContainerChange: (node: HTMLDivElement | null) => void;
}

function SceneTarget({ targetId, className, onContainerChange }: SceneTargetProps) {
  const registerSceneTarget = useCanvasStore((state) => state.registerSceneTarget);
  const unregisterSceneTarget = useCanvasStore((state) => state.unregisterSceneTarget);
  const activateSceneTarget = useCanvasStore((state) => state.activateSceneTarget);
  const setSceneInputActive = useCanvasStore((state) => state.setSceneInputActive);
  const isInputActive = useCanvasStore(
    (state) => state.sceneInputActive && state.activeTargetId === targetId,
  );
  const elementRef = useRef<HTMLDivElement | null>(null);

  const setElement = useCallback((node: HTMLDivElement | null) => {
    const previous = elementRef.current;
    if (previous === node) return;

    if (previous) unregisterSceneTarget(targetId, previous);
    elementRef.current = node;
    if (node) registerSceneTarget(targetId, node);
    onContainerChange(node);
  }, [onContainerChange, registerSceneTarget, targetId, unregisterSceneTarget]);

  return (
    <div
      ref={setElement}
      className={`${className} ${isInputActive ? "ring-2 ring-inset ring-primary" : ""}`}
      aria-label={isInputActive ? "3D controls active" : undefined}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        activateSceneTarget(targetId);
        setSceneInputActive(true);
      }}
    />
  );
}


function ViewportPad({ padId, entry, forceRemount, workspaceId }: ViewportPadProps) {
  const updateViewportPadTab = useStore((state) => state.updateViewportPadTab);
  const workspace = useStore((state) => state.workspaces.find(ws => ws.id === workspaceId));
  const viewportPadTabs = workspace?.metadata?.viewport?.padTabs || {};
  const singleRef = useRef<HTMLDivElement | null>(null);
  const sceneContainerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const {
    activateSceneTarget,
    hideSceneTarget,
  } = useCanvasStore();
  const getSceneTargetId = useCallback(
    (index: number) => `${workspaceId ?? "default"}:${padId}:${index}`,
    [padId, workspaceId],
  );
  const handleSceneContainerChange = useCallback((node: HTMLDivElement | null) => {
    sceneContainerRef.current = node;
  }, []);
  const arrayItems = useMemo(() => {
    const obj = entry?.obj;
    if (!obj?.arr) return [];

    if (obj.nested !== undefined && obj.arr[0]) {
      const arr = [...obj.arr];
      arr[0] = { ...arr[0], obj3d: obj.nested };
      return arr;
    }
    return obj.arr;
  }, [entry]);
  const [activeTab, setActiveTab] = useState<string>(() => {
    return viewportPadTabs[padId] || `tab-${padId}-0`;
  });
  const xrSession = useSyncExternalStore(
    xrStore.subscribe,
    () => xrStore.getState().session
  );
  const xrImmersiveMode = useCanvasStore((s) => s.xrImmersiveMode);
  const isXRActive = Boolean(xrSession);
  const isXRImmersive = isXRActive || xrImmersiveMode;
  const [tab3DMode, setTab3DMode] = useState<Record<number, boolean>>({});
  const tabPanelRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const [toggleButtonPos, setToggleButtonPos] = useState<{ top: number; left: number } | null>(null);
  const activeTabIndex = Number.parseInt(activeTab.split('-').pop() || '0', 10);
  const activeTabItem = arrayItems[activeTabIndex];
  const canToggleActiveTab3D = Boolean(activeTabItem?.obj3d !== undefined);
  const isActiveTab3DFullscreen = Boolean(
    arrayItems?.length &&
    arrayItems[activeTabIndex]?.obj3d !== undefined &&
    tab3DMode[activeTabIndex]
  );
  const resizeObservers = useRef<Map<number, ResizeObserver>>(new Map());
  const singleResizeObserverRef = useRef<ResizeObserver | null>(null);
  const scheduledResizeFramesRef = useRef<number[]>([]);
  const scheduledResizeTimersRef = useRef<number[]>([]);
  const observedResizeTimersRef = useRef<Map<Element, number>>(new Map());
  const lastResizeSizeRef = useRef<WeakMap<Element, string>>(new WeakMap());

  const cleanupScheduledResize = useCallback(() => {
    scheduledResizeFramesRef.current.forEach((frame) => cancelAnimationFrame(frame));
    scheduledResizeTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    scheduledResizeFramesRef.current = [];
    scheduledResizeTimersRef.current = [];
  }, []);

  const cancelObservedJsrootResize = useCallback((container: Element) => {
    const timer = observedResizeTimersRef.current.get(container);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      observedResizeTimersRef.current.delete(container);
    }
  }, []);

  const cleanupObservedJsrootResizes = useCallback(() => {
    observedResizeTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    observedResizeTimersRef.current.clear();
  }, []);

  const resizeJsrootContainer = useCallback((container: HTMLDivElement | null, force = false) => {
    if (!container || !container.isConnected) return false;

    const rect = container.getBoundingClientRect();
    const width = Math.floor(rect.width);
    const height = Math.floor(rect.height);
    if (width <= 0 || height <= 0) return false;

    const sizeKey = `${width}x${height}`;
    if (!force && lastResizeSizeRef.current.get(container) === sizeKey) return false;

    lastResizeSizeRef.current.set(container, sizeKey);
    jsrootResize(container, { width, height, force });
    return true;
  }, []);

  const scheduleObservedJsrootResize = useCallback((container: HTMLDivElement | null, force = false) => {
    if (!container || !container.isConnected) return;

    cancelObservedJsrootResize(container);
    const timer = window.setTimeout(() => {
      observedResizeTimersRef.current.delete(container);
      const frame = requestAnimationFrame(() => resizeJsrootContainer(container, force));
      scheduledResizeFramesRef.current.push(frame);
    }, JSROOT_RESIZE_DEBOUNCE_MS);

    observedResizeTimersRef.current.set(container, timer);
  }, [cancelObservedJsrootResize, resizeJsrootContainer]);

  const refreshSceneContainer = useCallback(() => {
    if (!tab3DMode[activeTabIndex]) return;
    activateSceneTarget(getSceneTargetId(activeTabIndex));
    window.dispatchEvent(new Event("resize"));
  }, [activateSceneTarget, activeTabIndex, getSceneTargetId, tab3DMode]);

  const resizeActiveContent = useCallback((force = false) => {
    if (arrayItems?.length) {
      if (tab3DMode[activeTabIndex]) {
        refreshSceneContainer();
        return;
      }

      resizeJsrootContainer(tabRefs.current.get(activeTabIndex) ?? null, force);
      return;
    }

    resizeJsrootContainer(singleRef.current, force);
  }, [activeTabIndex, arrayItems?.length, refreshSceneContainer, resizeJsrootContainer, tab3DMode]);

  const scheduleActiveContentResize = useCallback((force = false) => {
    cleanupScheduledResize();

    const runAfterLayout = () => {
      const firstFrame = requestAnimationFrame(() => {
        const secondFrame = requestAnimationFrame(() => resizeActiveContent(force));
        scheduledResizeFramesRef.current.push(secondFrame);
      });
      scheduledResizeFramesRef.current.push(firstFrame);
    };

    runAfterLayout();
    [80, 240].forEach((delay) => {
      const timer = window.setTimeout(runAfterLayout, delay);
      scheduledResizeTimersRef.current.push(timer);
    });
  }, [cleanupScheduledResize, resizeActiveContent]);

  const forceResizeActiveContent = useCallback(() => {
    scheduleActiveContentResize(true);
  }, [scheduleActiveContentResize]);
  const drawWithHandler = useCallback((container: HTMLDivElement | null, obj: unknown, opts: string, handlers?: ViewportPadEntry["handlers"]) => {
    if (!container) return;

    jsrootCleanup(container);
    jsrootDraw(container, obj, opts)
      .then((painter: unknown) => {
        attachClickHandler(painter, handlers?.click);
        attachDblClickHandler(painter, handlers?.dbclick);
        attachHoverHandler(painter, handlers?.hover);
        scheduleActiveContentResize(true);
      })
      .catch(() => { });
  }, [scheduleActiveContentResize]);
  const padRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const fullscreenRoot = typeof document === "undefined"
    ? null
    : document.getElementById("fullscreen-div");
  const overlayRoot = typeof document === "undefined" ? null : document.body;

  useEffect(() => {
    if (!arrayItems?.length || !entry) return;
    const observers = resizeObservers.current;
    const observedContainers: HTMLDivElement[] = [];
    arrayItems.forEach((_item: unknown, index: number) => {
      const container = tabRefs.current.get(index);
      if (!container) return;
      observedContainers.push(container);
      if (observers.has(index)) {
        observers.get(index)?.disconnect();
        observers.delete(index);
      }

      const observer = new ResizeObserver((entries) => {
        for (const entryObs of entries) {
          if (entryObs.contentRect.width > 0 && entryObs.contentRect.height > 0 && !tab3DMode[index]) {
            scheduleObservedJsrootResize(container);
          }
        }
      });
      observer.observe(container);
      observers.set(index, observer);
    });
    // Explicitly draw the active tab after switching — the ResizeObserver may not
    // fire if the container already has its final size when it becomes visible.
    const activeIndex = parseInt(activeTab.split('-').pop() || '0', 10);
    const activeItem = arrayItems[activeIndex];
    const activeContainer = tabRefs.current.get(activeIndex);
    let frame: number | null = null;
    if (activeContainer && activeItem && !tab3DMode[activeIndex]) {
      frame = requestAnimationFrame(() => {
        if (activeContainer.clientWidth > 0 && activeContainer.clientHeight > 0) {
          scheduleActiveContentResize(true);
        }
      });
    }
    // Cleanup on unmount or arrayItems change
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      observedContainers.forEach(cancelObservedJsrootResize);
      observers.forEach((observer) => observer.disconnect());
      observers.clear();
    };
  }, [arrayItems, cancelObservedJsrootResize, drawWithHandler, entry, activeTab, scheduleActiveContentResize, scheduleObservedJsrootResize, tab3DMode]);

  useEffect(() => {
    if (workspaceId) {
      updateViewportPadTab(workspaceId, padId, activeTab);
    }
  }, [activeTab, padId]);

  useEffect(() => {
    singleRef.current = null;
    tabRefs.current = new Map();
    setActiveTab(viewportPadTabs[padId] || `tab-${padId}-0`);
  }, [forceRemount, padId]);

  useEffect(() => {
    scheduleActiveContentResize(true);
  }, [activeTab, forceRemount, isFullscreen, scheduleActiveContentResize, tab3DMode]);

  useEffect(() => {
    const targetId = getSceneTargetId(activeTabIndex);
    if (tab3DMode[activeTabIndex]) {
      activateSceneTarget(targetId);
    } else {
      hideSceneTarget(targetId);
    }
  }, [activateSceneTarget, activeTabIndex, getSceneTargetId, hideSceneTarget, tab3DMode]);

  useEffect(() => cleanupScheduledResize, [cleanupScheduledResize]);
  useEffect(() => cleanupObservedJsrootResizes, [cleanupObservedJsrootResizes]);

  // Listen for selectTab event to programmatically select a tab
  useEffect(() => {
    function handleSelectTab(e: any) {
      if (e.detail && e.detail.padId === padId && e.detail.tabId) {
        setActiveTab(e.detail.tabId);
      }
    }
    window.addEventListener('selectTab', handleSelectTab);
    return () => window.removeEventListener('selectTab', handleSelectTab);
  }, [padId]);
  // Removed unused tabCount state

  // Remove tabs to the right when a tab is clicked
  const handleTabClick = (index: number) => {
    if (arrayItems && arrayItems.length > index + 1) {
      const newArr = arrayItems.slice(0, index + 1);
      if (entry && entry.obj && Array.isArray(entry.obj.arr)) {
        entry.obj.arr = newArr;
      }
      // ...removed debug log...
    }
    setActiveTab(`tab-${padId}-${index}`);
  };
  useEffect(() => {
    const updateToggleButtonPosition = () => {
      if (!canToggleActiveTab3D) {
        setToggleButtonPos(null);
        return;
      }

      const panel = tabPanelRefs.current.get(activeTabIndex);
      if (!panel) {
        setToggleButtonPos(null);
        return;
      }

      const rect = panel.getBoundingClientRect();
      setToggleButtonPos({
        top: Math.round(rect.top + 4),
        left: Math.round(rect.right - 30),
      });
    };

    updateToggleButtonPosition();
    window.addEventListener("resize", updateToggleButtonPosition);
    window.addEventListener("scroll", updateToggleButtonPosition, true);

    const panel = tabPanelRefs.current.get(activeTabIndex);
    const observer = panel ? new ResizeObserver(updateToggleButtonPosition) : null;
    if (panel && observer) observer.observe(panel);

    return () => {
      window.removeEventListener("resize", updateToggleButtonPosition);
      window.removeEventListener("scroll", updateToggleButtonPosition, true);
      observer?.disconnect();
    };
  }, [activeTabIndex, canToggleActiveTab3D, isFullscreen, tab3DMode]);

  useEffect(() => {
    if (!isFullscreen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;

      // JSROOT owns Escape while its own enlarged canvas is open. Its listener is
      // registered in the bubbling phase, so do not intercept this event here.
      if (document.getElementById("jsroot_enlarge_div")) return;

      // Prefer composedPath to locate the original event target (handles shadow DOM)
      const path: EventTarget[] = typeof (event as any).composedPath === 'function'
        ? (event as any).composedPath()
        : [event.target as EventTarget];

      const origin = (path && path.length > 0 ? path[0] : event.target) as Node | null;
      const pad = padRef.current;
      const scene = sceneContainerRef.current;

      const targetInside = origin && (pad?.contains(origin) || scene?.contains(origin));
      const active = document.activeElement as Element | null;
      const activeInside = active && (pad?.contains(active) || scene?.contains(active));

      if (targetInside || activeInside) {
        event.preventDefault();
        event.stopPropagation();
        setIsFullscreen(false);
      }
    };

    // Use capture phase so we run before other handlers that may stop propagation
    window.addEventListener("keydown", handleKeyDown, true);

    // Ensure the pad element can receive focus and focus it when entering fullscreen
    setTimeout(() => { try { padRef.current?.focus(); } catch (e) { /* ignore */ } }, 0);

    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isFullscreen]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      resizeActiveContent(true);
    }, 50);

    return () => window.clearTimeout(timer);
  }, [isFullscreen, resizeActiveContent]);

  const toggleFullscreen = () => {
    setIsFullscreen(prev => !prev);
  };

  useEffect(() => {
    if (!entry || !singleRef.current || arrayItems?.length) return;
    const container = singleRef.current;
    // Always draw immediately if possible
    if (container.clientWidth > 0 && container.clientHeight > 0) {
      drawWithHandler(container, entry.obj, entry.opts, entry?.handlers);
    }
    // Also use ResizeObserver to catch late layout
    singleResizeObserverRef.current?.disconnect();
    const observer = new ResizeObserver((entries) => {
      for (const entryObs of entries) {
        if (entryObs.contentRect.width > 0 && entryObs.contentRect.height > 0) {
          scheduleObservedJsrootResize(container);
        }
      }
    });
    observer.observe(container);
    singleResizeObserverRef.current = observer;

    return () => {
      cancelObservedJsrootResize(container);
      observer.disconnect();
      if (singleResizeObserverRef.current === observer) singleResizeObserverRef.current = null;
    };
  }, [entry, arrayItems, cancelObservedJsrootResize, drawWithHandler, scheduleObservedJsrootResize]);

  // Removed redundant drawWithHandler call for arrayItems to avoid double drawing

  function handle3D(index: number, item: any) {
    const nextMode = !tab3DMode[index];
    setTab3DMode((previous) => ({ ...previous, [index]: nextMode }));

    const targetId = getSceneTargetId(index);
    if (!nextMode) {
      hideSceneTarget(targetId);
      const container = tabRefs.current.get(index) ?? null;
      drawWithHandler(container, item, entry?.opts ?? "", item.handlers);
      return;
    }

    const container = tabRefs.current.get(index) ?? null;
    if (container) jsrootCleanup(container);
    activateSceneTarget(targetId);
    scheduleActiveContentResize(true);
  }
  if (arrayItems?.length) {
    const floatingControlsZIndex = isFullscreen
      ? VIEWPORT_FULLSCREEN_FLOATING_CONTROLS_Z_INDEX
      : VIEWPORT_FLOATING_CONTROLS_Z_INDEX;

    const toggle3DButton =
      overlayRoot && toggleButtonPos && canToggleActiveTab3D && !isXRImmersive
        ? createPortal(
          <div
            style={{
              position: "fixed",
              top: toggleButtonPos.top,
              left: tab3DMode[activeTabIndex]
                ? toggleButtonPos.left - 92
                : toggleButtonPos.left - 28,
              zIndex: floatingControlsZIndex,
              display: "flex",
              gap: "4px",
            }}
            className="pointer-events-auto flex gap-1"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={forceResizeActiveContent}
              disabled={!entry}
              className="h-6 w-6 bg-background/95 border border-border shadow-md opacity-100 hover:bg-background disabled:opacity-40 transition-none duration-0"
              title="Force resize"
            >
              <RefreshCw className="h-3 w-3" />
            </Button>

            {tab3DMode[activeTabIndex] ? (
              <>
                <VRButton className="h-6 px-2 text-[10px]" />

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    if (!activeTabItem) return;
                    handle3D(activeTabIndex, activeTabItem);
                  }}
                  disabled={!entry}
                  className="h-6 w-6 bg-background/95 border border-border shadow-md text-[9px] font-bold"
                  title="Change mode"
                >
                  2D
                </Button>
              </>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  if (!activeTabItem) return;
                  handle3D(activeTabIndex, activeTabItem);
                }}
                disabled={!entry}
                className="h-6 w-6 bg-background/95 border border-border shadow-md text-[9px] font-bold"
                title="Change mode"
              >
                3D
              </Button>
            )}
          </div>,
          overlayRoot
        )
        : null;

    const arrayPad = (
      <div
        ref={padRef}
        id={padId}
        tabIndex={-1}
        className={`w-full h-full border border-border/50 rounded-sm overflow-hidden relative flex flex-col ${
          isFullscreen && isActiveTab3DFullscreen ? "bg-transparent" : "bg-background"
        }`}
      >
        <div className="absolute top-1 right-1 z-10 flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleFullscreen}
            disabled={!entry}
            className="h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              if (!entry) return;
              const event = new CustomEvent('clearPad', { detail: { padId } });
              window.dispatchEvent(event);
            }}
            disabled={!entry}
            className="h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
            title="Clear"
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full h-full flex flex-col">
          <TabsList className="h-7 rounded-none border-b border-border/50 bg-background/70 px-1">
            {arrayItems.map((item: any, index: number) => (
              <TabsTrigger
                key={`${padId}-trigger-${index}`}
                value={`tab-${padId}-${index}`}
                className="h-5 px-2 text-[9px] uppercase font-bold"
                onClick={() => handleTabClick(index)}
              >
                {item && typeof item === 'object' && 'fName' in item && item.fName ? String(item.fName) : `Tab ${index + 1}`}
              </TabsTrigger>
            ))}
          </TabsList>
          {arrayItems.map((item: any, index: number) => {
            return (
              <TabsContent
                key={`${padId}-content-${index}`}
                value={`tab-${padId}-${index}`}
                className="flex-1 mt-0 outline-none relative"
              >
                <div
                  className="absolute inset-0 overflow-hidden"
                  ref={(node) => {
                    if (node) {
                      tabPanelRefs.current.set(index, node);
                    } else {
                      tabPanelRefs.current.delete(index);
                    }
                  }}
                >

                  {tab3DMode[index]
                    ? (
                        <SceneTarget
                        key={`${padId}-scene-${index}`}
                        targetId={getSceneTargetId(index)}
                        className={isXRImmersive ? "fixed inset-0 pointer-events-none" : "w-full h-full"}
                        onContainerChange={handleSceneContainerChange}
                      />
                    )
                    : (
                      <div
                        key={`${padId}-jsroot-${index}`}
                        ref={(node) => {
                          if (node) {
                            tabRefs.current.set(index, node);
                            const activeTabValue = `tab-${padId}-${index}`;
                            if (activeTab === activeTabValue && !tab3DMode[index]) {
                              const nodeAny = node as any;
                              if (!nodeAny.__lastDrawnObj || nodeAny.__lastDrawnObj !== item) {
                                drawWithHandler(node, item, entry?.opts ?? "", item.handlers);
                                nodeAny.__lastDrawnObj = item;
                              }
                            }
                          } else {
                            tabRefs.current.delete(index);
                          }
                        }}
                        className="w-full h-full"
                      />
                    )
                  }
                </div>
              </TabsContent>
            )
          })}
        </Tabs>
        {!entry && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-xs font-bold text-muted-foreground/40">{padId}</span>
          </div>
        )}
      </div>
    );

    if (isFullscreen && fullscreenRoot) {
      const fullscreenPad = createPortal(
        <div className="fixed inset-0 z-[99] p-2">
          <div className="absolute inset-0 bg-background" aria-hidden="true" />
          <div className="relative z-[10001] h-full">
            {arrayPad}
          </div>
        </div>,
        fullscreenRoot
      );

      return (
        <>
          {fullscreenPad}
          {toggle3DButton}
        </>
      );
    }

    return (
      <>
        {arrayPad}
        {toggle3DButton}
      </>
    );
  }

  const singlePad = (
    <div
      ref={padRef}
      id={padId}
      tabIndex={-1}
      className="w-full h-full bg-background border border-border/50 rounded-sm overflow-hidden relative"
    >
      <div className="absolute top-1 right-1 z-10 flex gap-1">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleFullscreen}
          disabled={!entry}
          className="h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            if (!entry) return;
            const event = new CustomEvent('clearPad', { detail: { padId } });
            window.dispatchEvent(event);
          }}
          disabled={!entry}
          className="h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
          title="Clear"
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>
      <div ref={singleRef} className="w-full h-full" />
      {!entry && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="text-xs font-bold text-muted-foreground/40">{padId}</span>
        </div>
      )}
    </div>
  );

  if (isFullscreen && fullscreenRoot) {
    return createPortal(
      <div className="fixed inset-0 z-[99] p-2">
        <div className="absolute inset-0 bg-background" aria-hidden="true" />
        <div className="relative z-[10001] h-full">
          {singlePad}
        </div>
      </div>,
      fullscreenRoot
    );
  }

  return singlePad;
}

export function Viewport({
                           workspaceId,
                           gridRows,
                           gridCols,
                           padIds,
                           maxPads,
                           onRowsIncrease,
                           onRowsDecrease,
                           onColsIncrease,
                           onColsDecrease,
                           onMaxPadsChange,
                           sceneProps: _sceneProps
                         }: ViewportProps) {
  const padsPerPage = gridRows * gridCols;
  const [page, setPage] = useState(0);
  const [padEntries, setPadEntries] = useState<Record<string, { obj: any; opts: string; handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any } }>>({});
  const [padMode, setPadMode] = useState<'fixed' | 'rotate'>("fixed");
  const [fixedPad, setFixedPad] = useState<string>(padIds[0] || "pad1");
  const [selectedPads, setSelectedPads] = useState<string[]>(padIds);
  const [nextPad, setNextPad] = useState<string>(padIds[0] || "pad1");
  const [contentPad, setContentPad] = useState<string>("pad2");
  const [workspaceConfig, setWorkspaceConfig] = useState<any>({}); // <-- NEW STATE
  const nextPadIndexRef = useRef(0);
  const padModeRef = useRef(padMode);
  const fixedPadRef = useRef(fixedPad);
  const skipAutoMaxPadsRef = useRef(false);
  const fullscreenTransitionRef = useRef(false);
  const pagedPadIds = padIds.slice(page * padsPerPage, (page + 1) * padsPerPage);
  const totalPages = Math.ceil(padIds.length / padsPerPage);

  useEffect(() => {
    const handleFsChange = () => {
      fullscreenTransitionRef.current = true;
      setTimeout(() => { fullscreenTransitionRef.current = false; }, 300);
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  useEffect(() => {
    // Auto-increase maxPads if a higher pad index is referenced
    const padNumbers = [...Object.keys(padEntries), ...selectedPads]
      .map(padId => parseInt(padId.replace('pad', ''), 10))
      .filter(n => !isNaN(n));
    if (padNumbers.length) {
      const maxPadUsed = Math.max(...padNumbers);
      if (maxPads < maxPadUsed) onMaxPadsChange(maxPadUsed);
    }
  }, [padEntries, selectedPads, maxPads, onMaxPadsChange]);
  useEffect(() => {
    // Ensure maxPads is always at least (page+1) × rows × cols
    if (skipAutoMaxPadsRef.current) {
      skipAutoMaxPadsRef.current = false;
      return;
    }
    const minPads = Math.max(padsPerPage, (page + 1) * padsPerPage);
    if (maxPads < minPads) onMaxPadsChange(minPads);
  }, [padsPerPage, maxPads, page, onMaxPadsChange]);
  useEffect(() => {
    // Ensure current page is valid if maxPads or grid changes
    if (page > totalPages - 1) setPage(Math.max(0, totalPages - 1));
  }, [totalPages, page]);
  // Pads for current page

  useEffect(() => {
    // Listen for clearPad event to clear a specific pad
    const handleClearPad = (e: any) => {
      if (e.detail?.padId) {
        setPadEntries(prev => {
          const next = { ...prev };
          delete next[e.detail.padId];
          return next;
        });
      }
    };
    window.addEventListener('clearPad', handleClearPad);
    return () => window.removeEventListener('clearPad', handleClearPad);
  }, []);

  useEffect(() => { setPadEntries({}); }, [workspaceId]);

  useEffect(() => { padModeRef.current = padMode; }, [padMode]);
  useEffect(() => { fixedPadRef.current = fixedPad; }, [fixedPad]);


  useEffect(() => {
    if (!padIds.includes(fixedPad)) setFixedPad(padIds[0] || "pad1");
  }, [padIds, fixedPad]);

  useEffect(() => {
    // Keep selectedPads in sync with padIds
    setSelectedPads(prev => {
      const validPads = prev.filter(p => padIds.includes(p));
      const newPads = padIds.filter(p => !prev.includes(p));
      return [...validPads, ...newPads];
    });
  }, [padIds]);

  useEffect(() => {
    // Keep nextPad valid
    const activePads = selectedPads.length ? selectedPads : padIds;
    if (activePads.length && !activePads.includes(nextPad)) setNextPad(activePads[0]);
  }, [selectedPads, padIds, nextPad]);


  const updatePadEntry = (padId: string, obj: any, opts: string, handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any }) => {
    setPadEntries(prev => ({ ...prev, [padId]: { obj, opts, handlers } }));
  };

  const handleWebsocketMessage = (data: any) => {

    const { parsedJson } = parseWebsocketMessage(data);
    if (!parsedJson || parsedJson.event !== "ngnt") {
      return;
    }

    const dynamicPayload = parsedJson?.payload ?? parsedJson?.data ?? parsedJson?.message;
    if (dynamicPayload?.workspace && typeof dynamicPayload.workspace === "object") {
      setWorkspaceConfig(dynamicPayload.workspace);
    }

    if (!dynamicPayload || typeof dynamicPayload !== "object") {
      return;
    }

    // Handle content event
    if (dynamicPayload?.content) {
      const jsrootString = typeof dynamicPayload.content === "string"
        ? dynamicPayload.content
        : JSON.stringify(dynamicPayload.content);
      if (jsrootString.trim().startsWith("{")) {
        const parsed = jsrootParse(jsrootString);
        const drawOpts = "";
        updatePadEntry(contentPad, parsed, drawOpts);
      }
      return;
    }


    // --- Handle mapPad for map object ---
    let mapPad = null;
    if (dynamicPayload?.map?.targetPad) {
      mapPad = dynamicPayload.map.targetPad;
    } else if (dynamicPayload?.mapPad) {
      mapPad = dynamicPayload.mapPad;
    } else if (dynamicPayload?.map?.pad) {
      mapPad = dynamicPayload.map.pad;
    } else {
      mapPad = "pad1";
    }

    // If mapPad is not in padIds, fallback to pad1
    if (!padIds.includes(mapPad)) {
      mapPad = "pad1";
    }

    // Extract contentPad from map data
    if (dynamicPayload?.map?.contentPad) {
      setContentPad(dynamicPayload.map.contentPad)
    }

    // Handle map object
    if (dynamicPayload?.map?.obj) {
      const objValue = dynamicPayload.map.obj;
      console.log('[Viewport] Handling map object for pad:', mapPad, objValue);
      const jsrootString = typeof objValue === "string" ? objValue : JSON.stringify(objValue);
      if (jsrootString.trim().startsWith("{")) {
        const parsed = jsrootParse(jsrootString);
        const handlers = objValue?.handlers;
        const normalizedHandlers = handlers
          ? { ...handlers, dbclick: handlers.dbclick ?? handlers.dblclick }
          : handlers;
        let drawOpts = "";
        if (typeof objValue.drawOpts === "string") {
          drawOpts = objValue.drawOpts;
        }

        if (parsed?.nested) {
          console.log('[Viewport] Sending nexted to ndmvr histogramSubjectGet(): ', parsed?.nested);
          histogramSubjectGet().next({
            id: 'pad1',
            obj: parsed?.nested,
            opts: { render: "ndmvr" },
          });
          // config subject : https://ndmspc.gitlab.io/ndmvr-core/docs/components/communication/config-subject/
          // configSubjectGet().next({
          //   config: {
          //     histogram: {
          //       scale: {
          //         default: [{
          //           min: 0.9,
          //           max: 1
          //         }]
          //       }
          //     }
          //   }
          // });
        }


        // Fix: handle appendToTab for map
        if (dynamicPayload.map.appendToTab) {
          // If the parsed object is a TList, append all its arr items
          const histArray = (parsed && parsed._typename === 'TList' && Array.isArray(parsed.arr)) ? parsed.arr : [parsed];
          setPadEntries(prev => {
            const prevEntry = prev[mapPad] || {};
            const prevArr = prevEntry.obj?.arr || [];
            let newArr = Array.isArray(prevArr) ? [...prevArr] : [];
            let appended = false;
            histArray.forEach((hist: any) => {
              if (!newArr.length || newArr[newArr.length - 1]?.fName !== hist?.fName) {
                newArr = [...newArr, hist];
                appended = true;
              }
            });
            const tlist = {
              _typename: 'TList',
              arr: newArr,
              name: 'TList',
              opt: [null]
            };
            if (appended && typeof window !== 'undefined') {
              setTimeout(() => {
                const tabIndex = newArr.length - 1;
                const tabId = `tab-${mapPad}-${tabIndex}`;
                const evt = new CustomEvent('selectTab', { detail: { padId: mapPad, tabId } });
                window.dispatchEvent(evt);
              }, 0);
            }
            return {
              ...prev,
              [mapPad]: {
                obj: tlist,
                opts: drawOpts,
                handlers: normalizedHandlers,
              },
            };
          });
        } else {
          updatePadEntry(mapPad, parsed, drawOpts, normalizedHandlers);
        }

      }
    }

    // For backward compatibility, still set requestedPad for generic object handling
    let requestedPad = mapPad;

    // --- Handle spectraPad for spectra object ---
    let spectraPad = null;
    if (dynamicPayload?.spectra?.targetPad) {
      spectraPad = dynamicPayload.spectra.targetPad;
    } else if (dynamicPayload?.spectraPad) {
      spectraPad = dynamicPayload.spectraPad;
    } else if (dynamicPayload?.spectra?.pad) {
      spectraPad = dynamicPayload.spectra.pad;
    } else {
      spectraPad = "pad2";
    }

    // If spectraPad is not in padIds, fallback to pad2
    if (!padIds.includes(spectraPad)) {
      spectraPad = "pad2";
    }

    // Handle multipad spectra object (array of objs)
    if (dynamicPayload?.spectra?.multipad && Array.isArray(dynamicPayload.spectra.objs)) {
      for (const objValue of dynamicPayload.spectra.objs) {
        const pad = objValue.targetPad || objValue.pad;
        if (!pad) continue;
        const jsrootString = typeof objValue === "string" ? objValue : JSON.stringify(objValue);
        if (jsrootString.trim().startsWith("{")) {
          const parsed = jsrootParse(jsrootString);
          const handlers = objValue?.handlers;
          const normalizedHandlers = handlers
            ? { ...handlers, dbclick: handlers.dbclick ?? handlers.dblclick }
            : handlers;
          let drawOpts = "";
          if (typeof objValue.drawOpts === "string") {
            drawOpts = objValue.drawOpts;
          }
          updatePadEntry(pad, parsed, drawOpts, normalizedHandlers);
        }
      }
    } else if (dynamicPayload?.spectra?.obj) {
      const objValue = dynamicPayload.spectra.obj;
      const jsrootString = typeof objValue === "string" ? objValue : JSON.stringify(objValue);
      if (jsrootString.trim().startsWith("{")) {
        const parsed = jsrootParse(jsrootString);
        const handlers = objValue?.handlers;
        const normalizedHandlers = handlers
          ? { ...handlers, dbclick: handlers.dbclick ?? handlers.dblclick }
          : handlers;
        let drawOpts = "";
        if (typeof objValue.drawOpts === "string") {
          drawOpts = objValue.drawOpts;
        }
        updatePadEntry(spectraPad, parsed, drawOpts, normalizedHandlers);
      }
    }

    const objects: Array<{ key: string; parsed: any; handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any } }> = []


    Object.entries(dynamicPayload as Record<string, any>).forEach(([key, value]) => {
      // Skip map and spectra, already handled above
      if ((key === "map" || key === "spectra")) return;
      if (value && typeof value === "object" && "obj" in value) {
        const objValue = (value as { obj?: any }).obj
        if (!objValue) return

        const jsrootString = typeof objValue === "string" ? objValue : JSON.stringify(objValue)
        if (!jsrootString.trim().startsWith("{")) return

        const parsed = jsrootParse(jsrootString)
        // Handlers are now inside obj
        const handlers = objValue?.handlers
        const normalizedHandlers = handlers
          ? { ...handlers, dbclick: handlers.dbclick ?? handlers.dblclick }
          : handlers

        // drawOpts default is ""
        let drawOpts = ""
        // Override if present next to handlers
        if (typeof objValue.drawOpts === "string") {
          drawOpts = objValue.drawOpts
        }

        // Special logic: if appendToTab flag is present, append to previous arr
        const appendToTab = value.appendToTab || objValue.appendToTab
        // Debug output for appendToTab handling

        // Determine the correct pad key for appending
        let targetPad = null
        if (padModeRef.current === "fixed") {
          targetPad = (requestedPad && padIds.includes(requestedPad)) ? requestedPad : fixedPadRef.current
        } else if (padModeRef.current === "rotate") {
          // Use nextPadRef or fallback to first pad
          targetPad = nextPad || padIds[0]
        } else {
          targetPad = padIds[0]
        }
        if (appendToTab && targetPad) {
          // If the parsed object is a TList, append all its arr items
          const histArray = (parsed && parsed._typename === 'TList' && Array.isArray(parsed.arr)) ? parsed.arr : [parsed]
          setPadEntries(prev => {
            const prevEntry = prev[targetPad] || {}
            const prevArr = prevEntry.obj?.arr || []
            let newArr = Array.isArray(prevArr) ? [...prevArr] : []
            let appended = false
            histArray.forEach((hist: any) => {
              if (!newArr.length || newArr[newArr.length - 1]?.fName !== hist?.fName) {
                // ...removed debug log...
                newArr = [...newArr, hist]
                appended = true
                // ...removed debug log...
              }
            })
            // Use a TList-like wrapper for the array, preserving the original structure
            const tlist = {
              _typename: 'TList',
              arr: newArr,
              name: 'TList',
              opt: [null]
            }
            // If a new tab was appended, select it
            if (appended && typeof window !== 'undefined') {
              setTimeout(() => {
                const tabIndex = newArr.length - 1
                const tabId = `tab-${targetPad}-${tabIndex}`
                const evt = new CustomEvent('selectTab', { detail: { padId: targetPad, tabId } })
                window.dispatchEvent(evt)
              }, 0)
            }
            return {
              ...prev,
              [targetPad]: {
                obj: tlist,
                opts: drawOpts,
                handlers: normalizedHandlers,
              },
            }
          })
        } else {
          objects.push({ key, parsed, handlers: normalizedHandlers })
        }
      }
    })

    if (padModeRef.current === "rotate") {
      const activePads = selectedPads.length > 0 ? selectedPads : padIds
      objects.forEach(({ parsed, handlers }) => {
        // Find the index of nextPad in padIds or use the current nextPadIndexRef
        let startIndex = padIds.indexOf(nextPad)
        if (startIndex === -1) {
          startIndex = nextPadIndexRef.current
        }

        // Find next valid pad in the selected pads list
        let attempts = 0
        let targetPad = null
        let currentIndex = startIndex
        while (attempts < padIds.length && !targetPad) {
          const candidatePad = padIds[currentIndex]
          currentIndex = (currentIndex + 1) % padIds.length
          if (activePads.includes(candidatePad)) {
            targetPad = candidatePad
            nextPadIndexRef.current = currentIndex
          }
          attempts++
        }

        if (!targetPad) return

        // const drawOpts = "colz text"
        const drawOpts = ""
        updatePadEntry(targetPad, parsed, drawOpts, handlers)

        // Update next pad state for UI
        const nextIndex = nextPadIndexRef.current
        let nextAttempts = 0
        let foundNextPad = null
        let searchIndex = nextIndex
        while (nextAttempts < padIds.length && !foundNextPad) {
          const candidatePad = padIds[searchIndex]
          if (activePads.includes(candidatePad)) {
            foundNextPad = candidatePad
          }
          if (!foundNextPad) {
            searchIndex = (searchIndex + 1) % padIds.length
          }
          nextAttempts++
        }
        if (foundNextPad) {
          setNextPad(foundNextPad)
        }
      })
    } else if (padModeRef.current === "fixed") {
      // Use requested pad from websocket if available and valid, otherwise use fixed pad
      const targetPad = (requestedPad && padIds.includes(requestedPad)) ? requestedPad : fixedPadRef.current
      objects.forEach(({ parsed, handlers }) => {
        // const drawOpts = "colz text"
        const drawOpts = ""
        updatePadEntry(targetPad, parsed, drawOpts, handlers)
      })
    }
  }

  useNdmspcWebsocket(handleWebsocketMessage, { source: "Viewport" })
  // Example: workspaceConfig.spectra can now be used in UI
  // Update workspace schema definition in store when workspaceConfig changes
  const updateWorkspace = useStore((state: any) => state.updateWorkspace);
  useEffect(() => {
    if (workspaceConfig && workspaceId) {
      const workspaces = useStore.getState().workspaces;
      const ws = workspaces.find((w: any) => w.id === workspaceId);
      if (ws) {
        // Flatten 'schema' if present
        let configToMerge = { ...workspaceConfig };
        if (configToMerge.schema && typeof configToMerge.schema === 'object') {
          configToMerge = {
            ...configToMerge,
            ...configToMerge.schema
          };
          delete configToMerge.schema;
        }
        // Preserve property order from state.history if available
        let newProperties: Record<string, any> = {};
        const propsSource = (configToMerge.properties && typeof configToMerge.properties === "object")
          ? configToMerge.properties
          : configToMerge;
        // Try to get order from workspaceConfig.__history or workspaceConfig.history
        const historyArr = configToMerge.__history || configToMerge.history;
        if (Array.isArray(historyArr)) {
          // If history is available, use its order
          historyArr.forEach((entry: any) => {
            const key = typeof entry === 'string' ? entry : entry.name;
            if (propsSource[key]) {
              newProperties[key] = JSON.parse(JSON.stringify(propsSource[key]));
            }
          });
          // Add any remaining properties not in history
          Object.keys(propsSource).forEach((key) => {
            if (key === "group") return;
            if (!(key in newProperties) && propsSource[key] && typeof propsSource[key] === "object") {
              newProperties[key] = JSON.parse(JSON.stringify(propsSource[key]));
            } else if (propsSource[key] === null) {
              delete newProperties[key];
            }
          });
        } else {
          // Fallback: preserve previous logic (unordered)
          newProperties = { ...(ws.inspector?.properties || {}) };
          Object.keys(propsSource).forEach((key) => {
            if (key === "group") return;
            if (propsSource[key] && typeof propsSource[key] === "object") {
              newProperties[key] = JSON.parse(JSON.stringify(propsSource[key]));
            } else if (propsSource[key] === null) {
              delete newProperties[key];
            }
          });
        }
        const updatedWs = {
          ...ws,
          inspector: {
            ...ws.inspector,
            ...(configToMerge.group ? { group: configToMerge.group } : {}),
            properties: newProperties
          }
        };
        updateWorkspace(workspaceId, updatedWs);
      }
    }
  }, [workspaceConfig, workspaceId]);

  const clearPads = () => {
    if (!window.confirm('Are you sure you want to clear all pads?')) return;
    setPadEntries({});
    // Set all pad tabs to first entry and update workspace definition atomically
    if (workspaceId && padIds && padIds.length > 0) {
      const workspaces = useStore.getState().workspaces;
      const ws = workspaces.find((w: any) => w.id === workspaceId);
      if (ws) {
        const newPadTabs: Record<string, string> = {};
        padIds.forEach((padId) => {
          newPadTabs[padId] = `tab-${padId}-0`;
        });
        // Update workspace definition in store, replacing padTabs
        const updatedWorkspace = {
          ...ws,
          metadata: {
            ...ws.metadata,
            viewport: {
              ...ws.metadata.viewport,
              padTabs: newPadTabs
            }
          }
        };
        useStore.getState().updateWorkspace(workspaceId, updatedWorkspace);
      }
    }
  };

  return (
    <>
      <div className="p-3 md:p-4 border-b border-border/50 bg-muted/30 shrink-0">
        <div className="flex items-center justify-between gap-4">
          {/* Grid controls */}
          <div className="flex items-center gap-4">
            {/* Rows */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <Rows className="h-3 w-3 text-primary" />
                <span className="text-[9px] font-bold uppercase text-foreground">Rows:</span>
              </div>
              <button onClick={onRowsDecrease} className="p-1 rounded hover:bg-muted/50 transition-colors" disabled={gridRows === 1}>
                <Minus className="h-3 w-3" />
              </button>
              <span className="text-[10px] font-bold text-foreground min-w-[20px] text-center">{gridRows}</span>
              <button onClick={onRowsIncrease} className="p-1 rounded hover:bg-muted/50 transition-colors" disabled={gridRows === 5}>
                <Plus className="h-3 w-3" />
              </button>
            </div>
            {/* Columns */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <Columns className="h-3 w-3 text-primary" />
                <span className="text-[9px] font-bold uppercase text-foreground">Cols:</span>
              </div>
              <button onClick={onColsDecrease} className="p-1 rounded hover:bg-muted/50 transition-colors" disabled={gridCols === 1}>
                <Minus className="h-3 w-3" />
              </button>
              <span className="text-[10px] font-bold text-foreground min-w-[20px] text-center">{gridCols}</span>
              <button onClick={onColsIncrease} className="p-1 rounded hover:bg-muted/50 transition-colors" disabled={gridCols === 5}>
                <Plus className="h-3 w-3" />
              </button>
            </div>
            {/* Pad mode */}
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-bold uppercase text-foreground">Mode:</span>
              <Select value={padMode} onValueChange={v => setPadMode(v as 'fixed' | 'rotate')}>
                <SelectTrigger size="sm" className="h-6 text-[10px] px-2">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="rotate">Rotate</SelectItem>
                  <SelectItem value="fixed">Fixed</SelectItem>
                </SelectContent>
              </Select>
              {padMode === "rotate" && (
                <>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="h-6 text-[10px] px-2">
                        Pads ({selectedPads.length}/{padIds.length})
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-48">
                      {padIds.map((padId) => (
                        <DropdownMenuCheckboxItem
                          key={padId}
                          checked={selectedPads.includes(padId)}
                          onCheckedChange={checked => setSelectedPads(prev => checked ? [...prev, padId] : prev.filter(p => p !== padId))}
                        >
                          {padId}
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Select
                    value={nextPad}
                    onValueChange={value => {
                      setNextPad(value);
                      nextPadIndexRef.current = padIds.indexOf(value);
                    }}
                  >
                    <SelectTrigger size="sm" className="h-6 text-[10px] px-2 w-20">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {selectedPads.filter(pad => padIds.includes(pad)).map((padId) => (
                        <SelectItem key={padId} value={padId}>{padId}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              )}
              {padMode === "fixed" && (
                <Select value={fixedPad} onValueChange={setFixedPad}>
                  <SelectTrigger size="sm" className="h-6 text-[10px] px-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {padIds.map((padId) => (
                      <SelectItem key={padId} value={padId}>{padId}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
          {/* Pagination and max pads */}
          <div className="flex items-center gap-2">
            {totalPages > 1 && <>
              <button className="px-2 py-1 rounded border text-xs disabled:opacity-50" onClick={() => setPage(page - 1)} disabled={page === 0}>Prev</button>
              <span className="text-xs">Page {page + 1} / {totalPages}</span>
              <button className="px-2 py-1 rounded border text-xs disabled:opacity-50" onClick={() => setPage(page + 1)} disabled={page === totalPages - 1}>Next</button>
            </>}
            <div className="flex items-center gap-1">
              <span className="text-[9px] font-bold uppercase text-foreground">Max pads:</span>
              <input
                type="number"
                min={gridRows * gridCols}
                value={maxPads}
                onChange={e => onMaxPadsChange(Math.max(Number(e.target.value), gridRows * gridCols))}
                className="w-12 text-xs px-1 py-0.5 border rounded bg-background text-foreground"
                style={{ height: 22 }}
              />
              <button
                type="button"
                className="ml-1 px-2 py-0.5 rounded border text-xs bg-muted/30 hover:bg-muted/50 transition-colors"
                title="Reset max pads to rows × cols"
                onClick={() => {
                  skipAutoMaxPadsRef.current = true;
                  onMaxPadsChange(gridRows * gridCols);
                  setPadEntries(prev => {
                    const allowed = new Set(Array.from({ length: gridRows * gridCols }, (_, i) => `pad${i + 1}`));
                    return Object.fromEntries(Object.entries(prev).filter(([k]) => allowed.has(k)));
                  });
                  setSelectedPads(prev => prev.filter(padId => {
                    const idx = parseInt(padId.replace('pad', ''), 10);
                    return idx >= 1 && idx <= gridRows * gridCols;
                  }));
                  setNextPad(padIds[0] || "pad1");
                }}
              >
                Reset
              </button>
            </div>
            <button onClick={clearPads} className="p-1 rounded hover:bg-muted/50 transition-colors group" title="Reset all pads">
              <Trash2 className="h-3 w-3 text-muted-foreground group-hover:text-destructive" />
            </button>
          </div>
        </div>
      </div>
      <div
        className="flex-1 bg-card rounded-lg border border-border overflow-hidden"
        style={{
          display: "grid",
          gridTemplateRows: `repeat(${gridRows}, 1fr)`,
          gridTemplateColumns: `repeat(${gridCols}, 1fr)`,
          gap: "2px",
        }}
      >
        {pagedPadIds.map((padId) => (
          <ViewportPad
            key={`${padId}-${gridRows}-${gridCols}`}
            padId={padId}
            entry={padEntries[padId]}
            forceRemount={`${gridRows}-${gridCols}`}
            workspaceId={workspaceId}
          />
        ))}
      </div>
    </>
  );
}
