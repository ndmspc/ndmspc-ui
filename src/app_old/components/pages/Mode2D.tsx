import React from 'react';
import { Button } from '@/app_old/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/app_old/components/ui/dialog';
import { Loader2, CheckCircle2, XCircle, AlertTriangle, ChevronDown, Play, Menu, Database, X, Minimize2, Wifi, LogIn } from 'lucide-react';
import { Rail } from "../layout/Rail";
import { Inspector } from "../inspection/Inspector";
import { Workspace } from "../layout/Workspace";
import { TopHeader } from "../layout/Header";
import SystemStatsCompact from "../layout/SystemStatsCompact";
import { StateManager } from "../store/StateManager";
import { useConnectionStore } from "../../store/useConnectionStore";

interface Mode2DProps {
  // Sidebar props
  isExpanded: boolean;
  setIsExpanded: (value: boolean) => void;
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: (value: boolean) => void;
  activeWorkspace: any;
  setActiveWorkspace: (workspace: any) => void;
  workspaces: any[];
  LOADER_WORKSPACE: any;

  // Inspector props
  inspectorWidth: number | null;
  isResizing: React.MutableRefObject<boolean>;
  handleConfigApply: (data: any) => void;
  handleFormApply: (form: any) => void;
  handleExport: (workspaceId: string) => void;
  liveConfigs: any;
  handleFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleApiFetch: (endpoint: string) => void;
  handleRenameWorkspace: (id: string, newTitle: string) => void;
  handleDeleteWorkspace: (id: string) => void;
  handleDeleteProperty: (key: string) => Promise<void>;
  handleRun: (workspaceId: string) => Promise<void>;
  handleResetHistory: () => void;

  // WebSocket props
  wsConnectSuccess: boolean;
  wsConnectFailed: boolean;
  wsConnecting: boolean;
  /** Server requires sign-in before the websocket can be used. */
  wsAuthRequired?: boolean;
  connectWebSocket: () => void;
  disconnectWebSocket: () => void;
  lastHeartbeat: number | null;
  wsClientCount: number | null;
  wsClientHistory: any[];
  wsClientList: any[];
  wsSelfId: number | null;
  wsServerStartedAt: number | null;
  wsUrl: string;
  wsHeartbeat?: any | null;

  // Progress Dialog props
  showProgress: boolean;
  setShowProgress: (value: boolean) => void;
  isExecuting: boolean;
  progressItems: any[];
  expandedRequestKeys: Set<string>;
  selectedRequestKeys: Set<string>;
  autoCloseProgress: boolean;
  setAutoCloseProgress: (value: boolean) => void;
  handleToggleSelect: (index: number) => void;
  handleToggleExpand: (key: string) => void;
  handleExecute: () => void;
  handleCloseProgress: () => void;

  // State Registry
  showStateRegistry: boolean;
  setShowStateRegistry: (value: boolean) => void;

  // Fullscreen
  isFullscreen: boolean;
  toggleFullscreen: () => void;

  // Viewport
  viewportRef: React.RefObject<HTMLDivElement | null>;

  // Workspace callbacks
  // (WebSocket callbacks removed — handled at app level)

  // Spatial mode toggle
  isSpatialMode: boolean;
  setIsSpatialMode: (value: boolean) => void;

  // URL state
  url: string;
  setUrl: (url: string) => void;
  isLoading: boolean;
  error: string | null;
}

