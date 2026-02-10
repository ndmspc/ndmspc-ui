import { User, Shield, LogOut, Mail, Settings, LogIn, AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import useAuth from "../../hooks/useAuth";

export function UserAccount() {
  const hasConfig =
    Boolean(import.meta.env.VITE_KEYCLOAK_URL) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_REALM) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_CLIENT);
  const [isAuthenticated, , userInfo, login, logout, , keycloakAvailable, retryLogin, errorMessage] = useAuth();

  if (!hasConfig) return null;

  return (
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
            <DropdownMenuItem className="cursor-pointer">
              <Settings className="mr-2 h-4 w-4 opacity-70" />
              <span className="text-xs">Preferences</span>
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
  );
}
