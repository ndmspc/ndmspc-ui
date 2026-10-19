import { useRef, useEffect, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  PerspectiveCamera,
  Environment,
  ContactShadows,
  Text,
} from "@react-three/drei";
import { createXRStore, XR, XROrigin, useXR } from "@react-three/xr";
import { useKeyboard } from "../../hooks/useKeyboard";
import { SpatialInspector } from "../inspection/SpatialInspector";
import { SpatialProgressDialog } from "../workspace/SpatialProgressDialog";
import { useCanvasStore } from "../../store/useCanvasStore";
import * as THREE from "three";
import {
  // Menu,
  // BinInfo,
  configSubjectGet,
  // NdmvrContent,
  // DrawOptions,
} from "@ndmspc/ndmvr";
import VRController from "./VRController";

const SLOG = (tag: string, ...args: any[]) =>
  console.log(`%c[Scene:${tag}]`, "color:#f59e0b;font-weight:bold", ...args);

const ENABLE_SPATIAL_UI = true;
const INITIAL_INSPECTOR_POSITION = new THREE.Vector3(5, 1.5, -1.5);

function InspectorMoveHandle({
  position,
  onMove,
}: {
  position: THREE.Vector3;
  onMove: (position: THREE.Vector3) => void;
}) {
  const { camera } = useThree();
  const session = useXR((s) => s.session);
  const referenceSpace = useXR((s) => s.originReferenceSpace);
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const rawDragState = useRef<{
    inputSource: XRInputSource;
    plane: THREE.Plane;
    offset: THREE.Vector3;
  } | null>(null);
  const rayOrigin = useRef(new THREE.Vector3());
  const rayDirection = useRef(new THREE.Vector3());
  const rayQuaternion = useRef(new THREE.Quaternion());
  const rawRay = useRef(new THREE.Ray());
  const dragState = useRef<{
    plane: THREE.Plane;
    offset: THREE.Vector3;
    pointerId: number;
  } | null>(null);

  const startDrag = (event: any) => {
    event.stopPropagation();

    const normal = new THREE.Vector3();
    camera.getWorldDirection(normal);

    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, position);
    const hit = new THREE.Vector3();
    event.ray.intersectPlane(plane, hit);

    dragState.current = {
      plane,
      offset: position.clone().sub(hit),
      pointerId: event.pointerId,
    };

    event.target.setPointerCapture?.(event.pointerId);
    setDragging(true);
  };

  const moveDrag = (event: any) => {
    const state = dragState.current;
    if (!state || state.pointerId !== event.pointerId) return;
    event.stopPropagation();

    const hit = new THREE.Vector3();
    if (!event.ray.intersectPlane(state.plane, hit)) return;
    onMove(hit.add(state.offset));
  };

  const stopDrag = (event: any) => {
    const state = dragState.current;
    if (!state || state.pointerId !== event.pointerId) return;
    event.stopPropagation();
    event.target.releasePointerCapture?.(event.pointerId);
    dragState.current = null;
    setDragging(false);
  };

  useEffect(() => {
    if (!session || !referenceSpace) return;

    const getInputRay = (inputSource: XRInputSource, frame: XRFrame) => {
      const pose = frame.getPose(inputSource.targetRaySpace, referenceSpace);
      if (!pose) return null;

      const { position: rayPosition, orientation } = pose.transform;
      rayOrigin.current.set(rayPosition.x, rayPosition.y, rayPosition.z);
      rayQuaternion.current.set(orientation.x, orientation.y, orientation.z, orientation.w);
      rayDirection.current.set(0, 0, -1).applyQuaternion(rayQuaternion.current).normalize();
      rawRay.current.set(rayOrigin.current, rayDirection.current);
      return rawRay.current;
    };

    const onSelectStart = (event: XRInputSourceEvent) => {
      const inputRay = getInputRay(event.inputSource, event.frame);
      if (!inputRay) return;

      const handleCenter = position.clone().add(new THREE.Vector3(0, 0.46, 0));
      if (inputRay.distanceSqToPoint(handleCenter) > 0.18 * 0.18) return;

      const normal = new THREE.Vector3();
      camera.getWorldDirection(normal);

      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, position);
      const hit = new THREE.Vector3();
      if (!inputRay.intersectPlane(plane, hit)) return;

      rawDragState.current = {
        inputSource: event.inputSource,
        plane,
        offset: position.clone().sub(hit),
      };
      setDragging(true);
    };

    const onSelectEnd = (event: XRInputSourceEvent) => {
      if (rawDragState.current?.inputSource !== event.inputSource) return;
      rawDragState.current = null;
      setDragging(false);
    };

    session.addEventListener("selectstart", onSelectStart);
    session.addEventListener("selectend", onSelectEnd);
    return () => {
      session.removeEventListener("selectstart", onSelectStart);
      session.removeEventListener("selectend", onSelectEnd);
      rawDragState.current = null;
      setDragging(false);
    };
  }, [camera, position, onMove, referenceSpace, session]);

  useFrame((_, __, frame) => {
    const state = rawDragState.current;
    if (!state || !frame || !referenceSpace) return;

    const pose = frame.getPose(state.inputSource.targetRaySpace, referenceSpace);
    if (!pose) return;

    const { position: rayPosition, orientation } = pose.transform;
    rayOrigin.current.set(rayPosition.x, rayPosition.y, rayPosition.z);
    rayQuaternion.current.set(orientation.x, orientation.y, orientation.z, orientation.w);
    rayDirection.current.set(0, 0, -1).applyQuaternion(rayQuaternion.current).normalize();
    rawRay.current.set(rayOrigin.current, rayDirection.current);

    const hit = new THREE.Vector3();
    if (!rawRay.current.intersectPlane(state.plane, hit)) return;
    onMove(hit.add(state.offset));
  });

  return (
    <group position={[0, 0.46, 0.025]}>
      <group>
        <mesh
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          onPointerOver={(event) => {
            event.stopPropagation();
            setHovered(true);
          }}
          onPointerOut={() => setHovered(false)}
        >
          <boxGeometry args={[1.05, 0.12, 0.035]} />
          <meshStandardMaterial
            color={dragging ? "#0f766e" : hovered ? "#2563eb" : "#1f2937"}
            roughness={0.75}
            metalness={0.05}
          />
        </mesh>
        <Text
          position={[0, 0, 0.027]}
          fontSize={0.032}
          anchorX="center"
          anchorY="middle"
          color="#f8fafc"
        >
          Move inspector
        </Text>
      </group>
    </group>
  );
}