export default function Mode2D({
                                 isExpanded,
                                 setIsExpanded,
                                 isMobileSidebarOpen,
                                 setIsMobileSidebarOpen,
                                 activeWorkspace,
                                 setActiveWorkspace,
                                 workspaces,
                                 LOADER_WORKSPACE,
                                 inspectorWidth,
                                 isResizing,
                                 handleConfigApply,
                                 handleFormApply,
                                 handleExport,
                                 liveConfigs,
                                 handleFileUpload,
                                 handleApiFetch,
                                 handleRenameWorkspace,
                                 handleDeleteWorkspace,
                                 handleDeleteProperty,
                                 handleRun,
                                 handleResetHistory,
                                 wsConnectSuccess,
                                 wsConnectFailed,
                                 wsConnecting,
                                 wsAuthRequired = false,
                                 connectWebSocket,
                                 disconnectWebSocket,
                                 lastHeartbeat,
                                 wsClientCount,
                                 wsClientHistory,
                                 wsClientList,
                                 wsSelfId,
                                 wsServerStartedAt,
                                 wsUrl,
                                 wsHeartbeat,
                                 showProgress,
                                 setShowProgress,
                                 isExecuting,
                                 progressItems,
                                 expandedRequestKeys,
                                 selectedRequestKeys,
                                 autoCloseProgress,
                                 setAutoCloseProgress,
                                 handleToggleSelect,
                                 handleToggleExpand,
                                 handleExecute,
                                 handleCloseProgress,
                                 showStateRegistry,
                                 setShowStateRegistry,
                                 isFullscreen,
                                 toggleFullscreen,
                                 viewportRef,
                                
                                 url,
                                 setUrl,
                                 isLoading,
                                 error,
}: Mode2DProps) {
  const wsConnected = useConnectionStore((state) => state.wsConnected);

  return (
  <>
      {/* Progress Dialog - 2D Mode Only */}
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
          {wsHeartbeat && <SystemStatsCompact wsHeartbeat={wsHeartbeat} />}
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
                        {item.status === 'warning' && (
                          <AlertTriangle size={16} className="text-orange-500" />
                        )}
                        {item.status === 'error' && (
                          <XCircle size={16} className="text-red-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-foreground">/api/{activeWorkspace?.inspector?.group ? `${activeWorkspace.inspector.group}/` : ''}{item.key}</p>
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
                      {item.message && (
                        <div className="mt-2">
                          <p className="text-xs text-muted-foreground mb-2 font-semibold">Server response:</p>
                          <pre className="text-xs bg-muted/50 p-2 rounded border border-border/20 overflow-x-auto max-h-40 overflow-y-auto text-foreground/70">
                            {item.message}
                          </pre>
                        </div>
                      )}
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
          className={`border-r border-border flex transition-[width] duration-300 ease-in-out bg-card ${isMobileSidebarOpen ? "translate-x-0 fixed inset-y-0 left-0 z-50 md:relative md:translate-x-0" : "-translate-x-full fixed inset-y-0 left-0 z-50 md:relative md:translate-x-0"}`}
          style={{
            width: isExpanded ? `${72 + (inspectorWidth ?? 400)}px` : "72px",
            height: isMobileSidebarOpen ? '100dvh' : undefined,
            maxHeight: isMobileSidebarOpen ? '100dvh' : undefined,
          }}
        >
          <div className="flex flex-col h-full shrink-0 border-r border-border/50">
            <Rail
              isExpanded={isExpanded}
              setIsExpanded={setIsExpanded}
              activeWorkspaceId={activeWorkspace.id}
              setActiveWorkspace={setActiveWorkspace}
              dynamicSchemas={workspaces}
              loaderWorkspace={LOADER_WORKSPACE}
            />
          </div>

          {/* 2D INSPECTOR PANEL */}
          <div
            style={{
              width: isExpanded ? `${inspectorWidth ?? 400}px` : "0px",
              maxWidth: "850px",
            }}
            className={`flex flex-col shrink-0 relative group h-full overflow-hidden transition-[width,opacity,transform] duration-300 ease-in-out ${
              isExpanded ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-2 pointer-events-none"
            }`}
          >
            <div style={{ width: `${inspectorWidth ?? 400}px` }} className="flex flex-col h-full min-w-[280px]">
              <Inspector
                activeWorkspace={activeWorkspace}
                onFormChange={handleConfigApply}
                onExport={handleExport}
                initialValues={liveConfigs[activeWorkspace.id]}
                onFileUpload={handleFileUpload}
                onApiFetch={handleApiFetch}
                onRenameWorkspace={handleRenameWorkspace}
                onDeleteWorkspace={handleDeleteWorkspace}
                onDeleteProperty={handleDeleteProperty}
                onRun={handleRun}
                onResetHistory={handleResetHistory}
                onConnectWs={connectWebSocket}
              />
              <div
                onMouseDown={() => {
                  isResizing.current = true;
                  document.body.style.cursor = "col-resize";
                }}
                className="hidden md:block absolute -right-1 top-0 w-2 h-full cursor-col-resize z-10 group-hover:bg-primary/10 transition-colors"
              />
            </div>
          </div>
        </aside>
      )}

      {/* 2. MAIN VIEWPORT */}
      <main
        className="flex-1 min-w-0 relative bg-muted/20 md:ml-0"
        onClick={() => {
          if (isMobileSidebarOpen && window.innerWidth < 768) {
            setIsMobileSidebarOpen(false);
          }
        }}
      >
        <div
          ref={viewportRef}
          className={`w-full h-full relative overflow-hidden transition-all duration-500 shadow-inner flex flex-col bg-background ${isFullscreen ? "rounded-none p-0" : "md:rounded-xl md:border border-border"}`}
        >
          {!isFullscreen && (
            <div className="flex items-center justify-between p-2 md:p-3 border-b border-border/40 bg-background/80 backdrop-blur-md z-[1] w-full shrink-0 relative">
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
                <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest text-foreground/70 truncate max-w-[100px] md:max-w-[150px]">
                  {activeWorkspace.title}
                </span>
                {wsConnectSuccess && (
                  <div className="ml-1 md:ml-2 inline-flex items-center gap-1 px-2 py-0.5 text-[8px] font-bold uppercase rounded-full bg-green-500/10 border border-green-500/30 text-green-600">
                    <CheckCircle2 size={10} />
                    <span className="hidden sm:inline">Connected!</span>
                  </div>
                )}
                {wsConnectFailed && !wsAuthRequired && (
                  <div className="ml-1 md:ml-2 inline-flex items-center gap-1 px-2 py-0.5 text-[8px] font-bold uppercase rounded-full bg-red-500/10 border border-red-500/30 text-red-600">
                    <XCircle size={10} />
                    <span className="hidden sm:inline">Failed!</span>
                  </div>
                )}
                {wsAuthRequired && (
                  <button
                    onClick={connectWebSocket}
                    className="ml-1 md:ml-2 inline-flex items-center gap-1 px-2 py-0.5 text-[8px] font-bold uppercase rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-600 hover:bg-blue-500/20 transition-colors"
                  >
                    <LogIn size={10} />
                    <span className="hidden sm:inline">Sign in to connect</span>
                  </button>
                )}
                {wsConnecting && (
                  <div className="ml-1 md:ml-2 inline-flex items-center gap-1 px-2 py-0.5 text-[8px] font-bold uppercase rounded-full bg-yellow-500/10 border border-yellow-500/30 text-yellow-600">
                    <span className="hidden sm:inline">Connecting...</span>
                  </div>
                )}
                {!wsConnected && !wsConnectSuccess && !wsConnectFailed && !wsConnecting && !wsAuthRequired && (
                  <button
                    onClick={connectWebSocket}
                    disabled={wsConnecting}
                    className="ml-1 md:ml-2 inline-flex items-center gap-1 px-2 py-0.5 text-[8px] font-bold uppercase rounded-full bg-orange-500/10 border border-orange-500/30 text-orange-600 hover:bg-orange-500/20 transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    <Wifi size={10} />
                    <span className="hidden sm:inline">Connect</span>
                  </button>
                )}
                <div className="h-4 w-[1px] bg-border mx-0.5 md:mx-1" />
                <Button
                  variant="ghost"
                  onClick={() => setShowStateRegistry(!showStateRegistry)}
                  className="h-6 px-1.5 md:px-2 gap-1 md:gap-2 text-[8px] md:text-[9px] uppercase font-bold text-muted-foreground hover:text-primary"
                >
                  <Database size={12} /> <span className="hidden sm:inline">Registry</span>
                </Button>
              </div>
              <TopHeader
                lastHeartbeat={lastHeartbeat}
                wsHeartbeat={wsHeartbeat}
                wsClientCount={wsClientCount}
                wsClientHistory={wsClientHistory}
                wsClientList={wsClientList}
                wsSelfId={wsSelfId}
                wsServerStartedAt={wsServerStartedAt}
                wsUrl={wsUrl}
                onConnectWs={connectWebSocket}
                onDisconnectWs={disconnectWebSocket}
              />
            </div>
          )}

          <div className="flex-1 relative overflow-hidden">
            {showStateRegistry && (
              <div className="absolute inset-2 sm:inset-4 md:inset-6 z-[150] animate-in zoom-in-95 fade-in duration-200">
                <div className="relative h-full overflow-hidden">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setShowStateRegistry(false)}
                    className="absolute top-2 right-2 z-[151] h-8 w-8 bg-background shadow-xl rounded-full border border-border/50"
                  >
                    <X size={14} />
                  </Button>
                  <StateManager onExport={handleExport} />
                </div>
              </div>
            )}

            <div className="absolute inset-0 z-0 p-2 md:p-4 pointer-events-auto">
              <div className="h-full w-full flex flex-col">
                <Workspace
                  liveJson={liveConfigs[activeWorkspace.id]}
                  activeTitle={activeWorkspace.title}
                  workspaceId={activeWorkspace.id}
                  sceneProps={{
                    activeWorkspace,
                    liveJson: liveConfigs[activeWorkspace.id],
                    isExpanded,
                    onFormChange: handleConfigApply,
                    onFormApply: handleFormApply,
                    onFileUpload: handleFileUpload,
                    onExport: handleExport,
                    onRun: handleRun,
                    onRenameWorkspace: handleRenameWorkspace,
                    onDeleteWorkspace: handleDeleteWorkspace,
                    showProgress,
                    progressItems,
                    isExecuting,
                    autoCloseProgress,
                    selectedRequestKeys,
                    expandedRequestKeys,
                    onExecute: handleExecute,
                    onCloseProgress: handleCloseProgress,
                    onToggleSelect: handleToggleSelect,
                    onToggleExpand: handleToggleExpand,
                    setAutoCloseProgress,
                    url,
                    setUrl,
                    isLoading,
                    error,
                    onConnectWs: connectWebSocket,
                    handleResetHistory,
                    handleApiFetch,
                  }}
                />
              </div>
            </div>

            <div className="absolute bottom-3 right-3 md:bottom-6 md:right-6 z-[100] pointer-events-auto">
              <Button
                variant="outline"
                size="icon"
                onClick={toggleFullscreen}
                className="bg-background/80 backdrop-blur-md rounded-full h-8 w-8 md:h-10 md:w-10 shadow-xl border-border/50 transition-transform active:scale-90"
              >
                <Minimize2 size={16} className="md:w-[18px] md:h-[18px]" />
              </Button>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
