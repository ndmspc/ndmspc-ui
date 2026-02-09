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


const useAuth = (): [boolean, string | null, UserInfo | null, () => void, () => void, boolean] => {
  const initState = useRef<"idle" | "in-progress" | "ready">("idle");
  const [token, setToken] = useState<string | null>(null);
  const [isLogin, setLogin] = useState(false);
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const hasConfig =
    Boolean(import.meta.env.VITE_KEYCLOAK_URL) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_REALM) &&
    Boolean(import.meta.env.VITE_KEYCLOAK_CLIENT);

  const initAuth = (onLoad: "check-sso" | "login-required") => {
    if (initState.current === "in-progress") return Promise.resolve(false);
    if (initState.current === "ready") {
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
    setIsLoading(true);

    console.log("Starting Keycloak initialization...");
    console.log("Keycloak config:", {
      url: import.meta.env.VITE_KEYCLOAK_URL,
      realm: import.meta.env.VITE_KEYCLOAK_REALM,
      clientId: import.meta.env.VITE_KEYCLOAK_CLIENT,
    });

    return client
      .init({
        onLoad,
        checkLoginIframe: false,
        enableLogging: true,
      })
      .then((res) => {
        initState.current = "ready";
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
      .catch((error) => {
        initState.current = "idle";
        if (onLoad !== "check-sso") {
          console.error("Keycloak error:", error);
        }
        return false;
      })
      .finally(() => {
        console.log("Keycloak initialization complete");
        setIsLoading(false);
      });
  };

  const login = () => {
    initAuth("login-required");
  };
  useEffect(() => {
    initAuth("check-sso");
  }, []);


  const logout = () => {
    client.logout({
      redirectUri: window.location.origin
    });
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

  return [isLogin, token, userInfo, login, logout, isLoading];
};

export default useAuth;
export { client };
