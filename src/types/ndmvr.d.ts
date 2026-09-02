declare module "@ndmspc/ndmvr" {
  import type { ComponentType, ReactNode, RefObject } from "react";
  import type { Observable } from "rxjs";
  import type * as THREE from "three";

  type AnyRecord = Record<string, unknown>;

  interface BrokerStatus {
    exists: boolean;
    connected?: boolean;
    connecting?: boolean;
    state?: string;
    url?: string;
  }

  interface Broker {
    send: (data: string) => void;
    ws?: WebSocket;
  }

  interface BrokerManager {
    disconnectWsByUrl: (url?: string) => void;
    getBrokerByUrl: (url: string, autoConnect?: boolean) => Broker | undefined;
    getBrokerStatus: (url: string) => BrokerStatus;
    getSubject: () => Observable<unknown>;
  }

  interface HistogramSubject {
    getStream: (id: string) => Observable<any>;
    next: (event: any) => Promise<void> | void;
  }

  interface ConfigSubject {
    getObservable: () => Observable<any>;
    getValue: () => any;
    next: (config: any) => any;
  }

  interface MenuProps extends AnyRecord {
    children?: ReactNode;
    defaultOpen?: boolean;
    originRef?: RefObject<THREE.Group>;
    scale?: number;
    offset?: { x: number; y: number; z: number };
  }

  interface NdmvrContentProps extends AnyRecord {
    children?: ReactNode;
  }

  export const Menu: ComponentType<MenuProps>;
  export const BinInfo: ComponentType<AnyRecord>;
  export const DrawOptions: ComponentType<AnyRecord>;
  export const NdmvrContent: ComponentType<NdmvrContentProps>;

  export function brokerManagerGet(): BrokerManager;
  export function histogramSubjectGet(): HistogramSubject;
  export function configSubjectGet(): ConfigSubject;

  export class HistogramJsrootClass {
    constructor(id: string, rootObj: any, camera: THREE.Camera);
    buildPromise: Promise<void>;
    getHistogramMesh(): THREE.Object3D;
    updateHistogram(histo: any): void;
    remove(): void;
  }

  export class THnPainter {
    constructor(histo: any, id: string, opts?: any);
    mesh: THREE.Object3D;
    wireframe: { wireframe: THREE.Object3D };
    limits: { position: THREE.Vector3; scale: THREE.Vector3 };
    updateHistogram(histo: any): void;
    remove?(): void;
  }
}