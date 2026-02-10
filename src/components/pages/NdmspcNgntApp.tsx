import React, { useState, useRef, useEffect, useCallback } from "react";
import { Canvas } from "@react-three/fiber";
import { useStore } from "../../store/useStore";
import { brokerManagerGet } from "@ndmspc/ndmvr";
import {
  Box as LucideBox,
  LayoutDashboard,
  Minimize2,
  Database,
  X,
  Menu,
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

const apiUrl = import.meta.env.VITE_NDMSPC_API_URL || "http://localhost:8080/api";

export function NdmspcNgntApp() {
  const heartbeatTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const HEARTBEAT_TIMEOUT = 30000; // 30 seconds

  // WebSocket Connection
  const connectWebSocket = () => {
    const wsUrl = apiUrl.replace("/api", "/ws/root.websocket").replace("http", "ws");
    console.log("Connecting to WebSocket:", wsUrl);
    try {
      brokerManagerGet().getBrokerByUrl(wsUrl, true);
      // Don't set wsConnected to true yet - wait for actual connection confirmation
      console.log("WebSocket connection initiated to:", wsUrl);
    } catch (error) {
      console.error("Failed to connect WebSocket:", error);
      setWsConnected(false);
    }
  };

  const disconnectWebSocket = () => {
    const wsUrl = apiUrl.replace("/api", "/ws/root.websocket").replace("http", "ws");
    console.log("Disconnecting from WebSocket:", wsUrl);
    try {
      brokerManagerGet().disconnectWsByUrl(wsUrl);
      setWsConnected(false);
      setLastHeartbeat(null);
      if (heartbeatTimeoutRef.current) {
        clearTimeout(heartbeatTimeoutRef.current);
      }
      console.log("WebSocket disconnected");
    } catch (error) {
      console.error("Failed to disconnect WebSocket:", error);
    }
  };

  // Handle connection established
  const handleConnectionEstablished = () => {
    console.log("WebSocket connection established successfully");
    setWsConnected(true);
    setLastHeartbeat(Date.now());
    resetHeartbeatTimeout();
  };

  // Handle connection failed
  const handleConnectionFailed = (error: any) => {
    console.error("WebSocket connection failed:", error);
    setWsConnected(false);
    setLastHeartbeat(null);
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
  };

  // Handle connection closed
  const handleConnectionClosed = () => {
    console.log("WebSocket connection closed");
    setWsConnected(false);
    setLastHeartbeat(null);
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
  };

  // Reset heartbeat timeout
  const resetHeartbeatTimeout = () => {
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
    // Set a timeout to mark connection as stale if no heartbeat received
    heartbeatTimeoutRef.current = setTimeout(() => {
      console.warn("No heartbeat received for", HEARTBEAT_TIMEOUT / 1000, "seconds");
      setWsConnected(false);
    }, HEARTBEAT_TIMEOUT);
  };

  // Connect WebSocket on component mount
  useEffect(() => {
    // Auto-connect on mount
    connectWebSocket();
    
    // Cleanup on unmount or re-run (React Strict Mode)
    return () => {
      try {
        const wsUrl = apiUrl.replace("/api", "/ws/root.websocket").replace("http", "ws");
        console.log("Cleaning up WebSocket connection:", wsUrl);
        brokerManagerGet()?.disconnectWsByUrl(wsUrl);
        if (heartbeatTimeoutRef.current) {
          clearTimeout(heartbeatTimeoutRef.current);
        }
      } catch (error) {
        console.log("Cleanup: brokerManager not available or already disconnected");
      }
    };
  }, []);

  // Handle heartbeat updates from DataStreamViewer
  const handleHeartbeat = () => {
    console.log("Heartbeat received");
    setLastHeartbeat(Date.now());
    resetHeartbeatTimeout();
  };

  const { workspaces, liveConfigs, addWorkspace, updateConfig } = useStore();

  // --- STATE MANAGEMENT ---
  const [activeWorkspace, setActiveWorkspace] = useState<any>(workspaces[0]);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isSpatialMode, setIsSpatialMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showStateRegistry, setShowStateRegistry] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastHeartbeat, setLastHeartbeat] = useState<number | null>(null);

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

      {/* Mobile Overlay for Sidebar */}
      {!isFullscreen && isMobileSidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 md:hidden" 
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* 1. SIDEBAR RAIL */}
      {!isFullscreen && (
      <aside className={`border-r border-border flex transition-all duration-300 ease-in-out bg-card z-50 ${isExpanded && !isSpatialMode ? "w-auto" : "w-[72px]"} fixed md:relative h-full left-0 top-0 ${isMobileSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}>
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
            className="flex flex-col shrink-0 relative group h-full md:min-w-[280px] min-w-[240px]"
          >
            <Inspector
              activeWorkspace={activeWorkspace}
              onFormChange={handleFormChange}
              onExport={handleExport}
              initialValues={liveConfigs[activeWorkspace.id]}
              onFileUpload={handleFileUpload}
            />
            <div onMouseDown={() => { isResizing.current = true; document.body.style.cursor = "col-resize"; }} className="hidden md:block absolute -right-1 top-0 w-2 h-full cursor-col-resize z-50 group-hover:bg-primary/10 transition-colors" />
          </div>
        )}
      </aside>
      )}

      {/* 2. MAIN VIEWPORT */}
      <main className="flex-1 relative bg-muted/20 md:ml-0">
        <div ref={viewportRef} className={`w-full h-full relative overflow-hidden transition-all duration-500 shadow-inner flex flex-col bg-background ${isFullscreen ? "rounded-none p-0" : "md:rounded-xl md:border border-border"}`}>

          {!isFullscreen && (
          <div className="flex items-center justify-between p-2 md:p-3 border-b border-border/40 bg-background/80 backdrop-blur-md z-[100] w-full shrink-0">
            <div className="flex items-center gap-2 md:gap-3 pl-1 md:pl-2">
              {/* Mobile Menu Button */}
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
                className="md:hidden h-7 w-7"
              >
                <Menu size={16} />
              </Button>
              {/* Mobile 2D/3D Toggle */}
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={() => setIsSpatialMode(!isSpatialMode)}
                className={`md:hidden h-7 w-7 rounded-lg transition-all ${isSpatialMode ? "bg-primary text-primary-foreground" : "opacity-60"}`}
              >
                {isSpatialMode ? <LayoutDashboard size={16} /> : <LucideBox size={16} />}
              </Button>
              <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest text-foreground/70 truncate max-w-[100px] md:max-w-[150px]">{activeWorkspace.title}</span>
              <div className="h-4 w-[1px] bg-border mx-0.5 md:mx-1" />
              <Button variant="ghost" onClick={() => setShowStateRegistry(!showStateRegistry)} className="h-6 px-1.5 md:px-2 gap-1 md:gap-2 text-[8px] md:text-[9px] uppercase font-bold text-muted-foreground hover:text-primary">
                <Database size={12} /> <span className="hidden sm:inline">Registry</span>
              </Button>
            </div>
            <TopHeader wsConnected={wsConnected} lastHeartbeat={lastHeartbeat} onConnectWs={connectWebSocket} onDisconnectWs={disconnectWebSocket} />
          </div>
          )}

          <div className="flex-1 relative overflow-hidden">
            {showStateRegistry && (
              <div className="absolute inset-2 sm:inset-4 md:inset-6 z-[110] animate-in zoom-in-95 fade-in duration-200">
                <div className="relative h-full overflow-hidden">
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
              <div className="absolute inset-0 z-40 pointer-events-none p-2 md:p-4">
                <div className="pointer-events-auto h-full w-full flex flex-col">
                  <Workspace 
                    liveJson={liveConfigs[activeWorkspace.id]} 
                    activeTitle={activeWorkspace.title} 
                    onHeartbeat={handleHeartbeat}
                    onConnectionEstablished={handleConnectionEstablished}
                    onConnectionFailed={handleConnectionFailed}
                    onConnectionClosed={handleConnectionClosed}
                  />
                </div>
              </div>
            )}

            <div className="absolute bottom-3 right-3 md:bottom-6 md:right-6 z-[100] pointer-events-auto">
              <Button variant="outline" size="icon" onClick={toggleFullscreen} className="bg-background/80 backdrop-blur-md rounded-full h-8 w-8 md:h-10 md:w-10 shadow-xl border-border/50 transition-transform active:scale-90"><Minimize2 size={16} className="md:w-[18px] md:h-[18px]" /></Button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

