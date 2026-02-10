import { User, Shield, LogOut, Mail, Settings, LogIn, AlertCircle, RefreshCw, Trash2, RotateCcw, FolderOpen } from "lucide-react";
import { useState } from "react";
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
import useAuth from "../../hooks/useAuth";
import { useStore } from "../../store/useStore";

export function UserAccount() {
  const [showSettings, setShowSettings] = useState(false);
  const { workspaces, deleteWorkspace, clearAllWorkspaces, resetToDefaults } = useStore();
  
  const hasConfig =
    Boolean(import.meta.env.VITE_KEYCLOAK_URL) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_REALM) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_CLIENT);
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

  if (!hasConfig) return null;

  return (
    <>
      <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-full border border-border/50 bg-background overflow-hidden hover:bg-muted transition-colors"
        >
          {userInfo?.picture ? (
            <img src={userInfo.picture} alt={userInfo.preferred_username} className="h-full w-full object-cover" />
          ) : (
            <User className="h-4 w-4 opacity-70" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 font-sans shadow-xl border-border/50">
        {isAuthenticated ? (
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
              <span className="text-xs">Workspace Settings</span>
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
            <DropdownMenuLabel className="p-3">
              <span className="text-sm font-bold">Guest User</span>
              <p className="text-[10px] text-muted-foreground mt-1">Please sign in to access all features.</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            
            <DropdownMenuItem className="cursor-pointer" onClick={() => setShowSettings(true)}>
              <Settings className="mr-2 h-4 w-4 opacity-70" />
              <span className="text-xs">Workspace Settings</span>
            </DropdownMenuItem>
            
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
      </DropdownMenuContent>
    </DropdownMenu>

    {/* Workspace Settings Dialog */}
    <Dialog open={showSettings} onOpenChange={setShowSettings}>
      <DialogContent className="max-w-2xl max-h-[80vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderOpen className="h-5 w-5" />
            Workspace Management
          </DialogTitle>
          <DialogDescription>
            Manage your workspaces and localStorage settings
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-6">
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
        </div>
      </DialogContent>
    </Dialog>
  </>
  );
}
