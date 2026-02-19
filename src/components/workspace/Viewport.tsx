import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Maximize2, Loader2, Columns, Rows, RotateCcw } from "lucide-react";
import { parse as jsrootParse, draw as jsrootDraw } from "jsroot";
import useNdmspcWebsocket from "../../hooks/useNdmspcWebsocket";
import { parseWebsocketMessage } from "../../lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { attachClickHandler, attachDblClickHandler, attachHoverHandler } from "./userHandlers";

interface ViewportProps {
  workspaceId: string;
  gridRows: number;
  gridCols: number;
  totalPads: number;
  padIds: string[];
  onRowsIncrease: () => void;
  onRowsDecrease: () => void;
  onColsIncrease: () => void;
  onColsDecrease: () => void;
}

interface ViewportPadProps {
  padId: string;
  entry?: { obj: any; opts: string; handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any } };
  forceRemount?: string;
}

// Move this outside ViewportPad so it persists across remounts
const lastActiveTabRef: { [padId: string]: string } = {};

function ViewportPad({ padId, entry, forceRemount }: ViewportPadProps) {
  const singleRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const arrayItems = useMemo(() => entry?.obj?.arr ?? null, [entry]);
  const [activeTab, setActiveTab] = useState<string>(() => {
    return lastActiveTabRef[padId] || `tab-${padId}-0`;
  });

  useEffect(() => {
    lastActiveTabRef[padId] = activeTab;
  }, [activeTab, padId]);

  useEffect(() => {
    singleRef.current = null;
    tabRefs.current = new Map();
    setActiveTab(lastActiveTabRef[padId] || `tab-${padId}-0`);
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
      .catch(() => {});
  };

  useEffect(() => {
    if (!entry || !singleRef.current || arrayItems?.length) return;
    const frame = requestAnimationFrame(() => {
      drawWithHandler(singleRef.current, entry.obj, entry.opts, entry?.handlers);
    });
    return () => cancelAnimationFrame(frame);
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

  if (arrayItems?.length) {
    return (
      <>
      <div
        id={padId}
        className="w-full h-full bg-background/50 border border-border/50 rounded-sm overflow-hidden relative flex flex-col"
      >
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsMaximized(true)}
          disabled={!entry}
          className="absolute top-1 right-1 z-10 h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
        >
          <Maximize2 className="h-3 w-3" />
        </Button>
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
          {arrayItems.map((item: any, index: number) => (
            <TabsContent
              key={`${padId}-content-${index}`}
              value={`tab-${padId}-${index}`}
              className="flex-1 mt-0 outline-none relative"
            >
              <div
                ref={(node) => {
                  const htmlNode = node as (HTMLDivElement & { __lastDrawnObj?: any }) | null;
                  if (htmlNode) {
                    tabRefs.current.set(index, htmlNode);
                    if (!htmlNode.__lastDrawnObj || htmlNode.__lastDrawnObj !== item) {
                      drawWithHandler(htmlNode, item, entry?.opts ?? "", item.handlers);
                      htmlNode.__lastDrawnObj = item;
                    }
                  } else {
                    tabRefs.current.delete(index);
                  }
                }}
                className="w-full h-full"
              />
              {isLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              )}
            </TabsContent>
          ))}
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
              {arrayItems.map((_: any, index: number) => (
                <TabsContent
                  key={`${padId}-max-content-${index}`}
                  value={`tab-${padId}-${index}`}
                  className="flex-1 mt-0 outline-none"
                >
                  <div
                    ref={(node) => {
                      if (isMaximized && node) {
                        maximizedTabRefs.current.set(index, node);
                      } else if (isMaximized) {
                        maximizedTabRefs.current.delete(index);
                      }
                    }}
                    className="w-full h-full"
                  />
                </TabsContent>
              ))}
            </Tabs>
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

  return (
    <>
    <div
      id={padId}
      className="w-full h-full bg-background/50 border border-border/50 rounded-sm overflow-hidden relative"
    >
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setIsMaximized(true)}
        disabled={!entry}
        className="absolute top-1 right-1 z-10 h-6 w-6 opacity-50 hover:opacity-100 disabled:opacity-20"
      >
        <Maximize2 className="h-3 w-3" />
      </Button>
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
  totalPads,
  padIds,
  onRowsIncrease,
  onRowsDecrease,
  onColsIncrease,
  onColsDecrease,
}: ViewportProps) {
  const [padEntries, setPadEntries] = useState<Record<string, { obj: any; opts: string; handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any } }>>({});

  // Clear pads when workspace changes
  useEffect(() => {
    setPadEntries({});
  }, [workspaceId]);
  const [padMode, setPadMode] = useState<string>("fixed");
  const [fixedPad, setFixedPad] = useState<string>(padIds[0] || "pad1");
  const [selectedPads, setSelectedPads] = useState<string[]>(padIds);
  const [nextPad, setNextPad] = useState<string>(padIds[0] || "pad1");
  const [contentPad, setContentPad] = useState<string>("pad2");
  const [resizeKey, setResizeKey] = useState(0);
  const nextPadIndexRef = useRef(0);
  const padModeRef = useRef(padMode);
  const fixedPadRef = useRef(fixedPad);
  const selectedPadsRef = useRef(selectedPads);
  const nextPadRef = useRef(nextPad);

  useEffect(() => {
    padModeRef.current = padMode;
  }, [padMode]);

  useEffect(() => {
    fixedPadRef.current = fixedPad;
  }, [fixedPad]);

  useEffect(() => {
    selectedPadsRef.current = selectedPads;
  }, [selectedPads]);

  useEffect(() => {
    nextPadRef.current = nextPad;
  }, [nextPad]);

  useEffect(() => {
    if (!padIds.includes(fixedPad)) {
      setFixedPad(padIds[0] || "pad1");
    }
  }, [padIds, fixedPad]);

  useEffect(() => {
    // Update selected pads when padIds change
    setSelectedPads(prev => {
      const validPads = prev.filter(p => padIds.includes(p));
      const newPads = padIds.filter(p => !prev.includes(p));
      return [...validPads, ...newPads];
    });
  }, [padIds]);

  useEffect(() => {
    // Update next pad when selected pads change or padIds change
    const activePads = selectedPads.length > 0 ? selectedPads : padIds;
    if (activePads.length > 0 && !activePads.includes(nextPad)) {
      setNextPad(activePads[0]);
    }
  }, [selectedPads, padIds, nextPad]);

  useEffect(() => {
    // Handle window resize to trigger redraws
    let resizeTimer: number;
    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        setResizeKey(prev => prev + 1);
      }, 150);
    };
    
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(resizeTimer);
    };
  }, []);

  const updatePadEntry = (padId: string, obj: any, opts: string, handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any }) => {
    setPadEntries((prev) => ({
      ...prev,
      [padId]: { obj, opts, handlers },
    }));
  };

  const handleWebsocketMessage = (data: any) => {
    // Only print the payload received by the Viewport
    const { parsedJson } = parseWebsocketMessage(data);
    if (parsedJson && parsedJson.payload) {
      // ...removed debug log...
    }
    if (!parsedJson || parsedJson.event !== "ngnt") {
      return;
    }

    // ...removed debug log...

    const dynamicPayload = parsedJson?.payload ?? parsedJson?.data ?? parsedJson?.message;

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

    // Extract mapping pad name from map data if available
    let requestedPad = null;
    if (dynamicPayload?.map?.mappingPad) {
      requestedPad = dynamicPayload.map.mappingPad
    }

    // Extract contentPad from map data
    if (dynamicPayload?.map?.contentPad) {
      setContentPad(dynamicPayload.map.contentPad)
    }

    const objects: Array<{ key: string; parsed: any; handlers?: { click?: any; dbclick?: any; dblclick?: any; hover?: any } }> = []

    Object.entries(dynamicPayload as Record<string, any>).forEach(([key, value]) => {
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
        // Determine the correct pad key for appending
        let targetPad = null
        if (padModeRef.current === "fixed") {
          targetPad = (requestedPad && padIds.includes(requestedPad)) ? requestedPad : fixedPadRef.current
        } else if (padModeRef.current === "rotate") {
          // Use nextPadRef or fallback to first pad
          targetPad = nextPadRef.current || padIds[0]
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
              if (!newArr.length || newArr[newArr.length-1]?.fName !== hist?.fName) {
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
      const activePads = selectedPadsRef.current.length > 0 ? selectedPadsRef.current : padIds
      objects.forEach(({ parsed, handlers }) => {
        // Find the index of nextPad in padIds or use the current nextPadIndexRef
        let startIndex = padIds.indexOf(nextPadRef.current)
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

  const clearPads = () => {
    if (!window.confirm('Are you sure you want to clear all pads?')) return
    setPadEntries({})
    setResizeKey(prev => prev + 1)
  }

  return (
    <>
      <div className="p-3 md:p-4 border-b border-border/50 bg-muted/30 shrink-0">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <Rows className="h-3 w-3 text-primary" />
                <span className="text-[9px] font-bold uppercase text-foreground">Rows:</span>
              </div>
              <button
                onClick={onRowsDecrease}
                className="p-1 rounded hover:bg-muted/50 transition-colors"
                disabled={gridRows === 1}
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="text-[10px] font-bold text-foreground min-w-[20px] text-center">{gridRows}</span>
              <button
                onClick={onRowsIncrease}
                className="p-1 rounded hover:bg-muted/50 transition-colors"
                disabled={gridRows === 5}
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <Columns className="h-3 w-3 text-primary" />
                <span className="text-[9px] font-bold uppercase text-foreground">Cols:</span>
              </div>
              <button
                onClick={onColsDecrease}
                className="p-1 rounded hover:bg-muted/50 transition-colors"
                disabled={gridCols === 1}
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="text-[10px] font-bold text-foreground min-w-[20px] text-center">{gridCols}</span>
              <button
                onClick={onColsIncrease}
                className="p-1 rounded hover:bg-muted/50 transition-colors"
                disabled={gridCols === 5}
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[9px] font-bold uppercase text-foreground">Mode:</span>
              <Select value={padMode} onValueChange={setPadMode}>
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
                        onCheckedChange={(checked) => {
                          setSelectedPads(prev => 
                            checked 
                              ? [...prev, padId]
                              : prev.filter(p => p !== padId)
                          );
                        }}
                      >
                        {padId}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Select 
                  value={nextPad} 
                  onValueChange={(value) => {
                    setNextPad(value)
                    nextPadIndexRef.current = padIds.indexOf(value)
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

          <div className="flex items-center gap-2">
            <span className="text-[9px] text-muted-foreground">Total pads: {totalPads}</span>
            <button
              onClick={clearPads}
              className="p-1 rounded hover:bg-muted/50 transition-colors group"
              title="Reset all pads"
            >
              <RotateCcw className="h-3 w-3 text-muted-foreground group-hover:text-destructive" />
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
        {padIds.map((padId) => (
          <ViewportPad key={`${padId}-${gridRows}-${gridCols}-${resizeKey}`} padId={padId} entry={padEntries[padId]} forceRemount={`${gridRows}-${gridCols}-${resizeKey}`} />
        ))}
      </div>
    </>
  );
}
