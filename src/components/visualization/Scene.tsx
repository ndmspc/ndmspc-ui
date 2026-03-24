import { useRef, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  PerspectiveCamera,
  Environment,
  ContactShadows,
} from "@react-three/drei";
import { useKeyboard } from "../../hooks/useKeyboard";
import { SpatialInspector } from "../inspection/SpatialInspector";
import { SpatialProgressDialog } from "../workspace/SpatialProgressDialog";
import { useCanvasStore } from "../../store/useCanvasStore";
import * as THREE from "three";
import { Menu, BinInfo, configSubjectGet, NdmvrContent, DrawOptions } from "@ndmspc/ndmvr";
import { createXRStore, XR } from "@react-three/xr";

const SLOG = (tag: string, ...args: any[]) =>
  console.log(`%c[Scene:${tag}]`, "color:#f59e0b;font-weight:bold", ...args);

export interface SceneProps {
  isSpatialMode: boolean;
  isExpanded: boolean;
  activeWorkspace: any;
  liveJson: any;
  onFormChange: (data: any) => void;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUrlLoad?: (url?: string) => void;
  url: string;
  setUrl: (url: string) => void;
  isLoading: boolean;
  error: string | null;
  onExport: (workspaceId: string) => void;
  onRun: (workspaceId: string) => Promise<void>;
  onRenameWorkspace: () => void;
  onDeleteWorkspace: () => void;
  showProgress: boolean;
  progressItems: Array<{ key: string; status: 'pending' | 'success' | 'error' | 'warning'; message?: string; inputData?: any }>;
  isExecuting: boolean;
  autoCloseProgress: boolean;
  selectedRequestKeys: Set<string>;
  expandedRequestKeys: Set<string>;
  onExecute: () => void;
  onCloseProgress: () => void;
  onToggleSelect: (index: number) => void;
  onToggleExpand: (key: string) => void;
  setAutoCloseProgress: (value: boolean) => void;
  wsConnected?: boolean;
  onConnectWs: () => void;
  handleApiFetch: () => Promise<void>;
  handleResetHistory: () => void;
  onDeleteProperty: (key: string) => Promise<void>;
}

