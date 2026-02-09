import React, { useState, useRef, useEffect, useCallback } from "react";
import { Canvas } from "@react-three/fiber";
import { useStore } from "../../store/useStore";
import {
  Box as LucideBox,
  LayoutDashboard,
  Minimize2,
  Database,
  X,
} from "lucide-react";

// Components
import { Rail } from "../layout/Rail";
import { Inspector } from "../inspection/Inspector";
import { Workspace } from "../layout/Workspace";
import { Scene } from "../visualization/Scene";
import { TopHeader } from "../layout/Header";
import { StateManager } from "../store/StateManager";
import { Button } from "../ui/button";

// Data
import { LOADER_WORKSPACE } from "../../data/schemas";

export function NdmspcNgntApp() {
  const { workspaces, liveConfigs, addWorkspace, updateConfig } = useStore();

  // --- STATE MANAGEMENT ---
  const [activeWorkspace, setActiveWorkspace] = useState<any>(workspaces[0]);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isSpatialMode, setIsSpatialMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showStateRegistry, setShowStateRegistry] = useState(false);

  // Resizable Logic
  const [inspectorWidth, setInspectorWidth] = useState<number | null>(null);
  const isResizing = useRef(false);

  const viewportRef = useRef<HTMLDivElement>(null);

  // Loader states
  const [url, setUrl] = useState("");
  const [isLoading] = useState(false);
  const [error] = useState<string | null>(null);

  const mockUser = {
    fullName: "Mvala Architect",
    email: "mvala@f3f-ngnt.io",
    username: "admin_mvala",
    roles: ["Super_User"],
  };

  // --- HANDLERS ---
  const handleFormChange = (data: any) => {
    updateConfig(activeWorkspace.id, data);
  };

  const handleExport = useCallback((workspaceId: string) => {
    const ws = workspaces.find(w => w.id === workspaceId);
    const config = liveConfigs[workspaceId];
    if (!ws || !config) return;

    const exportData = JSON.parse(JSON.stringify(ws));
    const inject = (props: any, values: any) => {
      Object.keys(props).forEach(k => {
        if (props[k].type === 'object') inject(props[k].properties || {}, values[k] || {});
        else props[k].default = values[k];
      });
    };
    inject(exportData.properties, config);

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const fileName = `${ws.title.replace(/\s+/g, '_').toLowerCase()}.json`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
  }, [workspaces, liveConfigs]);

  const toggleFullscreen = () => {
    if (!viewportRef.current) return;
    !document.fullscreenElement ? viewportRef.current.requestFullscreen() : document.exitFullscreen();
  };

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const resize = useCallback((e: MouseEvent) => {
    if (!isResizing.current) return;
    const newWidth = e.clientX - 72;
    if (newWidth > 200 && newWidth < 900) setInspectorWidth(newWidth);
  }, []);

  useEffect(() => {
    const stopResizing = () => {
      isResizing.current = false;
      document.body.style.cursor = "default";
    };
    window.addEventListener("mousemove", resize);
    window.addEventListener("mouseup", stopResizing);
    return () => {
      window.removeEventListener("mousemove", resize);
      window.removeEventListener("mouseup", stopResizing);
    };
  }, [resize]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        const newWs = { id: json.id || `c-${Date.now()}`, title: json.title || "Uploaded", ...json };
        addWorkspace(newWs);
        setActiveWorkspace(newWs);
      } catch (err) { alert("Invalid JSON"); }
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex h-screen w-full bg-background text-foreground transition-colors duration-300 relative overflow-hidden font-sans">

      {/* 1. SIDEBAR RAIL */}
      <aside className={`border-r border-border flex transition-all duration-300 ease-in-out bg-card z-30 ${isExpanded && !isSpatialMode ? "w-auto" : "w-[72px]"}`}>
        <div className="flex flex-col h-full shrink-0 border-r border-border/50">
          <div className="flex flex-col items-center py-4 border-b border-border/50 gap-2">
            <Button variant="ghost" size="icon" onClick={() => setIsSpatialMode(!isSpatialMode)} className={`h-10 w-10 rounded-xl transition-all ${isSpatialMode ? "bg-primary text-primary-foreground shadow-lg" : "opacity-50 hover:opacity-100"}`}>
              {isSpatialMode ? <LayoutDashboard size={18} /> : <LucideBox size={18} />}
            </Button>
          </div>
          <Rail isExpanded={isExpanded} setIsExpanded={setIsExpanded} activeWorkspaceId={activeWorkspace.id} setActiveWorkspace={setActiveWorkspace} dynamicSchemas={workspaces} loaderWorkspace={LOADER_WORKSPACE} />
        </div>

        {/* 2D INSPECTOR PANEL */}
        {!isSpatialMode && isExpanded && (
          <div
            style={{ width: inspectorWidth ? `${inspectorWidth}px` : "fit-content", minWidth: "280px", maxWidth: "850px" }}
            className="flex flex-col shrink-0 relative group h-full"
          >
            <Inspector
              activeWorkspace={activeWorkspace}
              onFormChange={handleFormChange}
              onExport={handleExport}
              initialValues={liveConfigs[activeWorkspace.id]}
              onFileUpload={handleFileUpload}
            />
            <div onMouseDown={() => { isResizing.current = true; document.body.style.cursor = "col-resize"; }} className="absolute -right-1 top-0 w-2 h-full cursor-col-resize z-50 group-hover:bg-primary/10 transition-colors" />
          </div>
        )}
      </aside>

      {/* 2. MAIN VIEWPORT */}
      <main className="flex-1 relative bg-muted/20">
        <div ref={viewportRef} className={`w-full h-full relative overflow-hidden transition-all duration-500 shadow-inner flex flex-col bg-background ${isFullscreen ? "rounded-none p-0" : "rounded-xl border border-border"}`}>

          <div className="flex items-center justify-between p-3 border-b border-border/40 bg-background/80 backdrop-blur-md z-[100] w-full shrink-0">
            <div className="flex items-center gap-3 pl-2">
              <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              <span className="text-[10px] font-black uppercase tracking-widest text-foreground/70 truncate max-w-[150px]">{activeWorkspace.title}</span>
              <div className="h-4 w-[1px] bg-border mx-1" />
              <Button variant="ghost" onClick={() => setShowStateRegistry(!showStateRegistry)} className="h-6 px-2 gap-2 text-[9px] uppercase font-bold text-muted-foreground hover:text-primary">
                <Database size={12} /> Registry
              </Button>
            </div>
            <TopHeader />
          </div>

          <div className="flex-1 relative overflow-hidden">
            {showStateRegistry && (
              <div className="absolute inset-4 z-[110] animate-in zoom-in-95 fade-in duration-200">
                <div className="relative h-full">
                  <Button variant="ghost" size="icon" onClick={() => setShowStateRegistry(false)} className="absolute top-2 right-2 z-[120] h-8 w-8 bg-background shadow-xl rounded-full border border-border/50"><X size={14} /></Button>
                  <StateManager onExport={handleExport} />
                </div>
              </div>
            )}

            <div className="absolute inset-0 z-0">
              <Canvas gl={{ antialias: true, alpha: true }} onCreated={({ gl }) => gl.setClearColor(0x000000, 0)} camera={{ position: [5, 2, 5], fov: 45 }}>
                <Scene
                  isSpatialMode={isSpatialMode}
                  isExpanded={isExpanded}
                  activeWorkspace={activeWorkspace}
                  liveJson={liveConfigs[activeWorkspace.id]} // Passing store state to 3D
                  onFormChange={handleFormChange}
                  user={mockUser}
                  onFileUpload={handleFileUpload}
                  onExport={handleExport}
                  url={url} setUrl={setUrl} isLoading={isLoading} error={error}
                />
              </Canvas>
            </div>

            {!isSpatialMode && (
              <div className="absolute inset-0 z-40 pointer-events-none p-4">
                <div className="pointer-events-auto h-full w-full flex flex-col">
                  <Workspace liveJson={liveConfigs[activeWorkspace.id]} activeTitle={activeWorkspace.title} />
                </div>
              </div>
            )}

            <div className="absolute bottom-6 right-6 z-[100] pointer-events-auto">
              <Button variant="outline" size="icon" onClick={toggleFullscreen} className="bg-background/80 backdrop-blur-md rounded-full h-10 w-10 shadow-xl border-border/50 transition-transform active:scale-90"><Minimize2 size={18} /></Button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

