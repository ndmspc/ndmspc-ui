import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Maximize2, Loader2 } from "lucide-react";
import { parse as jsrootParse, redraw as jsrootRedraw } from "jsroot";
import useNdmspcWebsocket from "../../hooks/useNdmspcWebsocket";
import { parseWebsocketMessage } from "../../lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "../ui/dropdown-menu";

interface ViewportProps {
  gridRows: number;
  gridCols: number;
  totalPads: number;
  padIds: string[];
  onRowsIncrease: () => void;
  onRowsDecrease: () => void;
  onColsIncrease: () => void;
  onColsDecrease: () => void;
}

const padObjectsCache: Record<string, { obj: any; opts: string }> = {};

interface ViewportPadProps {
  padId: string;
  entry?: { obj: any; opts: string };
}

function ViewportPad({ padId, entry }: ViewportPadProps) {
  const singleRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const arrayItems = useMemo(() => entry?.obj?.arr ?? null, [entry]);
  const [activeTab, setActiveTab] = useState<string>(`tab-${padId}-0`);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const maximizedRef = useRef<HTMLDivElement | null>(null);
  const maximizedTabRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());

  useEffect(() => {
    if (!entry || !singleRef.current || arrayItems?.length) return;
    const frame = requestAnimationFrame(() => {
      if (singleRef.current) {
        jsrootRedraw(singleRef.current, entry.obj, entry.opts);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [entry, arrayItems]);

  useEffect(() => {
    if (!entry || !arrayItems?.length) return;
    const activeIndex = parseInt(activeTab.split('-').pop() || '0', 10);
    const frame = requestAnimationFrame(() => {
      const container = tabRefs.current.get(activeIndex);
      if (!container) return;
      jsrootRedraw(container, arrayItems[activeIndex], entry.opts);
    });
    return () => cancelAnimationFrame(frame);
  }, [activeTab, entry, arrayItems]);

  useEffect(() => {
    if (!isMaximized || !entry) return;
    
    setIsLoading(true);
    const timer = setTimeout(() => {
      console.log("[Viewport] Drawing to maximized view", { arrayItems, entry });
      
      if (arrayItems?.length) {
        const activeIndex = parseInt(activeTab.split('-').pop() || '0', 10);
        const container = maximizedTabRefs.current.get(activeIndex);
        if (!container) {
          console.log("[Viewport] maximizedTabRef not ready for index", activeIndex);
          setIsLoading(false);
          return;
        }
        jsrootRedraw(container, arrayItems[activeIndex], entry.opts);
      } else {
        if (!maximizedRef.current) {
          console.log("[Viewport] maximizedRef not ready");
          setIsLoading(false);
          return;
        }
        jsrootRedraw(maximizedRef.current, entry.obj, entry.opts);
      }
      setIsLoading(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [isMaximized, entry, arrayItems, activeTab]);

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
              >
                {item?.fName ? String(item.fName) : `Tab ${index + 1}`}
              </TabsTrigger>
            ))}
          </TabsList>
          {arrayItems.map((_item: any, index: number) => (
            <TabsContent
              key={`${padId}-content-${index}`}
              value={`tab-${padId}-${index}`}
              className="flex-1 mt-0 outline-none relative"
            >
              <div
                ref={(node) => {
                  if (node) {
                    tabRefs.current.set(index, node);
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
                  >
                    {item?.fName ? String(item.fName) : `Tab ${index + 1}`}
                  </TabsTrigger>
                ))}
              </TabsList>
              {arrayItems.map((_item: any, index: number) => (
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
  gridRows,
  gridCols,
  totalPads,
  padIds,
  onRowsIncrease,
  onRowsDecrease,
  onColsIncrease,
  onColsDecrease,
}: ViewportProps) {
  const padObjectsRef = useRef(padObjectsCache);
  const [padEntries, setPadEntries] = useState<Record<string, { obj: any; opts: string }>>(() => ({
    ...padObjectsRef.current,
  }));
  const [padMode, setPadMode] = useState<string>("rotate");
  const [fixedPad, setFixedPad] = useState<string>(padIds[0] || "pad1");
  const [selectedPads, setSelectedPads] = useState<string[]>(padIds);
  const [nextPad, setNextPad] = useState<string>(padIds[0] || "pad1");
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

  const updatePadEntry = (padId: string, obj: any, opts: string) => {
    padObjectsRef.current[padId] = { obj, opts };
    setPadEntries((prev) => ({
      ...prev,
      [padId]: { obj, opts },
    }));
  };

  const handleWebsocketMessage = (data: any) => {
    const { parsedJson } = parseWebsocketMessage(data);

    if (!parsedJson || parsedJson.event !== "ngnt") {
      return;
    }

    const dynamicPayload = parsedJson?.payload ?? parsedJson?.data ?? parsedJson?.message;

    if (!dynamicPayload || typeof dynamicPayload !== "object") {
      return;
    }

    const objects: Array<{ key: string; parsed: any }> = [];

    Object.entries(dynamicPayload as Record<string, any>).forEach(([key, value]) => {
      if (value && typeof value === "object" && "obj" in value) {
        const objValue = (value as { obj?: any }).obj;
        
        if (!objValue) return;

        const jsrootString = typeof objValue === "string" ? objValue : JSON.stringify(objValue);
        if (!jsrootString.trim().startsWith("{")) return;

        const parsed = jsrootParse(jsrootString);
        objects.push({ key, parsed });
      }
    });

    if (padModeRef.current === "rotate") {
      const activePads = selectedPadsRef.current.length > 0 ? selectedPadsRef.current : padIds;
      objects.forEach(({ parsed }) => {
        // Find the index of nextPad in padIds or use the current nextPadIndexRef
        let startIndex = padIds.indexOf(nextPadRef.current);
        if (startIndex === -1) {
          startIndex = nextPadIndexRef.current;
        }
        
        // Find next valid pad in the selected pads list
        let attempts = 0;
        let targetPad = null;
        let currentIndex = startIndex;
        
        while (attempts < padIds.length && !targetPad) {
          const candidatePad = padIds[currentIndex];
          currentIndex = (currentIndex + 1) % padIds.length;
          if (activePads.includes(candidatePad)) {
            targetPad = candidatePad;
            nextPadIndexRef.current = currentIndex;
          }
          attempts++;
        }
        
        if (!targetPad) return;

        const drawOpts = "colz text";
        updatePadEntry(targetPad, parsed, drawOpts);
        
        // Update next pad state for UI
        const nextIndex = nextPadIndexRef.current;
        let nextAttempts = 0;
        let foundNextPad = null;
        let searchIndex = nextIndex;
        while (nextAttempts < padIds.length && !foundNextPad) {
          const candidatePad = padIds[searchIndex];
          if (activePads.includes(candidatePad)) {
            foundNextPad = candidatePad;
          }
          if (!foundNextPad) {
            searchIndex = (searchIndex + 1) % padIds.length;
          }
          nextAttempts++;
        }
        if (foundNextPad) {
          setNextPad(foundNextPad);
        }
      });
    } else if (padModeRef.current === "fixed") {
      console.log("[Viewport] Fixed mode - drawing to pad:", fixedPadRef.current);
      objects.forEach(({ parsed }) => {
        const drawOpts = "colz text";
        updatePadEntry(fixedPadRef.current, parsed, drawOpts);
      });
    }
  };

  useNdmspcWebsocket(handleWebsocketMessage, { source: "Viewport" });

  useEffect(() => {
    setPadEntries((prev) => {
      const next: Record<string, { obj: any; opts: string }> = {};
      padIds.forEach((padId) => {
        if (padObjectsRef.current[padId]) {
          next[padId] = padObjectsRef.current[padId];
        }
      });
      return Object.keys(next).length ? next : prev;
    });
  }, [padIds]);

  return (
    <>
      <div className="p-3 md:p-4 border-b border-border/50 bg-muted/30 shrink-0">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-bold uppercase text-foreground">Rows:</span>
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
              <span className="text-[9px] font-bold uppercase text-foreground">Cols:</span>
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

          <span className="text-[9px] text-muted-foreground">Total pads: {totalPads}</span>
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
          <ViewportPad key={`${padId}-${gridRows}-${gridCols}-${resizeKey}`} padId={padId} entry={padEntries[padId]} />
        ))}
      </div>
    </>
  );
}