export const xrStore = createXRStore({
  emulate: {
    inject: { hostname: "localhost" },
    syntheticEnvironment: false,
  },
  offerSession: false,
});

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
  progressItems: Array<{
    key: string;
    status: "pending" | "success" | "error" | "warning";
    message?: string;
    inputData?: any;
  }>;
  isExecuting: boolean;
  autoCloseProgress: boolean;
  selectedRequestKeys: Set<string>;
  expandedRequestKeys: Set<string>;
  onExecute: () => void;
  onCloseProgress: () => void;
  onToggleSelect: (index: number) => void;
  onToggleExpand: (key: string) => void;
  setAutoCloseProgress: (value: boolean) => void;
  onConnectWs: () => void;
  handleApiFetch: () => Promise<void>;
  handleResetHistory: () => void;
  onDeleteProperty: (key: string) => Promise<void>;
}

function SceneContent({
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
                        onConnectWs,
                        handleApiFetch,
                        handleResetHistory,
                        onDeleteProperty,
                      }: SceneProps) {
  const { invalidate } = useThree();
  const sceneInputActive = useCanvasStore((s) => s.sceneInputActive);
  const keys = useKeyboard(sceneInputActive);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const originRef = useRef<THREE.Group>(null!);
  const worldRef = useRef<THREE.Group>(null!);
  const [inspectorPosition, setInspectorPosition] = useState(() =>
    INITIAL_INSPECTOR_POSITION.clone(),
  );

  const rotation  = useRef({ x: 0, y: 0 });
  const isDragging = useRef(false);

  const isVRSession = useXR((s) => !!s.session);

  useEffect(() => {
    const sub = configSubjectGet()
      .getObservable()
      .subscribe((c: any) => {
        const pads = c?.config?.environment?.histogramPads ?? [];
        const ids  = pads.map((p: any) => p.id).filter(Boolean);
        SLOG("config-pads", "raw pads:", pads, "→ ids:", ids);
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
      const canvasState = useCanvasStore.getState();
      const activeContainer = canvasState.container;
      if (!activeContainer || !target || !activeContainer.contains(target)) {
        isDragging.current = false;
        canvasState.setSceneInputActive(false);
        return;
      }
      canvasState.setSceneInputActive(true);
      isDragging.current = true;
    };
    const handleMouseUp   = () => (isDragging.current = false);
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current || !isSpatialMode || !useCanvasStore.getState().sceneInputActive) return;
      rotation.current.y -= e.movementX * 0.002;
      rotation.current.x -= e.movementY * 0.002;
      rotation.current.x = Math.max(
        -Math.PI / 2.1,
        Math.min(Math.PI / 2.1, rotation.current.x),
      );
    };
    const handleWindowBlur = () => {
      isDragging.current = false;
      useCanvasStore.getState().setSceneInputActive(false);
    };

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [isSpatialMode]);

  useFrame((_, delta) => {
    if (!isSpatialMode || !sceneInputActive || !cameraRef.current || isVRSession) return;



    const desktopCamera = cameraRef.current;
    desktopCamera.rotation.set(rotation.current.x, rotation.current.y, 0, "YXZ");

    const moveSpeed = 12 * delta;
    const { forward, backward, left, right, up, down } = keys;

    const forwardVec = new THREE.Vector3(0, 0, -1).applyQuaternion(desktopCamera.quaternion);
    const sideVec    = new THREE.Vector3(1, 0, 0).applyQuaternion(desktopCamera.quaternion);
    const worldUp    = new THREE.Vector3(0, 1, 0);

    if (forward)  desktopCamera.position.addScaledVector(forwardVec, moveSpeed);
    if (backward) desktopCamera.position.addScaledVector(forwardVec, -moveSpeed);
    if (left)     desktopCamera.position.addScaledVector(sideVec, -moveSpeed);
    if (right)    desktopCamera.position.addScaledVector(sideVec, moveSpeed);
    if (up)       desktopCamera.position.addScaledVector(worldUp, moveSpeed);
    if (down)     desktopCamera.position.addScaledVector(worldUp, -moveSpeed);
  });


  return (
    <>
      {isVRSession && (
        <>
          <color attach="background" args={["#dbe7f3"]} />
        </>
      )}

      {!isVRSession && (
        <PerspectiveCamera
          ref={cameraRef}
          makeDefault
          position={[1, 3, 6]}
          lookAt={[0, 0, 0]}
        />
      )}

      <Environment preset="city" />
      <ambientLight intensity={0.5} />
      <pointLight position={[10, 10, 10]} intensity={1.5} />

      {isSpatialMode && (
        <>
          <XROrigin ref={originRef} position={[0, 0, 0]}>
            {isVRSession && (
              <VRController
                originRef={originRef}
                worldRef={worldRef}
                speed={3.5}
                snapAngle={Math.PI / 6}
              />
            )}
          </XROrigin>

          <group ref={worldRef}>

            {/* Legacy NDMVR composition is disabled after upgrading to 1.4.
            <NdmvrContent>
              <Menu
                defaultOpen={false}
                originRef={originRef}
                scale={0.06}
                offset={{ x: 0, y: 0, z: -0.5 }}
              >
                <BinInfo />
                <DrawOptions />
              </Menu>
            </NdmvrContent>
            */}

            {isExpanded && ENABLE_SPATIAL_UI && isVRSession && (
              <group
                key={isVRSession ? "spatial-inspector-xr" : "spatial-inspector-flat"}
                position={inspectorPosition}
              >
                <InspectorMoveHandle
                  position={inspectorPosition}
                  onMove={(nextPosition) => setInspectorPosition(nextPosition.clone())}
                />
                <SpatialInspector
                  position={[0, 0, 0]}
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
                  onConnectWs={onConnectWs}
                  onResetHistory={handleResetHistory}
                  onApiFetch={handleApiFetch}
                />
              </group>
            )}

            {showProgress && ENABLE_SPATIAL_UI && (
              <SpatialProgressDialog
                key={isVRSession ? "spatial-progress-xr" : "spatial-progress-flat"}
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

            <gridHelper args={[50, 50, 0x888888, 0x444444]} position={[0, 0, 0]} />
            {!isVRSession && (
              <ContactShadows position={[0, 0, 0]} opacity={0.5} scale={20} blur={2.5} />
            )}
          </group>
        </>
      )}
    </>
  );
}

export function Scene(props: SceneProps) {
  return (
    <XR store={xrStore}>
      <SceneContent {...props} />
    </XR>
  );
}
