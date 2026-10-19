import "@ndmspc/ndmvr-core";

// Core's published declarations omit these broker methods used by the legacy app.
// Keep the actual NDMVR 1.4 declarations for its components and remaining API.
declare module "@ndmspc/ndmvr-core" {
  interface Broker {
    send(data: string): void;
  }
  interface BrokerManager {
    getBrokerStatus(url: string): {
      exists: boolean;
      connected?: boolean;
      connecting?: boolean;
      state?: string;
      url?: string;
    };
  }
}
