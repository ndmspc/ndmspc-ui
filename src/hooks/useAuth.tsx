import { useState, useEffect, useRef } from "react";
import Keycloak from "keycloak-js";


const client = new Keycloak({
  url: import.meta.env.VITE_KEYCLOAK_URL,
  realm: import.meta.env.VITE_KEYCLOAK_REALM,
  clientId: import.meta.env.VITE_KEYCLOAK_CLIENT,
});

export interface UserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  given_name?: string;
  family_name?: string;
  preferred_username?: string;
  picture?: string;
  locale?: string;
  phone_number?: string;
  phone_number_verified?: boolean;
  realm_access?: {
    roles?: string[];
  };
  resource_access?: {
    [clientId: string]: {
      roles?: string[];
    };
  };
  groups?: string[];
  attributes?: Record<string, string | string[]>;
  updated_at?: number;
  birthdate?: string;
  gender?: string;
}


const useAuth = (): [boolean, string | null, UserInfo | null, () => void, () => void, boolean, boolean | null, () => Promise<void>, string | null] => {
  const initState = useRef<"idle" | "in-progress" | "ready">("idle");
  const [token, setToken] = useState<string | null>(null);
  const [isLogin, setLogin] = useState(false);
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [keycloakAvailable, setKeycloakAvailable] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const initTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasConfig =
    Boolean(import.meta.env.VITE_KEYCLOAK_URL) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_REALM) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_CLIENT);

  // Simple check if server responds (any status including 302)
  const isServerRunning = async (): Promise<boolean> => {
    if (!hasConfig) return false;
    
    try {
      const keycloakUrl = import.meta.env.VITE_KEYCLOAK_URL;
      
      await fetch(keycloakUrl, {
        method: 'HEAD',
        mode: 'no-cors', // Bypass CORS check
        signal: AbortSignal.timeout(2000),
      });
      
      // Any response (including opaque responses) means server is up
      return true;
    } catch (error) {
      // Network error means server is down
      return false;
    }
  };

  const initAuth = (onLoad?: "login-required") => {
    if (initState.current === "in-progress") return Promise.resolve(false);
    
    // Check if already initialized and authenticated
    if (initState.current === "ready" || client.authenticated) {
      if (onLoad === "login-required") {
        client.login();
      }
      return Promise.resolve(true);
    }
    
    if (!hasConfig) {
      initState.current = "idle";
      setIsLoading(false);
      return Promise.resolve(false);
    }
    initState.current = "in-progress";
    
    // For initial check (no onLoad), fail fast (don't block UI)
    // For login-required, try harder (user explicitly clicked login)
    const timeout = !onLoad ? 3000 : 8000;

    if (!onLoad) {
      setIsLoading(true);
    }

    console.log(`Starting Keycloak initialization (${onLoad ? onLoad : "manual check"}, timeout: ${timeout}ms)...`);
    console.log("Keycloak config:", {
      url: import.meta.env.VITE_KEYCLOAK_URL,
      realm: import.meta.env.VITE_KEYCLOAK_REALM,
      clientId: import.meta.env.VITE_KEYCLOAK_CLIENT,
    });

    const initOptions: any = {
      checkLoginIframe: false,
      enableLogging: true,
    };

    // Only add onLoad if provided
    if (onLoad) {
      initOptions.onLoad = onLoad;
    }

    // Create a timeout promise that rejects after specified duration
    const timeoutPromise = new Promise<never>((_, reject) => {
      initTimeoutRef.current = setTimeout(() => {
        reject(new Error(`Keycloak initialization timeout (${timeout}ms) - service may be unavailable`));
      }, timeout);
    });

    return Promise.race([
      client.init(initOptions),
      timeoutPromise,
    ])
      .then((res) => {
        if (initTimeoutRef.current) {
          clearTimeout(initTimeoutRef.current);
        }
        initState.current = "ready";
        setKeycloakAvailable(true);
        console.log("Keycloak init success, authenticated:", res);
        console.log("Token:", client.token);
        setLogin(res);
        setToken(client.token ?? null);

        if (res) {
          return client.loadUserInfo();
        }

        return null;
      })
      .then((info) => {
        if (info) {
          console.log("User info loaded:", info);
          setUserInfo(info as UserInfo);
        }

        return true;
      })
      .catch(async (error) => {
        if (initTimeoutRef.current) {
          clearTimeout(initTimeoutRef.current);
        }
        initState.current = "idle";
        
        const errorMessage = error?.message || String(error);
        console.error(`Keycloak ${onLoad} error:`, errorMessage);
        
        // Check if server is even running with a simple HEAD request
        const serverRunning = await isServerRunning();
        
        if (!serverRunning) {
          console.warn("Server is not responding - marking Keycloak as unavailable");
          setKeycloakAvailable(false);
          
          // Reset initialization state to prevent redirects
          initState.current = "idle";
          
          // Try to use existing SSO info even when service is down
          console.log("Checking for existing SSO session...");
          if (client.token && client.tokenParsed) {
            const now = Math.floor(Date.now() / 1000);
            const tokenExp = client.tokenParsed.exp;
            
            if (tokenExp && tokenExp > now) {
              console.log("Found valid stored token, using it despite service being down");
              initState.current = "ready";
              setLogin(true);
              setToken(client.token);
              
              // Try to extract user info from token
              const tokenParsed = client.tokenParsed as any;
              const userInfoFromToken: UserInfo = {
                sub: tokenParsed.sub,
                email: tokenParsed.email,
                email_verified: tokenParsed.email_verified,
                name: tokenParsed.name,
                given_name: tokenParsed.given_name,
                family_name: tokenParsed.family_name,
                preferred_username: tokenParsed.preferred_username,
                realm_access: tokenParsed.realm_access,
                resource_access: tokenParsed.resource_access,
                groups: tokenParsed.groups,
              };
              
              setUserInfo(userInfoFromToken);
              console.log("Using user info from stored token:", userInfoFromToken);
              return true;
            } else {
              console.log("Stored token is expired");
            }
          } else {
            console.log("No stored token found");
          }
        } else {
          // Server is running - mark as available even though init failed
          // This allows user to retry login
          console.log("Server is running and responsive - marking as available");
          setKeycloakAvailable(true);
        }
        
        if (onLoad === "login-required") {
          console.error("Keycloak login error details:", {
            message: errorMessage,
            name: error?.name,
            serverRunning: serverRunning,
          });
          
          // Set user-friendly error message
          if (errorMessage.includes("initialized once")) {
            setErrorMessage("Authentication session conflict. Please refresh the page to retry.");
          } else if (!serverRunning) {
            setErrorMessage("Authentication service is unavailable. Please try again later.");
          } else {
            setErrorMessage("Login failed. Please try again.");
          }
        }
        
        return false;
      })
      .finally(() => {
        console.log(`Keycloak ${onLoad} initialization complete`);
        if (!onLoad) {
          setIsLoading(false);
        }
      });
  };

  const login = async () => {
    console.log("Initiating Keycloak login...");
    
    // Clear previous error
    setErrorMessage(null);
    
    // Check if server is available first
    const serverRunning = await isServerRunning();
    
    if (!serverRunning) {
      console.error("Cannot login - Keycloak server is not available");
      setKeycloakAvailable(false);
      setErrorMessage("Authentication service is unavailable. Please try again later.");
      initState.current = "idle"; // Reset state to prevent redirect
      return;
    }
    
    // If already authenticated or ready, just trigger login
    if (client.authenticated || initState.current === "ready") {
      console.log("Server is available, proceeding with login redirect...");
      client.login();
      return;
    }
    
    console.log("Keycloak server is available, initializing with login-required...");
    // Try to initialize with login-required
    initAuth("login-required");
  };

  useEffect(() => {
    // Initialize without auto-redirect - user must manually click "Sign In"
    initAuth();
    
    return () => {
      if (initTimeoutRef.current) {
        clearTimeout(initTimeoutRef.current);
      }
    };
  }, []);


  const logout = () => {
    client.logout({
      redirectUri: window.location.origin
    });
  };

  const retryLogin = async () => {
    console.log("Retrying Keycloak connection...");
    
    // Clear previous error
    setErrorMessage(null);
    
    // If already authenticated, just update the state
    if (client.authenticated) {
      console.log("Already authenticated, updating state");
      initState.current = "ready";
      setKeycloakAvailable(true);
      setLogin(true);
      setToken(client.token ?? null);
      
      try {
        const info = await client.loadUserInfo();
        setUserInfo(info as UserInfo);
      } catch (error) {
        console.warn("Could not load user info", error);
      }
      
      setIsLoading(false);
      return;
    }
    
    // Only reset if not already initialized
    if (initState.current !== "ready") {
      initState.current = "idle";
    }
    
    setKeycloakAvailable(null);
    setIsLoading(true);
    
    // Try to initialize again
    await initAuth();
  };

  useEffect(() => {
    if (!isLogin) return;
    const interval = setInterval(() => {
      client.updateToken(60)
        .then((refreshed) => {
          if (refreshed) {
            console.log('Token refreshed');
            setToken(client.token ?? null);
          }
        })
        .catch((error) => {
          console.log('Failed to refresh token:', error);
          logout();
        });
    }, 60000);
    return () => clearInterval(interval);
  }, [isLogin]);

  return [isLogin, token, userInfo, login, logout, isLoading, keycloakAvailable, retryLogin, errorMessage];
};

export default useAuth;
export { client };