export function Scene({
                        isSpatialMode,
                        isExpanded,
                        activeWorkspace,
                        liveJson,
                        onFormChange,
                        onFileUpload,
                        onUrlLoad,
                        url,
                        setUrl,
                        isLoading,
                        error,
                        onExport,
                        onRun,
                        onRenameWorkspace,
                        onDeleteWorkspace,
                        showProgress,
                        progressItems,
                        isExecuting,
                        autoCloseProgress,
                        selectedRequestKeys,
                        expandedRequestKeys,
                        onExecute,
                        onCloseProgress,
                        onToggleSelect,
                        onToggleExpand,
                        setAutoCloseProgress,
                        wsConnected = true,
                        onConnectWs,
                        handleApiFetch,
                        handleResetHistory,
                        onDeleteProperty,
                      }: SceneProps) {
      const { invalidate } = useThree();
    const activeContainer = useCanvasStore((s) => s.container);
  const keys = useKeyboard();
  const rotation = useRef({ x: 0, y: 0 });
  const isDragging = useRef(false);
  const xrStore = createXRStore();

  // const [histogramIds, setHistogramIds] = useState<string[]>([]);

  useEffect(() => {
    const sub = configSubjectGet()
      .getObservable()
      .subscribe((c: any) => {
        const pads = c?.config?.environment?.histogramPads ?? [];
        const ids = pads.map((p: any) => p.id).filter(Boolean);
        SLOG("config-pads", "raw pads:", pads, "→ ids:", ids);
        // setHistogramIds(ids);
      });
    return () => sub.unsubscribe();
  }, []);

  useEffect(() => {
    invalidate();
  }, [showProgress, progressItems, isExpanded, activeWorkspace, liveJson, invalidate]);

  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as Node | null;
      if (!activeContainer || !target || !activeContainer.contains(target)) {
        isDragging.current = false;
        return;
      }
      isDragging.current = true;
    };
    const handleMouseUp = () => (isDragging.current = false);
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current || !isSpatialMode) return;
      rotation.current.y -= e.movementX * 0.002;
      rotation.current.x -= e.movementY * 0.002;
      rotation.current.x = Math.max(-Math.PI / 2.1, Math.min(Math.PI / 2.1, rotation.current.x));
    };
    // Capture phase guarantees drag start detection even through portal/fullscreen layering.
    window.addEventListener("mousedown", handleMouseDown, true);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("mousemove", handleMouseMove);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown, true);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, [activeContainer, isSpatialMode]);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const DISABLE = false;

  useFrame((_, delta) => {
    if (!isSpatialMode || !cameraRef.current) return;

    const camera = cameraRef.current;

    camera.rotation.set(rotation.current.x, rotation.current.y, 0, "YXZ");

    const moveSpeed = 12 * delta;
    const { forward, backward, left, right, up, down } = keys;

    const forwardVec = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const sideVec = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const worldUp = new THREE.Vector3(0, 1, 0);

    if (forward)  camera.position.addScaledVector(forwardVec, moveSpeed);
    if (backward) camera.position.addScaledVector(forwardVec, -moveSpeed);
    if (left)     camera.position.addScaledVector(sideVec, -moveSpeed);
    if (right)    camera.position.addScaledVector(sideVec, moveSpeed);
    if (up)       camera.position.addScaledVector(worldUp, moveSpeed);
    if (down)     camera.position.addScaledVector(worldUp, -moveSpeed);
  });

  // SLOG("render", `isSpatialMode=${isSpatialMode}  histogramIds=`, histogramIds);

  return (
    <>
      <PerspectiveCamera ref={cameraRef} makeDefault position={[0, 2, 6]} lookAt={[0, 0, 0]} />
      <Environment preset="city" />
      <ambientLight intensity={0.5} />
      <pointLight position={[10, 10, 10]} intensity={1.5} />

      <XR store={xrStore}>
        {isSpatialMode && (
          <>
            <NdmvrContent>
              <Menu defaultOpen={false} scale={0.06} offset={{ x: 0, y: 0, z: -0.5 }}>
                <BinInfo/>
                {/* <Demo />
                <HttpConnectionMenu />
                <WsConnectionMenu /> */}
                <DrawOptions />
                {/* <SettingsPanel />
                <HelperTips /> */}
              </Menu>
            </NdmvrContent>

            {isExpanded && DISABLE && (
              <group position={[2.5, 1.5, 0]}>
                <SpatialInspector
                  activeWorkspace={activeWorkspace}
                  onFormChange={onFormChange}
                  onFileUpload={onFileUpload}
                  onUrlLoad={onUrlLoad}
                  url={url}
                  setUrl={setUrl}
                  isLoading={isLoading}
                  error={error}
                  onExport={onExport}
                  onRun={onRun}
                  onRenameWorkspace={onRenameWorkspace}
                  onDeleteWorkspace={onDeleteWorkspace}
                  onDeleteProperty={onDeleteProperty}
                  liveJson={liveJson}
                  wsConnected={wsConnected}
                  onConnectWs={onConnectWs}
                  onResetHistory={handleResetHistory}
                  onApiFetch={handleApiFetch}
                />
              </group>
            )}

            {showProgress && DISABLE && (
              <SpatialProgressDialog
                progressItems={progressItems}
                isExecuting={isExecuting}
                autoCloseProgress={autoCloseProgress}
                selectedRequestKeys={selectedRequestKeys}
                expandedRequestKeys={expandedRequestKeys}
                group={activeWorkspace?.inspector?.group}
                onExecute={onExecute}
                onClose={onCloseProgress}
                onToggleSelect={onToggleSelect}
                onToggleExpand={onToggleExpand}
                setAutoCloseProgress={setAutoCloseProgress}
              />
            )}

            <gridHelper args={[40, 40, 0x888888, 0x444444]} position={[0, 0, 0]} />
            <ContactShadows position={[0, 0, 0]} opacity={0.5} scale={20} blur={2.5} />
          </>
        )}
      </XR>
    </>
  );
}

