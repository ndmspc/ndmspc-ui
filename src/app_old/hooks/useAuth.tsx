import { useState, useEffect } from "react";
import Keycloak from "keycloak-js";

import { env } from "@/lib/utils/runtimeEnv";

const client = new Keycloak({
  url: env("VITE_KEYCLOAK_URL") ?? "",
  realm: env("VITE_KEYCLOAK_REALM") ?? "",
  clientId: env("VITE_KEYCLOAK_CLIENT") ?? "",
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

/**
 * The Keycloak/OAuth flow is owned by the library's NdmspcAuthService
 * (src/lib/auth) now. The legacy app must not initialize a second keycloak-js
 * client: both would share the OAuth redirect URI and fight over the
 * authorization code. The UI (and its "Guest" state) is kept, but Keycloak is
 * not initialized from here.
 */
const LEGACY_KEYCLOAK_ENABLED = false;

const hasConfig =
  LEGACY_KEYCLOAK_ENABLED &&
  Boolean(env("VITE_KEYCLOAK_URL")) &&
  Boolean(env("VITE_KEYCLOAK_REALM")) &&
  Boolean(env("VITE_KEYCLOAK_CLIENT"));

/**
 * keycloak-js only allows client.init() once per page load. Several components
 * mount their own useAuth() instance (the header user menu and the websocket
 * connection page), so initialization is shared at module level: the first
 * instance performs it, every other instance waits on the same promise. This
 * also makes login() work from any instance - it never re-inits an already
 * initialized client, it simply calls client.login() like the user menu does.
 */

let sharedInit: Promise<boolean> | null = null;
let initTimeoutRefGlobal: ReturnType<typeof setTimeout> | null = null;

const INIT_TIMEOUT_MS = 3_000;
const LOGIN_TIMEOUT_MS = 8_000;

function runSharedInit(onLoad?: "login-required"): Promise<boolean> {
  // Already initialized (by any instance): keycloak forbids a second init.
  if (client.didInitialize) {
    return Promise.resolve(Boolean(client.authenticated));
  }
  if (!sharedInit) {
    const timeoutMs = onLoad ? LOGIN_TIMEOUT_MS : INIT_TIMEOUT_MS;

    sharedInit = new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        if (initTimeoutRefGlobal) {
          clearTimeout(initTimeoutRefGlobal);
          initTimeoutRefGlobal = null;
        }
        resolve(value);
      };

      initTimeoutRefGlobal = setTimeout(() => finish(false), timeoutMs);

      const initOptions: Parameters<typeof client.init>[0] = {
        checkLoginIframe: false,
        enableLogging: true,
        ...(onLoad ? { onLoad } : {}),
      };

      client
        .init(initOptions)
        .then((authenticated) => finish(Boolean(authenticated)))
        .catch(() => finish(false));
    });
  }
  return sharedInit;
}

// Derives UserInfo from the already-parsed keycloak token (used when the
// identity provider is temporarily unreachable but a token is still valid).
function userInfoFromToken(): UserInfo | null {
  const parsed = client.tokenParsed as Record<string, unknown> | null;
  if (!parsed) return null;
  return {
    sub: typeof parsed.sub === "string" ? parsed.sub : undefined,
    email: typeof parsed.email === "string" ? parsed.email : undefined,
    email_verified: parsed.email_verified === true,
    name: typeof parsed.name === "string" ? parsed.name : undefined,
    given_name: typeof parsed.given_name === "string" ? parsed.given_name : undefined,
    family_name: typeof parsed.family_name === "string" ? parsed.family_name : undefined,
    preferred_username:
      typeof parsed.preferred_username === "string" ? parsed.preferred_username : undefined,
    realm_access: (parsed.realm_access as UserInfo["realm_access"]) ?? undefined,
    resource_access: (parsed.resource_access as UserInfo["resource_access"]) ?? undefined,
    groups: Array.isArray(parsed.groups) ? (parsed.groups as string[]) : undefined,
  };
}

