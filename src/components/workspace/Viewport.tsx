import { useStore } from '../../store/useStore';
import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Maximize2, Loader2, Columns, Rows, Trash2 } from "lucide-react";
import { parse as jsrootParse, draw as jsrootDraw } from "jsroot";
import useNdmspcWebsocket from "../../hooks/useNdmspcWebsocket";
import { parseWebsocketMessage } from "../../lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { attachClickHandler, attachDblClickHandler, attachHoverHandler } from "./userHandlers";
import { Canvas } from '@react-three/fiber';
import { Scene } from "@/components/visualization/Scene.tsx";
import { histogramSubjectGet } from '@ndmspc/ndmvr';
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
  sceneProps?: Record<string, any>;
}

// Move this outside ViewportPad so it persists across remounts


function ViewportPad({ padId, entry, forceRemount, workspaceId, sceneProps }: ViewportPadProps) {
  const updateViewportPadTab = useStore((state) => state.updateViewportPadTab);
  const workspace = useStore((state) => state.workspaces.find(ws => ws.id === workspaceId));
  const viewportPadTabs = workspace?.metadata?.viewport?.padTabs || {};
  const singleRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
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
  const [tab3DMode, setTab3DMode] = useState<Record<number, boolean>>({});

  // Use ResizeObserver to redraw JSROOT when tab content size changes
  const resizeObservers = useRef<Map<number, ResizeObserver>>(new Map());

  // Debounced redraw for ResizeObserver
  function debounce(fn: (...args: any[]) => void, delay: number) {
    let timer: any;
    return (...args: any[]) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  useEffect(() => {
    if (!arrayItems?.length || !entry) return;
    arrayItems.forEach((item: any, index: number) => {
      const container = tabRefs.current.get(index);
      if (!container) return;
      // Clean up previous observer
      if (resizeObservers.current.has(index)) {
        resizeObservers.current.get(index)?.disconnect();
        resizeObservers.current.delete(index);
      }
      // Debounced redraw function for this tab
      const debouncedRedraw = debounce(() => {
        if (container.clientWidth > 0 && container.clientHeight > 0 && !tab3DMode[index]) {
          container.innerHTML = '';
          drawWithHandler(container, item, entry.opts, item?.handlers);
        }
      }, 200);
      const observer = new ResizeObserver((entries) => {
        for (const entryObs of entries) {
          if (entryObs.contentRect.width > 0 && entryObs.contentRect.height > 0 && !tab3DMode[index]) {
            debouncedRedraw();
          }
        }
      });
      observer.observe(container);
      resizeObservers.current.set(index, observer);
    });
    // Explicitly draw the active tab after switching — the ResizeObserver may not
    // fire if the container already has its final size when it becomes visible.
    const activeIndex = parseInt(activeTab.split('-').pop() || '0', 10);
    const activeItem = arrayItems[activeIndex];
    const activeContainer = tabRefs.current.get(activeIndex);
    let frame = null;
    if (activeContainer && activeItem && !tab3DMode[activeIndex]) {
      frame = requestAnimationFrame(() => {
        if (activeContainer.clientWidth > 0 && activeContainer.clientHeight > 0) {
          activeContainer.innerHTML = '';
          drawWithHandler(activeContainer, activeItem, entry.opts, activeItem?.handlers);
        }
      });
    }
    // Cleanup on unmount or arrayItems change
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      resizeObservers.current.forEach((observer) => observer.disconnect());
      resizeObservers.current.clear();
    };
  }, [arrayItems, entry, activeTab]);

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
  const [isMaximized, setIsMaximized] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const maximizedRef = useRef<HTMLDivElement | null>(null);
  const maximizedTabRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());

  // Draw with handlers from the specific item (for arrayItems), or from entry for single object
  const drawWithHandler = (container: HTMLDivElement | null, obj: any, opts: string, handlers?: any) => {
    if (!container) return;
    container.innerHTML = '';
    jsrootDraw(container, obj, opts)
      .then((painter: any) => {
        attachClickHandler(painter, handlers?.click);
        attachDblClickHandler(painter, handlers?.dbclick);
        attachHoverHandler(painter, handlers?.hover);
      })
      .catch(() => { });
  };

  useEffect(() => {
    if (!entry || !singleRef.current || arrayItems?.length) return;
    const container = singleRef.current;
    // Always draw immediately if possible
    if (container.clientWidth > 0 && container.clientHeight > 0) {
      container.innerHTML = '';
      drawWithHandler(container, entry.obj, entry.opts, entry?.handlers);
    }
    // Also use ResizeObserver to catch late layout
    const observer = new ResizeObserver((entries) => {
      for (const entryObs of entries) {
        if (entryObs.contentRect.width > 0 && entryObs.contentRect.height > 0) {
          container.innerHTML = '';
          drawWithHandler(container, entry.obj, entry.opts, entry?.handlers);
        }
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [entry, arrayItems]);

  // Removed redundant drawWithHandler call for arrayItems to avoid double drawing

  useEffect(() => {
    if (!isMaximized || !entry) return;
    setIsLoading(true);
    const timer = setTimeout(() => {
      if (arrayItems?.length) {
        const activeIndex = parseInt(activeTab.split('-').pop() || '0', 10);
        const container = maximizedTabRefs.current.get(activeIndex);
        drawWithHandler(
          container || null,
          arrayItems[activeIndex],
          entry.opts,
          arrayItems[activeIndex]?.handlers
        );
      } else {
        drawWithHandler(maximizedRef.current, entry.obj, entry.opts, entry?.handlers);
      }
      setIsLoading(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [isMaximized, entry, arrayItems, activeTab]);

  // Always call hooks at the top level
  // Remove the above effect and instead attach handlers in the ref callback below

  // ...existing code...

  function handle3D(index: number, item: any) {
    setTab3DMode(prev => {
      console.log(prev);
      const newMode = { ...prev, [index]: !prev[index] };

      if (!newMode[index]) {
        const container = tabRefs.current.get(index) ?? null;
        drawWithHandler(container, item, entry?.opts ?? "", item.handlers);
      }
      return newMode;
    });
  }

  if (arrayItems?.length) {
    return (
      <>
        <div
          id={padId}
          className="w-full h-full bg-background/50 border border-border/50 rounded-sm overflow-hidden relative flex flex-col"
        >
          <div className="absolute top-1 right-1 z-10 flex gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsMaximized(true)}
              disabled={!entry}
              className="h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
              title="Maximize"
            >
              <Maximize2 className="h-3 w-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                // Clear this pad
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
          {/* Debug log removed */}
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
              const is3D = item.obj3d !== undefined;
              return (
                <TabsContent
                  key={`${padId}-content-${index}`}
                  value={`tab-${padId}-${index}`}
                  className="flex-1 mt-0 outline-none relative"
                >
                  {is3D && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        handle3D(index, item);
                      }}
                      disabled={!entry}
                      className="absolute top-[0px] right-[5px] z-[1000] h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
                      title="Change mode"
                    >
                      {tab3DMode[index] ? '2D' : '3D'}
                    </Button>
                  )}

                  {tab3DMode[index]
                    ? (
                      <Canvas
                        frameloop="always"
                        gl={{ antialias: true, alpha: true }}
                        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
                        camera={{ position: [5, 2, 5], fov: 45 }}
                        style={{ width: "100%", height: "100%" }}
                      >
                        <Scene
                          isSpatialMode={true}
                          {...sceneProps}
                        />
                      </Canvas>

                    )
                    : (
                      <div
                        ref={(node) => {
                          if (node) {
                            tabRefs.current.set(index, node);
                            // Only redraw if the object to be drawn has changed
                            const activeTabValue = `tab-${padId}-${index}`;
                            if (activeTab === activeTabValue && !tab3DMode[index]) {
                              // Use a property on the node to track last drawn object
                              const nodeAny = node as any;
                              if (!nodeAny.__lastDrawnObj || nodeAny.__lastDrawnObj !== item) {
                                node.innerHTML = '';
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

                  {isLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    </div>
                  )}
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
        <Dialog open={isMaximized} onOpenChange={setIsMaximized}>
          <DialogContent className="!w-[90vw] h-[90vh] !max-w-[90vw] p-0 gap-0 flex flex-col">
            <DialogHeader className="px-6 py-4">
              <DialogTitle>{padId} - Maximized</DialogTitle>
            </DialogHeader>
            <div className="flex-1 px-6 pb-6 min-h-0 relative">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full h-full flex flex-col">
                <TabsList className="h-8 rounded-md bg-background/70 mb-2">
                  {arrayItems.map((item: any, index: number) => (
                    <TabsTrigger
                      key={`${padId}-max-trigger-${index}`}
                      value={`tab-${padId}-${index}`}
                      className="px-4 text-xs font-semibold"
                      onClick={() => handleTabClick(index)}
                    >
                      {item && typeof item === 'object' && 'fName' in item && item.fName ? String(item.fName) : `Tab ${index + 1}`}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {arrayItems.map((item: any, index: number) => {
                  const is3D = item.obj3d !== undefined;
                  return (
                    <TabsContent
                      key={`${padId}-max-content-${index}`}
                      value={`tab-${padId}-${index}`}
                      className="flex-1 mt-0 outline-none relative"
                    >
                      {is3D && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            handle3D(index, item);
                          }}
                          disabled={!entry}
                          className="absolute top-[0px] right-[5px] z-[1000] h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
                          title="Change mode"
                        >
                          {tab3DMode[index] ? '2D' : '3D'}
                        </Button>
                      )}
                      {tab3DMode[index]
                        ? (
                          // <Canvas
                          //   frameloop="always"
                          //   gl={{ antialias: true, alpha: true }}
                          //   onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
                          //   camera={{ position: [5, 2, 5], fov: 45 }}
                          //   style={{ width: "100%", height: "100%" }}
                          // >
                          //   <Scene
                          //     isSpatialMode={true}
                          //     {...sceneProps}
                          //   />
                          // </Canvas>
                          <></>
                        )
                        : (
                          <div
                            ref={(node) => {
                              if (isMaximized && node) {
                                maximizedTabRefs.current.set(index, node);
                              } else if (isMaximized) {
                                maximizedTabRefs.current.delete(index);
                              }
                            }}
                            className="w-full h-full"
                          />)}
                      {isLoading && (
                        <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm">
                          <Loader2 className="h-8 w-8 animate-spin text-primary" />
                        </div>
                      )}
                    </TabsContent>
                  )
                })}
              </Tabs>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <>
      <div
        id={padId}
        className="w-full h-full bg-background/50 border border-border/50 rounded-sm overflow-hidden relative"
      >
        <div className="absolute top-1 right-1 z-10 flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsMaximized(true)}
            disabled={!entry}
            className="h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
            title="Maximize"
          >
            <Maximize2 className="h-3 w-3" />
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
      <Dialog open={isMaximized} onOpenChange={setIsMaximized}>
        <DialogContent className="!w-[90vw] h-[90vh] !max-w-[90vw] p-0 gap-0 flex flex-col">
          <DialogHeader className="p-6 pb-4">
            <DialogTitle>{padId} - Maximized</DialogTitle>
          </DialogHeader>
          <div className="flex-1 px-6 pb-6 min-h-0 relative">
            <div ref={maximizedRef} className="w-full h-full" />
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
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
  sceneProps
}: ViewportProps) {
  const padsPerPage = gridRows * gridCols;
  const [page, setPage] = useState(0);
  const [padEntries, setPadEntries] = useState<Record<string, { obj: any; opts: string; handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any } }>>({});
  const [padMode, setPadMode] = useState<'fixed' | 'rotate'>("fixed");
  const [fixedPad, setFixedPad] = useState<string>(padIds[0] || "pad1");
  const [selectedPads, setSelectedPads] = useState<string[]>(padIds);
  const [nextPad, setNextPad] = useState<string>(padIds[0] || "pad1");
  const [contentPad, setContentPad] = useState<string>("pad2");
  const [resizeKey, setResizeKey] = useState(0);
  const [workspaceConfig, setWorkspaceConfig] = useState<any>({}); // <-- NEW STATE
  const nextPadIndexRef = useRef(0);
  const padModeRef = useRef(padMode);
  const fixedPadRef = useRef(fixedPad);
  const skipAutoMaxPadsRef = useRef(false);
  const pagedPadIds = padIds.slice(page * padsPerPage, (page + 1) * padsPerPage);
  const totalPages = Math.ceil(padIds.length / padsPerPage);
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

  useEffect(() => {
    // Redraw on window resize
    let resizeTimer: number;
    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => setResizeKey(prev => prev + 1), 150);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(resizeTimer);
    };
  }, []);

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
    setResizeKey(prev => prev + 1);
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
            key={`${padId}-${gridRows}-${gridCols}-${resizeKey}`}
            padId={padId}
            entry={padEntries[padId]}
            forceRemount={`${gridRows}-${gridCols}-${resizeKey}`}
            workspaceId={workspaceId}
            sceneProps={sceneProps}
          />
        ))}
      </div>
    </>
  );
}
