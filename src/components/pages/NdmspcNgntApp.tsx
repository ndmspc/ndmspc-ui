import React, { useState, useRef, useEffect, useCallback } from "react";
import { Canvas } from "@react-three/fiber";
import { useStore } from "../../store/useStore";
import { useApiStore } from "../../store/useApiStore";
import { brokerManagerGet } from "@ndmspc/ndmvr";
import useNdmspcWebsocket from "../../hooks/useNdmspcWebsocket";
import { parseWebsocketMessage } from "../../lib/utils";
import {
  Minimize2,
  Database,
  X,
  Menu,
  CheckCircle2,
  XCircle,
  Loader2,
  ChevronDown,
  Play,
} from "lucide-react";

// Components
import { Rail } from "../layout/Rail";
import { Inspector } from "../inspection/Inspector";
import { Workspace } from "../layout/Workspace";
import { Scene } from "../visualization/Scene";
import { TopHeader } from "../layout/Header";
import { StateManager } from "../store/StateManager";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";

// Data
import { LOADER_WORKSPACE } from "../../data/schemas";

export function NdmspcNgntApp() {
  // Get active API server from store (reactive)
  const { servers, activeServerId } = useApiStore();
  const activeServer = servers.find(s => s.id === activeServerId);
  const apiUrl = activeServer?.url || "http://localhost:8080/api";
  const wsUrl = apiUrl.replace("/api", "/ws/root.websocket").replace("http", "ws");
  
  const heartbeatTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const HEARTBEAT_TIMEOUT = 30000; // 30 seconds - backup check
  const connectedWsUrlRef = useRef<string | null>(null);

  // WebSocket Connection
  const connectWebSocket = () => {
    try {
      brokerManagerGet().getBrokerByUrl(wsUrl, true);
      connectedWsUrlRef.current = wsUrl;
      
      // Check current status
      const status = brokerManagerGet().getBrokerStatus(wsUrl);
      if (status.connected) {
        setWsConnected(true);
        setLastHeartbeat(Date.now());
      }
    } catch (error) {
      console.error("Failed to connect WebSocket:", error);
      setWsConnected(false);
    }
  };

  const disconnectWebSocket = () => {
    try {
      if (connectedWsUrlRef.current) {
        brokerManagerGet().disconnectWsByUrl(connectedWsUrlRef.current);
        connectedWsUrlRef.current = null;
      } else {
        brokerManagerGet().disconnectWsByUrl(wsUrl);
      }
      setWsConnected(false);
      setLastHeartbeat(null);
      if (heartbeatTimeoutRef.current) {
        clearTimeout(heartbeatTimeoutRef.current);
      }
    } catch (error) {
      console.error("Failed to disconnect WebSocket:", error);
    }
  };

  // Reset heartbeat timeout (backup check)
  const resetHeartbeatTimeout = useCallback(() => {
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
    heartbeatTimeoutRef.current = setTimeout(() => {
      const status = brokerManagerGet().getBrokerStatus(wsUrl);
      if (!status.connected) {
        setWsConnected(false);
      }
    }, HEARTBEAT_TIMEOUT);
  }, [wsUrl]);

  // Handle connection established
  const handleConnectionEstablished = useCallback(() => {
    setWsConnected(true);
    setLastHeartbeat(Date.now());
    resetHeartbeatTimeout();
  }, [resetHeartbeatTimeout]);

  // Handle connection failed
  const handleConnectionFailed = useCallback((_error: any) => {
    setWsConnected(false);
    setLastHeartbeat(null);
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
  }, []);

  // Handle connection closed
  const handleConnectionClosed = useCallback(() => {
    setWsConnected(false);
    setLastHeartbeat(null);
    if (heartbeatTimeoutRef.current) {
      clearTimeout(heartbeatTimeoutRef.current);
    }
  }, []);

  // Connect WebSocket when active API server changes
  useEffect(() => {
    // Disconnect from previous WebSocket if URL changed
    if (connectedWsUrlRef.current && connectedWsUrlRef.current !== wsUrl) {
      try {
        brokerManagerGet().disconnectWsByUrl(connectedWsUrlRef.current);
      } catch (error) {
        console.error("Error disconnecting previous WebSocket:", error);
      }
      setWsConnected(false);
      setLastHeartbeat(null);
      if (heartbeatTimeoutRef.current) {
        clearTimeout(heartbeatTimeoutRef.current);
      }
    }
    
    // Connect to new WebSocket
    try {
      brokerManagerGet().getBrokerByUrl(wsUrl, true);
      connectedWsUrlRef.current = wsUrl;
      
      // Check immediate status
      const status = brokerManagerGet().getBrokerStatus(wsUrl);
      if (status.connected) {
        setWsConnected(true);
        setLastHeartbeat(Date.now());
      }
    } catch (error) {
      console.error("Failed to connect WebSocket:", error);
      setWsConnected(false);
    }
    
    // Cleanup: disconnect when component unmounts
    return () => {
      if (connectedWsUrlRef.current) {
        try {
          brokerManagerGet()?.disconnectWsByUrl(connectedWsUrlRef.current);
          if (heartbeatTimeoutRef.current) {
            clearTimeout(heartbeatTimeoutRef.current);
          }
        } catch (error) {
          // Cleanup: brokerManager not available or already disconnected
        }
      }
    };
  }, [wsUrl]);

  // Handle heartbeat updates from DataStreamViewer
  const handleHeartbeat = useCallback(() => {
    setWsConnected(true); // Ensure connection is marked as active when heartbeats flow
    setLastHeartbeat(Date.now());
    resetHeartbeatTimeout();
  }, [resetHeartbeatTimeout]);

  const { workspaces, liveConfigs, addWorkspace, deleteWorkspace, updateConfig, updateWorkspaceTitle, updateWorkspace, importWorkspace } = useStore();

  // --- STATE MANAGEMENT ---
  const [activeWorkspace, setActiveWorkspace] = useState<any>(workspaces[0] || LOADER_WORKSPACE);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isSpatialMode, setIsSpatialMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showStateRegistry, setShowStateRegistry] = useState(false);

  // Effect: Handle when active workspace is deleted
  useEffect(() => {
    // Check if current active workspace still exists
    const workspaceExists = workspaces.some(ws => ws.id === activeWorkspace?.id) || activeWorkspace?.id === 'loader';
    
    if (!workspaceExists) {
      // Switch to first available workspace or loader
      const fallbackWorkspace = workspaces[0] || LOADER_WORKSPACE;
      setActiveWorkspace(fallbackWorkspace);
    }
  }, [workspaces, activeWorkspace]);

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastHeartbeat, setLastHeartbeat] = useState<number | null>(null);

  // Resizable Logic
  const [inspectorWidth, setInspectorWidth] = useState<number | null>(null);
  const isResizing = useRef(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const runWorkspaceRef = useRef<any>(null);

  // Loader states
  const [url, setUrl] = useState("");
  const [isLoading] = useState(false);
  const [error] = useState<string | null>(null);

  // Progress tracking
  const [showProgress, setShowProgress] = useState(false);
  const [progressItems, setProgressItems] = useState<Array<{ key: string; status: 'pending' | 'success' | 'error'; message?: string; inputData?: any }>>(
    []
  );
  const [autoCloseProgress, setAutoCloseProgress] = useState(true);
  const [expandedRequestKeys, setExpandedRequestKeys] = useState<Set<string>>(new Set());
  const [isExecuting, setIsExecuting] = useState(false);
  const [selectedRequestKeys, setSelectedRequestKeys] = useState<Set<string>>(new Set());

  const mockUser = {
    fullName: "Mvala Architect",
    email: "mvala@f3f-ngnt.io",
    username: "admin_mvala",
    roles: ["Super_User"],
  };

  // Handle WebSocket messages for workspace schema updates
  const handleWebsocketMessage = useCallback((data: any) => {
    const { parsedJson } = parseWebsocketMessage(data);
    
    if (!parsedJson) return;

    let newSchema = null;
    
    // Try different schema paths
    if (parsedJson?.payload?.workspace?.schema) {
      newSchema = parsedJson.payload.workspace.schema;
    } else if (parsedJson?.workspace?.schema) {
      newSchema = parsedJson.workspace.schema;
    } else if (parsedJson?.schema) {
      newSchema = parsedJson.schema;
    }
    
    if (newSchema) {
      // Prefer the workspace that was run; otherwise use the active workspace
      const targetWorkspace = runWorkspaceRef.current || activeWorkspace;
      
      if (targetWorkspace && targetWorkspace.id !== "loader") {
        const updatedWorkspace = {
          ...targetWorkspace,
          properties: {
            ...targetWorkspace.properties,
            ...newSchema.properties
          }
        };
        
        // Update in store and initialize liveConfigs with new schema defaults
        updateWorkspace(targetWorkspace.id, updatedWorkspace);
        
        // Also update active workspace in UI
        setActiveWorkspace(updatedWorkspace);
        
        // Clear the tracked workspace
        runWorkspaceRef.current = null;
      }
    }
  }, [activeWorkspace, updateWorkspace]);

  // Register WebSocket listener with connection callbacks
  useNdmspcWebsocket(handleWebsocketMessage, null, {
    onConnectionEstablished: handleConnectionEstablished,
    onConnectionFailed: handleConnectionFailed,
    onConnectionClosed: handleConnectionClosed
  });

  // --- HANDLERS ---
  const handleFormChange = (data: any) => {
    updateConfig(activeWorkspace.id, data);
  };

  const handleRenameWorkspace = () => {
    if (!activeWorkspace || activeWorkspace.id === "loader") return;
    const nextTitle = window.prompt("Workspace name", activeWorkspace.title || "Workspace");
    if (!nextTitle) return;
    updateWorkspaceTitle(activeWorkspace.id, nextTitle);
    setActiveWorkspace({ ...activeWorkspace, title: nextTitle });
  };

  const handleDeleteWorkspace = () => {
    if (!activeWorkspace || activeWorkspace.id === "loader") return;
    if (confirm(`Are you sure you want to delete workspace "${activeWorkspace.title}"?`)) {
      deleteWorkspace(activeWorkspace.id);
      // setActiveWorkspace will be handled by the useEffect that watches for deletions
    }
  };

  const generateDefaults = (properties: any) => {
    if (!properties || typeof properties !== "object") return {};
    const defaults: any = {};
    Object.entries(properties).forEach(([key, prop]: [string, any]) => {
      if (prop.type === "object") {
        defaults[key] = generateDefaults(prop.properties || {});
      } else if (prop.type === "array") {
        if (prop.default) defaults[key] = prop.default;
        else if (prop.items?.type === "array") defaults[key] = [];
        else defaults[key] = [];
      } else {
        if (prop.default !== undefined) defaults[key] = prop.default;
        else if (prop.type === "boolean") defaults[key] = false;
        else if (prop.enum?.length > 0) defaults[key] = prop.enum[0];
        else defaults[key] = prop.type === "number" || prop.type === "integer" ? 0 : "";
      }
    });
    return defaults;
  };

  const handleRun = async (workspaceId: string) => {
    // Track which workspace is being run by storing the entire workspace object
    const workspace = workspaces.find(w => w.id === workspaceId);
    const config = liveConfigs[workspaceId] || (workspace ? generateDefaults(workspace.properties) : null);
    if (!config) return;

    runWorkspaceRef.current = workspace;

    // Initialize progress items with input data (all pending)
    const keys = Object.keys(config);
    const initialItems = keys.map(key => ({
      key,
      status: 'pending' as const,
      message: undefined,
      inputData: config[key]
    }));
    setProgressItems(initialItems);
    setIsExecuting(false); // Reset execution state
    
    // Select only the last request by default
    const lastKey = keys[keys.length - 1];
    setSelectedRequestKeys(new Set(lastKey ? [lastKey] : []));
    
    setShowProgress(true); // Open dialog
  };

  const handleExecute = async () => {
    setIsExecuting(true); // Mark as executing

    const config = liveConfigs[runWorkspaceRef.current?.id];
    if (!config) return;

    const keys = Object.keys(config);

    // Start making requests (only for selected items)
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      
      // Skip if not selected
      if (!selectedRequestKeys.has(key)) {
        continue;
      }
      
      const value = config[key];
      
      try {
        const response = await fetch(`${apiUrl}/${key}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(value),
        });
        await response.json();
        
        // Update progress item to success
        setProgressItems(prev => [
          ...prev.slice(0, i),
          { ...prev[i], status: 'success' as const },
          ...prev.slice(i + 1)
        ]);
      } catch (error) {
        console.error(`Failed to POST to /api/${key}:`, error);
        
        // Update progress item to error
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        setProgressItems(prev => [
          ...prev.slice(0, i),
          { ...prev[i], status: 'error' as const, message: errorMsg },
          ...prev.slice(i + 1)
        ]);
      }
    }

    // Mark execution as complete
    setIsExecuting(false);
  };

  // Auto-close effect when execution completes successfully
  useEffect(() => {
    // Check if all selected requests have finished successfully
    const selectedItems = progressItems.filter(item => selectedRequestKeys.has(item.key));
    const allSuccessful = selectedItems.length > 0 && 
                         selectedItems.every(item => item.status === 'success');
    
    if (!isExecuting && allSuccessful && autoCloseProgress) {
      setShowProgress(false);
      setTimeout(() => {
        setProgressItems([]);
        setExpandedRequestKeys(new Set());
        setSelectedRequestKeys(new Set());
      }, 300);
    }
  }, [isExecuting, autoCloseProgress, progressItems, selectedRequestKeys]);

  const handleApiFetch = async () => {
    try {
      const response = await fetch(apiUrl, { method: "GET" });
      const data = await response.json();

      const history = data?.state?.history;
      if (Array.isArray(history) && history.length === 0) {
        const nameInput = window.prompt("Workspace name", "NGn_Workspace");
        if (!nameInput) return;

        const newWorkspace = {
          id: `api-${Date.now()}`,
          title: nameInput,
          type: "object",
          properties: {
            open: {
              type: "object",
              properties: {
                file: {
                  type: "string",
                  default: "NCustomization01Gaus.root",
                },
              },
            },
          },
        };

        addWorkspace(newWorkspace);
        setActiveWorkspace(newWorkspace);
      }
    } catch (error) {
      console.error("GET /api failed:", error);
    }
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

  const handleResetHistory = useCallback(async () => {
    if (!window.confirm("Are you sure you want to reset the API history? This action cannot be undone.")) {
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/reset`, { method: "POST" });
      const data = await response.json();
      
      if (data.result === "success") {
        // History reset successfully
      } else {
        alert("Failed to reset history: " + (data.error || "Unknown error"));
      }
    } catch (error) {
      console.error("Reset history failed:", error);
      alert("Error resetting history: " + (error instanceof Error ? error.message : "Unknown error"));
    }
  }, [apiUrl]);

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
        // Import the workspace (this will also clear pads automatically)
        importWorkspace(JSON.stringify(json));
        // Set active workspace from imported data
        const importedWorkspace = {
          id: json.id,
          title: json.title || "Imported Workspace",
          type: json.type || "object",
          properties: json.properties || {},
          metadata: json.metadata || {}
        };
        setActiveWorkspace(importedWorkspace);
      } catch (err) { alert("Invalid JSON"); }
    };
    reader.readAsText(file);
  };

  const handleCloseProgress = () => {
    setShowProgress(false);
    setTimeout(() => {
      setProgressItems([]);
      setExpandedRequestKeys(new Set());
      setSelectedRequestKeys(new Set());
      setIsExecuting(false);
    }, 300);
  };

  const handleToggleSelect = (index: number) => {
    if (isExecuting) return;
    const item = progressItems[index];
    const isSelected = selectedRequestKeys.has(item.key);
    const newSet = new Set<string>();
    
    if (isSelected) {
      for (let i = index + 1; i < progressItems.length; i++) {
        newSet.add(progressItems[i].key);
      }
    } else {
      for (let i = index; i < progressItems.length; i++) {
        newSet.add(progressItems[i].key);
      }
    }
    
    setSelectedRequestKeys(newSet);
  };

  const handleToggleExpand = (key: string) => {
    const newSet = new Set(expandedRequestKeys);
    if (newSet.has(key)) {
      newSet.delete(key);
    } else {
      newSet.add(key);
    }
    setExpandedRequestKeys(newSet);
  };

  return (
    <div className="flex h-full w-full bg-background text-foreground transition-colors duration-300 relative overflow-hidden font-sans">

      {/* Progress Dialog - 2D Mode Only */}
      {!isSpatialMode && (
      <Dialog open={showProgress} onOpenChange={(open) => {
        if (open) {
          setShowProgress(true);
          return;
        }
        if (!isExecuting) {
          handleCloseProgress();
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {isExecuting ? 'Running Workspace' : 'Prepare to Run Workspace'}
            </DialogTitle>
            <DialogDescription>
              {isExecuting ? 'Progress of API requests' : 'Review and execute HTTP requests'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {progressItems.map((item, index) => {
              const isExpanded = expandedRequestKeys.has(item.key);
              const isSelected = selectedRequestKeys.has(item.key);
              
              

              return (
                <div key={item.key} className={`rounded-md bg-muted/30 border overflow-hidden ${isSelected ? 'border-primary/50' : 'border-border/30'}`}>
                  <div className="w-full flex items-center gap-3 p-3">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleSelect(index)}
                      disabled={isExecuting}
                      className="h-4 w-4 rounded border-input cursor-pointer disabled:cursor-not-allowed"
                    />
                    <button
                      onClick={() => handleToggleExpand(item.key)}
                      className="flex-1 flex items-center gap-3 text-left hover:opacity-80 transition-opacity"
                    >
                      <span className="text-xs font-bold text-muted-foreground min-w-[20px]">
                        {index + 1}.
                      </span>
                      <div className="flex-shrink-0">
                        {item.status === 'pending' && !isExecuting && (
                          <Loader2 size={16} className="text-muted-foreground" />
                        )}
                        {item.status === 'pending' && isExecuting && isSelected && (
                          <Loader2 size={16} className="text-blue-500 animate-spin" />
                        )}
                        {item.status === 'pending' && isExecuting && !isSelected && (
                          <Loader2 size={16} className="text-muted-foreground" />
                        )}
                        {item.status === 'success' && (
                          <CheckCircle2 size={16} className="text-green-500" />
                        )}
                        {item.status === 'error' && (
                          <XCircle size={16} className="text-red-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-foreground">/api/{item.key}</p>
                        {item.message && (
                          <p className="text-xs text-muted-foreground">{item.message}</p>
                        )}
                      </div>
                      <ChevronDown
                        size={16}
                        className={`flex-shrink-0 text-muted-foreground transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                  {isExpanded && item.inputData !== undefined && (
                    <div className="border-t border-border/20 p-3 bg-background/50">
                      <p className="text-xs text-muted-foreground mb-2 font-semibold">Input Config:</p>
                      <pre className="text-xs bg-muted/50 p-2 rounded border border-border/20 overflow-x-auto max-h-40 overflow-y-auto text-foreground/70">
                        {JSON.stringify(item.inputData, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="autoClose"
              checked={autoCloseProgress}
              onChange={(e) => setAutoCloseProgress(e.target.checked)}
              className="h-4 w-4 rounded border border-input cursor-pointer"
              disabled={isExecuting}
            />
            <label htmlFor="autoClose" className="text-sm text-muted-foreground cursor-pointer">
              Auto-close when done
            </label>
          </div>
          <div className="flex gap-2">
            {!isExecuting && progressItems.every(item => item.status === 'pending') && (
              <Button
                onClick={handleExecute}
                className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                disabled={selectedRequestKeys.size === 0}
              >
                <Play size={14} className="mr-2" />
                Execute ({selectedRequestKeys.size})
              </Button>
            )}
            {(!isExecuting && progressItems.every(item => item.status === 'pending')) ? (
              <Button
                onClick={handleCloseProgress}
                variant="secondary"
                className="flex-1"
              >
                Cancel
              </Button>
            ) : (
              <Button
                onClick={handleCloseProgress}
                variant="default"
                className="w-full"
                disabled={isExecuting}
              >
                {isExecuting ? 'Running...' : 'Close'}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
      )}

      {/* Mobile Overlay for Sidebar */}
      {!isFullscreen && isMobileSidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 md:hidden" 
          onClick={() => setIsMobileSidebarOpen(false)}
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}
        />
      )}

      {/* 1. SIDEBAR RAIL */}
      {!isFullscreen && (
      <aside 
        className={`border-r border-border flex transition-all duration-300 ease-in-out bg-card ${isExpanded && !isSpatialMode ? "w-auto" : "w-[72px]"} ${isMobileSidebarOpen ? "translate-x-0 fixed inset-y-0 left-0 z-50 md:relative md:translate-x-0" : "-translate-x-full fixed inset-y-0 left-0 z-50 md:relative md:translate-x-0"}`}
        style={{ 
          height: isMobileSidebarOpen ? '100dvh' : undefined,
          maxHeight: isMobileSidebarOpen ? '100dvh' : undefined,
        }}
      >
        <div className="flex flex-col h-full shrink-0 border-r border-border/50">
          <Rail isExpanded={isExpanded} setIsExpanded={setIsExpanded} activeWorkspaceId={activeWorkspace.id} setActiveWorkspace={setActiveWorkspace} dynamicSchemas={workspaces} loaderWorkspace={LOADER_WORKSPACE} isSpatialMode={isSpatialMode} setIsSpatialMode={setIsSpatialMode} />
        </div>

        {/* 2D INSPECTOR PANEL */}
        {!isSpatialMode && isExpanded && (
          <div
            style={{ width: inspectorWidth ? `${inspectorWidth}px` : "fit-content", minWidth: "280px", maxWidth: "850px" }}
            className="flex flex-col shrink-0 relative group h-full md:min-w-[280px] min-w-[240px] overflow-hidden"
          >
            <Inspector
              activeWorkspace={activeWorkspace}
              onFormChange={handleFormChange}
              onExport={handleExport}
              initialValues={liveConfigs[activeWorkspace.id]}
              onFileUpload={handleFileUpload}
              onApiFetch={handleApiFetch}
              onRenameWorkspace={handleRenameWorkspace}
              onDeleteWorkspace={handleDeleteWorkspace}
              onRun={handleRun}
              onResetHistory={handleResetHistory}
              wsConnected={wsConnected}
            />
            <div onMouseDown={() => { isResizing.current = true; document.body.style.cursor = "col-resize"; }} className="hidden md:block absolute -right-1 top-0 w-2 h-full cursor-col-resize z-10 group-hover:bg-primary/10 transition-colors" />
          </div>
        )}
      </aside>
      )}

      {/* 2. MAIN VIEWPORT */}
      <main 
        className="flex-1 relative bg-muted/20 md:ml-0"
        onClick={() => {
          // Close mobile sidebar when clicking on main viewport
          if (isMobileSidebarOpen && window.innerWidth < 768) {
            setIsMobileSidebarOpen(false);
          }
        }}
      >
        <div ref={viewportRef} className={`w-full h-full relative overflow-hidden transition-all duration-500 shadow-inner flex flex-col bg-background ${isFullscreen ? "rounded-none p-0" : "md:rounded-xl md:border border-border"}`}>

          {!isFullscreen && (
          <div className="flex items-center justify-between p-2 md:p-3 border-b border-border/40 bg-background/80 backdrop-blur-md z-[200] w-full shrink-0 relative">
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
              <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest text-foreground/70 truncate max-w-[100px] md:max-w-[150px]">{activeWorkspace.title}</span>
              <div className="h-4 w-[1px] bg-border mx-0.5 md:mx-1" />
              <Button variant="ghost" onClick={() => setShowStateRegistry(!showStateRegistry)} className="h-6 px-1.5 md:px-2 gap-1 md:gap-2 text-[8px] md:text-[9px] uppercase font-bold text-muted-foreground hover:text-primary">
                <Database size={12} /> <span className="hidden sm:inline">Registry</span>
              </Button>
            </div>
            <TopHeader wsConnected={wsConnected} lastHeartbeat={lastHeartbeat} wsUrl={wsUrl} onConnectWs={connectWebSocket} onDisconnectWs={disconnectWebSocket} />
          </div>
          )}

          <div className="flex-1 relative overflow-hidden">
            {showStateRegistry && (
              <div className="absolute inset-2 sm:inset-4 md:inset-6 z-[150] animate-in zoom-in-95 fade-in duration-200">
                <div className="relative h-full overflow-hidden">
                  <Button variant="ghost" size="icon" onClick={() => setShowStateRegistry(false)} className="absolute top-2 right-2 z-[151] h-8 w-8 bg-background shadow-xl rounded-full border border-border/50"><X size={14} /></Button>
                  <StateManager onExport={handleExport} />
                </div>
              </div>
            )}

            <div className="absolute inset-0 z-0">
              <Canvas frameloop={isSpatialMode ? "always" : "demand"} gl={{ antialias: true, alpha: true }} onCreated={({ gl }) => gl.setClearColor(0x000000, 0)} camera={{ position: [5, 2, 5], fov: 45 }}>
                <Scene
                  isSpatialMode={isSpatialMode}
                  isExpanded={isExpanded}
                  activeWorkspace={activeWorkspace}
                  liveJson={liveConfigs[activeWorkspace.id]} // Passing store state to 3D
                  onFormChange={handleFormChange}
                  user={mockUser}
                  onFileUpload={handleFileUpload}
                  onExport={handleExport}
                  onRun={handleRun}
                  onRenameWorkspace={handleRenameWorkspace}
                  onDeleteWorkspace={handleDeleteWorkspace}
                  showProgress={isSpatialMode && showProgress}
                  progressItems={progressItems}
                  isExecuting={isExecuting}
                  autoCloseProgress={autoCloseProgress}
                  selectedRequestKeys={selectedRequestKeys}
                  expandedRequestKeys={expandedRequestKeys}
                  onExecute={handleExecute}
                  onCloseProgress={handleCloseProgress}
                  onToggleSelect={handleToggleSelect}
                  onToggleExpand={handleToggleExpand}
                  setAutoCloseProgress={setAutoCloseProgress}
                  url={url} setUrl={setUrl} isLoading={isLoading} error={error}
                  wsConnected={wsConnected}
                />
              </Canvas>
            </div>

            <div
              className={`absolute inset-0 z-40 p-2 md:p-4 transition-opacity duration-300 ${
                isSpatialMode ? "opacity-0 pointer-events-none" : "opacity-100 pointer-events-none"
              }`}
              aria-hidden={isSpatialMode}
            >
              <div className={`${isSpatialMode ? "pointer-events-none" : "pointer-events-auto"} h-full w-full flex flex-col`}>
                <Workspace 
                  liveJson={liveConfigs[activeWorkspace.id]} 
                  activeTitle={activeWorkspace.title}
                  workspaceId={activeWorkspace.id}
                  onHeartbeat={handleHeartbeat}
                  onConnectionEstablished={handleConnectionEstablished}
                  onConnectionFailed={handleConnectionFailed}
                  onConnectionClosed={handleConnectionClosed}
                />
              </div>
            </div>

            <div className="absolute bottom-3 right-3 md:bottom-6 md:right-6 z-[100] pointer-events-auto">
              <Button variant="outline" size="icon" onClick={toggleFullscreen} className="bg-background/80 backdrop-blur-md rounded-full h-8 w-8 md:h-10 md:w-10 shadow-xl border-border/50 transition-transform active:scale-90"><Minimize2 size={16} className="md:w-[18px] md:h-[18px]" /></Button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