// Simple check if the keycloak server responds (any status including 302).
async function isServerRunning(): Promise<boolean> {
  if (!hasConfig) return false;
  try {
    const keycloakUrl = env("VITE_KEYCLOAK_URL") ?? "";
    await fetch(keycloakUrl, {
      method: "HEAD",
      mode: "no-cors", // Bypass CORS check
      signal: AbortSignal.timeout(2000),
    });
    // Any response (including opaque responses) means server is up
    return true;
  } catch {
    // Network error means server is down
    return false;
  }
}

type AuthTuple = [
  isLogin: boolean,
  token: string | null,
  userInfo: UserInfo | null,
  login: () => Promise<void>,
  logout: () => void,
  isLoading: boolean,
  keycloakAvailable: boolean | null,
  retryLogin: () => Promise<void>,
  errorMessage: string | null,
];

const useAuth = (): AuthTuple => {
  const [token, setToken] = useState<string | null>(null);
  const [isLogin, setLogin] = useState(false);
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [keycloakAvailable, setKeycloakAvailable] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Mirror the shared keycloak client state into this hook instance.
  const syncFromClient = async () => {
    const authenticated = Boolean(client.authenticated);
    setLogin(authenticated);
    setToken(client.token ?? null);
    setKeycloakAvailable(true);
    if (authenticated) {
      try {
        const info = (await client.loadUserInfo()) as UserInfo | null;
        if (info) setUserInfo(info);
      } catch {
        setUserInfo(userInfoFromToken());
      }
    }
  };

  const initAuth = async (onLoad?: "login-required"): Promise<boolean> => {
    if (!hasConfig) {
      setIsLoading(false);
      return false;
    }

    const authenticated = await runSharedInit(onLoad);
    setIsLoading(false);
    if (authenticated) {
      await syncFromClient();
    } else {
      setLogin(false);
      setKeycloakAvailable(true);
      setToken(client.token ?? null);
    }
    return authenticated;
  };

  const login = async () => {
    // Keycloak is owned by the library's NdmspcAuthService; this legacy hook is
    // a no-op while legacy Keycloak is disabled.
    if (!hasConfig) return;

    // Clear previous error
    setErrorMessage(null);

    // Check if server is available first
    const serverRunning = await isServerRunning();
    if (!serverRunning) {
      console.error("Cannot login - Keycloak server is not available");
      setKeycloakAvailable(false);
      setErrorMessage("Authentication service is unavailable. Please try again later.");
      return;
    }

    // If the client was already initialized (by any useAuth instance), a plain
    // client.login() redirect is all that is needed - same as the user menu.
    if (client.didInitialize || client.authenticated) {
      client.login();
      return;
    }

    // First init ever with login-required: keycloak redirects during init.
    const ok = await initAuth("login-required");
    if (!ok && !client.authenticated) {
      setErrorMessage("Login failed. Please try again.");
    }
  };

  const logout = () => {
    client.logout({
      redirectUri: window.location.origin,
    });
  };

  const retryLogin = async () => {
    // Clear previous error
    setErrorMessage(null);

    // If already authenticated, just update the state
    if (client.authenticated) {
      setKeycloakAvailable(true);
      setLogin(true);
      setToken(client.token ?? null);
      try {
        const info = (await client.loadUserInfo()) as UserInfo | null;
        if (info) setUserInfo(info);
      } catch {
        setUserInfo(userInfoFromToken());
      }
      setIsLoading(false);
      return;
    }

    setKeycloakAvailable(null);
    setIsLoading(true);

    // Try to initialize again (no-op if init already happened) or send the
    // user to the login page when the client is initialized but has no session.
    const ok = await runSharedInit();
    setIsLoading(false);
    if (ok) {
      await syncFromClient();
    } else if (client.didInitialize) {
      client.login();
    }
  };

  useEffect(() => {
    // Initialize without auto-redirect - user must manually click "Sign In".
    // The setState calls happen after the shared keycloak init resolves (an
    // async external-system subscription), not synchronously in the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void initAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isLogin) return;
    const interval = setInterval(() => {
      client
        .updateToken(60)
        .then((refreshed) => {
          if (refreshed) {
            setToken(client.token ?? null);
          }
        })
        .catch(() => {
          logout();
        });
    }, 60000);
    return () => clearInterval(interval);
  }, [isLogin]);

  return [isLogin, token, userInfo, login, logout, isLoading, keycloakAvailable, retryLogin, errorMessage];
};

export default useAuth;
export { client };
