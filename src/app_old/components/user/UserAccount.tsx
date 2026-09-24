import { User, Shield, LogOut, Mail, Settings, LogIn, AlertCircle, RefreshCw, Trash2, RotateCcw, FolderOpen, Server, Plus, Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { env } from "@/lib/utils/runtimeEnv";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { ScrollArea } from "../ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import useAuth from "../../hooks/useAuth";
import { useStore } from "../../store/useStore";
import { useApiStore } from "../../store/useApiStore";
import { DEFAULT_WS_REQUEST_TIMEOUT_MS, useGeneralSettingsStore } from "../../store/useGeneralSettingsStore";
import { getWsUrl, wsFetch } from "../../api/wsRequest";
import { brokerManagerGet } from "@ndmspc/ndmvr";

const DEFAULT_HEARTBEAT_MS = 10_000;

export function UserAccount() {
  const [showSettings, setShowSettings] = useState(false);
  const { workspaces, deleteWorkspace, clearAllWorkspaces, resetToDefaults } = useStore();
  const { servers, activeServerId, addServer, removeServer, clearServers, loadDefaultServers, setActiveServer, updateServer } = useApiStore();
  const { wsRequestTimeoutMs, setWsRequestTimeoutMs } = useGeneralSettingsStore();
  const getActiveServer = useApiStore.getState().getActiveServer;
  
  // API Server state
  const [newServerName, setNewServerName] = useState('');
  const [newServerUrl, setNewServerUrl] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');
  
  const hasConfig =
    Boolean(env("VITE_KEYCLOAK_URL")) &&
    Boolean(env("VITE_KEYCLOAK_REALM")) &&
    Boolean(env("VITE_KEYCLOAK_CLIENT"));
  const [isAuthenticated, , userInfo, login, logout, , keycloakAvailable, retryLogin, errorMessage] = useAuth();

  const handleDeleteWorkspace = (id: string, title: string) => {
    if (confirm(`Are you sure you want to delete workspace "${title}"?`)) {
      deleteWorkspace(id);
    }
  };

  const handleClearAll = () => {
    if (confirm('Are you sure you want to delete ALL workspaces? This will clear localStorage.')) {
      clearAllWorkspaces();
      alert('All workspaces cleared from localStorage.');
    }
  };

  const handleResetToDefaults = () => {
    if (confirm('Reset to default workspaces? This will replace all current workspaces.')) {
      resetToDefaults();
      alert('Workspaces reset to defaults.');
    }
  };

  // API Server handlers
  const handleAddServer = () => {
    if (newServerName.trim() && newServerUrl.trim()) {
      addServer(newServerName.trim(), newServerUrl.trim());
      setNewServerName('');
      setNewServerUrl('');
      setShowAddForm(false);
    }
  };

  const handleStartEdit = (id: string, name: string, url: string) => {
    setEditingId(id);
    setEditName(name);
    setEditUrl(url);
  };

  const handleSaveEdit = () => {
    if (editingId && editName.trim() && editUrl.trim()) {
      updateServer(editingId, { name: editName.trim(), url: editUrl.trim() });
      setEditingId(null);
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditName('');
    setEditUrl('');
  };

  const handleRemoveServer = (id: string) => {
    if (servers.length > 1 && window.confirm('Remove this API server?')) {
      removeServer(id);
    }
  };

  const handleClearServers = () => {
    if (window.confirm('Remove all API servers? You will need to add one before connecting.')) {
      clearServers();
    }
  };

  const handleLoadDefaultServers = () => {
    if (window.confirm('Load the default API server list? This replaces your current servers.')) {
      loadDefaultServers();
    }
  };

  // Heartbeat setting
  const [heartbeatSeconds, setHeartbeatSeconds] = useState<string>(String(DEFAULT_HEARTBEAT_MS / 1_000));
  const [hbStatus, setHbStatus] = useState<string | null>(null);
  const pendingHeartbeatMs = useRef<number | null>(null);
  const [wsRequestTimeoutSecondsInput, setWsRequestTimeoutSecondsInput] = useState(() => String(wsRequestTimeoutMs / 1_000));
  const [wsRequestTimeoutStatus, setWsRequestTimeoutStatus] = useState<string | null>(null);

  const handleSaveWsRequestTimeout = () => {
    const timeoutSeconds = Number(wsRequestTimeoutSecondsInput);
    if (!Number.isFinite(timeoutSeconds) || timeoutSeconds < 0) {
      setWsRequestTimeoutStatus("Enter a non-negative timeout value in seconds");
      return;
    }

    setWsRequestTimeoutMs(timeoutSeconds * 1_000);
    setWsRequestTimeoutStatus("Saved");
    setTimeout(() => setWsRequestTimeoutStatus(null), 3000);
  };

  const handleSaveHeartbeat = async (value = heartbeatSeconds): Promise<boolean> => {
    const srv = getActiveServer();
    if (!srv) {
      setHbStatus('No active server');
      return false;
    }
    const baseUrl = srv.url.replace(/\/$/, '');
    const seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds < 0) {
      setHbStatus('Invalid heartbeat value');
      return false;
    }
    const val = seconds * 1_000;
    try {
      setHbStatus('Saving...');
      const res = await wsFetch(baseUrl, "state", {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ heartbeat: val }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHbStatus(`Error: ${json.error || res.statusText}`);
        return false;
      } else {
        setHbStatus('Saved');
        setTimeout(() => setHbStatus(null), 3000);
        return true;
      }
    } catch {
      pendingHeartbeatMs.current = val;
      setHbStatus('WebSocket unavailable; will apply when it connects');
      return false;
    }
  };

  const handleResetWsRequestTimeout = () => {
    setWsRequestTimeoutMs(DEFAULT_WS_REQUEST_TIMEOUT_MS);
    setWsRequestTimeoutSecondsInput(String(DEFAULT_WS_REQUEST_TIMEOUT_MS / 1_000));
    setWsRequestTimeoutStatus("Reset to default");
    setTimeout(() => setWsRequestTimeoutStatus(null), 3000);
  };

  const handleResetHeartbeat = async () => {
    setHeartbeatSeconds(String(DEFAULT_HEARTBEAT_MS / 1_000));
    await handleSaveHeartbeat(String(DEFAULT_HEARTBEAT_MS / 1_000));
  };

  useEffect(() => {
    const retryPendingHeartbeat = async () => {
      const value = pendingHeartbeatMs.current;
      const srv = getActiveServer();
      if (value === null || !srv) return;

      const wsUrl = getWsUrl(srv.url.replace(/\/$/, ''));
      if (!brokerManagerGet().getBrokerStatus(wsUrl).connected) return;

      if (await handleSaveHeartbeat(String(value / 1_000))) {
        pendingHeartbeatMs.current = null;
      }
    };

    const interval = setInterval(retryPendingHeartbeat, 2_000);
    return () => clearInterval(interval);
  }, [activeServerId]);

  return (
    <>
      <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-full border border-border/50 bg-background overflow-hidden hover:bg-muted transition-colors"
        >
          {hasConfig && userInfo?.picture ? (
            <img src={userInfo.picture} alt={userInfo.preferred_username} className="h-full w-full object-cover" />
          ) : (
            <User className="h-4 w-4 opacity-70" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 font-sans shadow-xl border-border/50">
        {hasConfig && isAuthenticated ? (
          <>
            <DropdownMenuLabel className="flex flex-col gap-1 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold leading-none">{userInfo?.name || userInfo?.preferred_username}</span>
                <span className="text-[10px] opacity-40 font-mono">@{userInfo?.preferred_username}</span>
              </div>
              {userInfo?.email && (
                <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1 mt-1">
                  <Mail className="h-2.5 w-2.5" /> {userInfo.email}
                </span>
              )}

              <div className="flex flex-wrap gap-1 mt-3">
                {userInfo?.realm_access?.roles?.filter(role => !role.startsWith('default-roles')).map((role) => (
                  <span
                    key={role}
                    className="bg-primary/10 text-primary text-[8px] px-1.5 py-0.5 rounded-sm uppercase font-black tracking-tighter border border-primary/10"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </DropdownMenuLabel>

            <DropdownMenuSeparator />

            <DropdownMenuItem className="cursor-pointer">
              <Shield className="mr-2 h-4 w-4 opacity-70" />
              <span className="text-xs">Security Settings</span>
            </DropdownMenuItem>
            <DropdownMenuItem className="cursor-pointer" onClick={() => setShowSettings(true)}>
              <Settings className="mr-2 h-4 w-4 opacity-70" />
              <span className="text-xs">Settings</span>
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="text-destructive focus:text-destructive focus:bg-destructive/10 cursor-pointer"
              onClick={logout}
            >
              <LogOut className="mr-2 h-4 w-4" />
              <span className="text-xs font-bold">Sign Out</span>
            </DropdownMenuItem>
          </>
        ) : (
          <>
            {hasConfig && (
              <>
                <DropdownMenuLabel className="p-3">
                  <span className="text-sm font-bold">Guest User</span>
                  <p className="text-[10px] text-muted-foreground mt-1">Please sign in to access all features.</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
              </>
            )}
            
            <DropdownMenuItem className="cursor-pointer" onClick={() => setShowSettings(true)}>
              <Settings className="mr-2 h-4 w-4 opacity-70" />
              <span className="text-xs">Settings</span>
            </DropdownMenuItem>
            
            {hasConfig && (
              <>
                <DropdownMenuSeparator />
                {keycloakAvailable === false ? (
                  <>
                    <DropdownMenuItem disabled className="text-destructive focus:text-destructive">
                      <AlertCircle className="mr-2 h-4 w-4" />
                      <span className="text-xs">Auth service unavailable</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <div className="p-3 space-y-3">
                      {errorMessage ? (
                        <p className="text-[9px] text-destructive font-medium">
                          {errorMessage}
                        </p>
                      ) : (
                        <p className="text-[9px] text-destructive/80">
                          The authentication service is currently unavailable. Please check your connection and try again.
                        </p>
                      )}
                      <Button 
                        size="sm" 
                        variant="outline" 
                        className="w-full h-7 text-xs" 
                        onClick={retryLogin}
                      >
                        <RefreshCw className="mr-1.5 h-3 w-3" />
                        Retry Connection
                      </Button>
                    </div>
                  </>
                ) : keycloakAvailable === null ? (
                  <>
                    <DropdownMenuItem className="cursor-pointer" onClick={login}>
                      <LogIn className="mr-2 h-4 w-4 opacity-70" />
                      <span className="text-xs font-bold">Sign In</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <div className="p-3">
                      <p className="text-[9px] text-muted-foreground animate-pulse">
                        Checking authentication service...
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <DropdownMenuItem className="cursor-pointer" onClick={login}>
                      <LogIn className="mr-2 h-4 w-4 opacity-70" />
                      <span className="text-xs font-bold">Sign In</span>
                    </DropdownMenuItem>
                    {errorMessage && (
                      <>
                        <DropdownMenuSeparator />
                        <div className="p-3 bg-destructive/10 border-t border-destructive/20">
                          <div className="flex items-start gap-2">
                            <AlertCircle className="h-3 w-3 text-destructive mt-0.5 flex-shrink-0" />
                            <p className="text-[10px] text-destructive font-medium leading-tight">
                              {errorMessage}
                            </p>
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>

    {/* Settings Dialog */}
    <Dialog open={showSettings} onOpenChange={setShowSettings}>
      <DialogContent className="w-full sm:w-[1200px] lg:w-[1400px] h-[90vh] sm:h-[800px] flex flex-col">
          <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Settings
          </DialogTitle>
          <DialogDescription>
            Manage your workspaces and API servers
          </DialogDescription>
        </DialogHeader>
        
        <Tabs defaultValue="general" className="flex-1 flex flex-col overflow-hidden">
          <TabsList className="w-full justify-start">
            <TabsTrigger value="general" className="flex items-center gap-2">
              <Server size={14} />
              General
            </TabsTrigger>
            <TabsTrigger value="workspaces" className="flex items-center gap-2">
              <FolderOpen size={14} />
              Workspaces
            </TabsTrigger>
            <TabsTrigger value="api-servers" className="flex items-center gap-2">
              <Server size={14} />
              API Servers
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="flex-1 mt-4 overflow-auto p-4 space-y-6">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">General</h3>
              <div>
                <Label htmlFor="ws-request-timeout-seconds" className="text-xs mb-1 block">WebSocket request timeout (seconds)</Label>
                <Input
                  id="ws-request-timeout-seconds"
                  type="number"
                  min="0"
                  step="1"
                  value={wsRequestTimeoutSecondsInput}
                  onChange={(e) => setWsRequestTimeoutSecondsInput(e.target.value)}
                  className="h-8 text-xs font-mono"
                  placeholder={String(DEFAULT_WS_REQUEST_TIMEOUT_MS / 1_000)}
                />
                <div className="flex items-center gap-2 mt-2">
                  <Button onClick={handleSaveWsRequestTimeout} size="sm" className="h-8 text-xs">Save</Button>
                  <Button onClick={handleResetWsRequestTimeout} variant="outline" size="sm" className="h-8 text-xs">Reset to default</Button>
                  {wsRequestTimeoutStatus && <span className="text-xs text-muted-foreground">{wsRequestTimeoutStatus}</span>}
                </div>
                <p className="text-[10px] text-muted-foreground mt-2">Default: {DEFAULT_WS_REQUEST_TIMEOUT_MS / 1_000} seconds. Used for WebSocket requests unless a request specifies its own timeout.</p>
              </div>
              <div>
                <Label htmlFor="heartbeat-seconds" className="text-xs mb-1 block">Heartbeat timeout (seconds)</Label>
                <Input
                  id="heartbeat-seconds"
                  type="number"
                  min="0"
                  step="1"
                  value={heartbeatSeconds}
                  onChange={(e) => setHeartbeatSeconds(e.target.value)}
                  className="h-8 text-xs font-mono"
                  placeholder="e.g. 10"
                />
                <div className="flex items-center gap-2 mt-2">
                  <Button onClick={() => handleSaveHeartbeat()} size="sm" className="h-8 text-xs">Save</Button>
                  <Button onClick={handleResetHeartbeat} variant="outline" size="sm" className="h-8 text-xs">Reset to default</Button>
                  {hbStatus && <span className="text-xs text-muted-foreground">{hbStatus}</span>}
                </div>
                <p className="text-[10px] text-muted-foreground mt-2">Default: {DEFAULT_HEARTBEAT_MS / 1_000} seconds. Sends a PATCH to the active API server: <span className="font-mono">/state</span></p>
              </div>
            </div>

          </TabsContent>

          <TabsContent value="workspaces" className="flex-1 mt-4 overflow-auto p-4 space-y-6">
            {/* Storage Actions */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">Storage Actions</h3>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetToDefaults}
                  className="text-xs"
                >
                  <RotateCcw className="mr-2 h-3.5 w-3.5" />
                  Reset to Defaults
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleClearAll}
                  className="text-xs"
                >
                  <Trash2 className="mr-2 h-3.5 w-3.5" />
                  Clear All Workspaces
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Workspaces are automatically saved to localStorage. {workspaces.length} workspace{workspaces.length !== 1 ? 's' : ''} currently stored.
              </p>
            </div>

            {/* Workspace List */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">Workspaces ({workspaces.length})</h3>
              <ScrollArea className="h-[300px] border rounded-md">
                <div className="p-3 space-y-2">
                  {workspaces.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground text-sm">
                      No workspaces found
                    </div>
                  ) : (
                    workspaces.map((ws) => (
                      <div
                        key={ws.id}
                        className="flex items-center justify-between p-3 border rounded-lg bg-muted/20 hover:bg-muted/40 transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{ws.title}</p>
                          <p className="text-xs text-muted-foreground font-mono truncate">{ws.id}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteWorkspace(ws.id, ws.title)}
                          className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </ScrollArea>
            </div>
          </TabsContent>

          <TabsContent value="api-servers" className="flex-1 mt-4 overflow-auto p-4 flex flex-col">
            {/* Server List */}
            <div className="flex-1 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">API Servers ({servers.length})</h3>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleLoadDefaultServers}
                    className="h-7 text-xs"
                  >
                    <RotateCcw className="mr-2 h-3.5 w-3.5" />
                    Load Default Servers
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleClearServers}
                    className="h-7 text-xs"
                  >
                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                    Clear All Servers
                  </Button>
                </div>
              </div>
              <ScrollArea className="h-[300px] border rounded-md">
                <div className="p-3 space-y-2">
                  {servers.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground text-sm">
                      No API servers configured
                    </div>
                  ) : (
                    servers.map((server) => {
                    const isEditing = editingId === server.id;
                    const isActive = activeServerId === server.id;

                    return (
                      <div
                        key={server.id}
                        className={`border rounded-lg overflow-hidden transition-colors ${
                          isActive
                            ? 'border-primary bg-primary/5'
                            : 'border-border bg-muted/20'
                        }`}
                      >
                        {isEditing ? (
                          <div className="p-3 space-y-3">
                            <div>
                              <Label htmlFor={`edit-name-${server.id}`} className="text-xs mb-1 block">
                                Server Name
                              </Label>
                              <Input
                                id={`edit-name-${server.id}`}
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                className="h-8 text-xs"
                                placeholder="Server name"
                              />
                            </div>
                            <div>
                              <Label htmlFor={`edit-url-${server.id}`} className="text-xs mb-1 block">
                                API URL
                              </Label>
                              <Input
                                id={`edit-url-${server.id}`}
                                value={editUrl}
                                onChange={(e) => setEditUrl(e.target.value)}
                                className="h-8 text-xs font-mono"
                                placeholder="http://localhost:8080/api"
                              />
                            </div>
                            <div className="flex gap-2">
                              <Button
                                onClick={handleSaveEdit}
                                size="sm"
                                className="flex-1 h-7 text-xs"
                              >
                                <Check size={12} className="mr-1" />
                                Save
                              </Button>
                              <Button
                                onClick={handleCancelEdit}
                                size="sm"
                                variant="outline"
                                className="flex-1 h-7 text-xs"
                              >
                                <X size={12} className="mr-1" />
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-3">
                            <div className="flex items-center justify-between mb-2 gap-2">
                              <button
                                onClick={() => handleStartEdit(server.id, server.name, server.url)}
                                className="text-sm font-medium hover:text-primary transition-colors text-left flex-1 min-w-0"
                              >
                                {server.name}
                              </button>
                              <div className="flex items-center gap-2">
                                {isActive ? (
                                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-primary text-primary-foreground whitespace-nowrap">
                                    Active
                                  </span>
                                ) : (
                                  <Button
                                    onClick={() => setActiveServer(server.id)}
                                    size="sm"
                                    variant="outline"
                                    className="h-6 px-2 text-[10px] font-semibold whitespace-nowrap"
                                  >
                                    Set Active
                                  </Button>
                                )}
                                {servers.length > 1 && (
                                  <Button
                                    onClick={() => handleRemoveServer(server.id)}
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 w-6 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                                  >
                                    <Trash2 size={14} />
                                  </Button>
                                )}
                              </div>
                            </div>
                            <p className="text-xs text-muted-foreground font-mono break-all bg-muted/30 p-2 rounded border">
                              {server.url}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })
                  )}
                </div>
              </ScrollArea>
            </div>

            {/* Add Server Section */}
            <div className="border-t pt-4 mt-4">
              {showAddForm ? (
                <div className="space-y-3">
                  <div>
                    <Label htmlFor="new-server-name" className="text-xs mb-1 block">
                      Server Name
                    </Label>
                    <Input
                      id="new-server-name"
                      value={newServerName}
                      onChange={(e) => setNewServerName(e.target.value)}
                      className="h-8 text-xs"
                      placeholder="Production Server"
                    />
                  </div>
                  <div>
                    <Label htmlFor="new-server-url" className="text-xs mb-1 block">
                      API URL
                    </Label>
                    <Input
                      id="new-server-url"
                      value={newServerUrl}
                      onChange={(e) => setNewServerUrl(e.target.value)}
                      className="h-8 text-xs font-mono"
                      placeholder="http://localhost:8080/api"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={handleAddServer}
                      size="sm"
                      className="flex-1 h-8 text-xs"
                      disabled={!newServerName.trim() || !newServerUrl.trim()}
                    >
                      <Check size={12} className="mr-1" />
                      Add Server
                    </Button>
                    <Button
                      onClick={() => {
                        setShowAddForm(false);
                        setNewServerName('');
                        setNewServerUrl('');
                      }}
                      size="sm"
                      variant="outline"
                      className="h-8 px-3 text-xs"
                    >
                      <X size={12} />
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  onClick={() => setShowAddForm(true)}
                  className="w-full h-9 text-xs gap-2"
                >
                  <Plus size={14} />
                  Add API Server
                </Button>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  </>
  );
}
