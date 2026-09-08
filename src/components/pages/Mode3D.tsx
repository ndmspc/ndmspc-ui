import React from 'react';
import { Canvas } from '@react-three/fiber';
import { Rail } from "../layout/Rail";
import { Scene } from "../visualization/Scene";
import { TopHeader } from "../layout/Header";
import { StateManager } from "../store/StateManager";
import { Button } from "../ui/button";
import {CheckCircle2, Database, Menu, Minimize2, Wifi, X, XCircle, LogIn} from "lucide-react";
import { useConnectionStore } from "../../store/useConnectionStore";

interface Mode3DProps {
  // Sidebar props
  isExpanded: boolean;
  setIsExpanded: (value: boolean) => void;
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: (value: boolean) => void;
  activeWorkspace: any;
  setActiveWorkspace: (workspace: any) => void;
  workspaces: any[];
  LOADER_WORKSPACE: any;

  // Scene props
  liveConfigs: any;
  handleFormChange: (data: any) => void;
  handleFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleExport: (workspaceId: string) => void;
  handleRun: (workspaceId: string) => Promise<void>;
  handleRenameWorkspace: () => void;
  handleDeleteWorkspace: () => void;
  handleDeleteProperty: (key: string) => Promise<void>;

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
  wsHeartbeat?: any | null;
  wsUrl: string;

  // Progress Dialog props (3D shows in Scene)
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
  handleResetHistory: () => void;
  handleApiFetch: () => Promise<void>;

  // State Registry
  showStateRegistry: boolean;
  setShowStateRegistry: (value: boolean) => void;

  // Fullscreen
  isFullscreen: boolean;
  toggleFullscreen: () => void;

  // Viewport
  viewportRef: React.RefObject<HTMLDivElement | null>;

  // URL state
  url: string;
  setUrl: (url: string) => void;
  isLoading: boolean;
  error: string | null;

}

export default function Mode3D({
                                 isExpanded,
                                 setIsExpanded,
                                 isMobileSidebarOpen,
                                 setIsMobileSidebarOpen,
                                 activeWorkspace,
                                 setActiveWorkspace,
                                 workspaces,
                                 LOADER_WORKSPACE,
                                 liveConfigs,
                                 handleFormChange,
                                 handleFileUpload,
                                 handleExport,
                                 handleRun,
                                 handleRenameWorkspace,
                                 handleDeleteWorkspace,
                                 handleDeleteProperty,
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
                                wsHeartbeat,
                                 wsUrl,
                                 showProgress,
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
                                 handleResetHistory,
                                 handleApiFetch
                               }: Mode3DProps) {
  const wsConnected = useConnectionStore((state) => state.wsConnected);

  return (
    <>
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
          className={`border-r border-border flex transition-all duration-300 ease-in-out bg-card ${isExpanded ? "w-auto" : "w-[72px]"} ${isMobileSidebarOpen ? "translate-x-0 fixed inset-y-0 left-0 z-50 md:relative md:translate-x-0" : "-translate-x-full fixed inset-y-0 left-0 z-50 md:relative md:translate-x-0"}`}
          style={{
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
        </aside>
      )}

      {/* 2. MAIN VIEWPORT */}
      <main
        className="flex-1 relative bg-muted/20 md:ml-0"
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

            <div className="absolute inset-0 z-0">
              <Canvas
                frameloop="always"
                gl={{ antialias: true, alpha: true }}
                onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
                camera={{ position: [5, 2, 5], fov: 45 }}
              >
                <Scene
                  isSpatialMode={true}
                  isExpanded={isExpanded}
                  activeWorkspace={activeWorkspace}
                  liveJson={liveConfigs[activeWorkspace.id]}
                  onFormChange={handleFormChange}
                  onFileUpload={handleFileUpload}
                  onExport={handleExport}
                  onRun={handleRun}
                  onRenameWorkspace={handleRenameWorkspace}
                  onDeleteWorkspace={handleDeleteWorkspace}
                  onDeleteProperty={handleDeleteProperty}
                  showProgress={showProgress}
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
                  url={url}
                  setUrl={setUrl}
                  isLoading={isLoading}
                  error={error}
                  onConnectWs={connectWebSocket}
                  handleResetHistory={handleResetHistory}
                  handleApiFetch={handleApiFetch}
                />
              </Canvas>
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
