import { useEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useXR, useXRInputSourceState } from "@react-three/xr";
import * as THREE from "three";

type GamepadComponent = {
  state?: "default" | "touched" | "pressed";
  button?: number;
  xAxis?: number;
  yAxis?: number;
};

type ControllerGamepad = Record<string, GamepadComponent | undefined>;

type ButtonSnapshot = {
  pressed: boolean;
  touched: boolean;
  value: number;
};

type StickSnapshot = ButtonSnapshot & {
  x: number;
  y: number;
};

type ControllerSnapshot = {
  trigger: ButtonSnapshot;
  squeeze: ButtonSnapshot;
  stick: StickSnapshot;
  primary: ButtonSnapshot;
  secondary: ButtonSnapshot;
};



interface VRControllerProps {
  originRef: RefObject<THREE.Group>;
  worldRef: RefObject<THREE.Group>;
  speed?: number;
  snapAngle?: number;
}

const DEADZONE = 0.15;
const TRIGGER_THRESHOLD = 0.2;
const SQUEEZE_THRESHOLD = 0.5;
const SNAP_THRESHOLD = 0.7;
const AXIS_EPSILON = 0.001;
const SNAP_DELAY = 0.28;

const emptyButton: ButtonSnapshot = {
  pressed: false,
  touched: false,
  value: 0,
};

const readNamedButton = (component?: GamepadComponent): ButtonSnapshot => {
  const value = component?.button ?? 0;
  const pressed = component?.state === "pressed" || value > 0.95;
  return {
    pressed,
    touched: pressed || component?.state === "touched" || value > 0.05,
    value,
  };
};

const readRawButton = (gamepad: Gamepad | undefined, index: number): ButtonSnapshot => {
  const button = gamepad?.buttons[index];
  if (!button) return emptyButton;

  const value = button.value ?? 0;
  const pressed = button.pressed || value > 0.95;
  return {
    pressed,
    touched: pressed || button.touched || value > 0.05,
    value,
  };
};

const strongestAxisPair = (axes: readonly number[] | undefined) => {
  if (!axes?.length) return { x: 0, y: 0 };

  const pairs: Array<{ x: number; y: number }> = [];
  for (let index = 0; index < axes.length - 1; index += 2) {
    pairs.push({ x: axes[index] ?? 0, y: axes[index + 1] ?? 0 });
  }

  return pairs.reduce((best, pair) => {
    const bestMagnitude = Math.abs(best.x) + Math.abs(best.y);
    const pairMagnitude = Math.abs(pair.x) + Math.abs(pair.y);
    return pairMagnitude > bestMagnitude ? pair : best;
  });
};

const chooseAxis = (rawValue: number, namedValue?: number) => {
  if (Math.abs(rawValue) > AXIS_EPSILON) return rawValue;
  return namedValue ?? rawValue;
};

const applyDeadzone = (value: number) => {
  const magnitude = Math.abs(value);
  if (magnitude <= DEADZONE) return 0;
  return Math.sign(value) * ((magnitude - DEADZONE) / (1 - DEADZONE));
};

const buttonIsDown = (button: ButtonSnapshot, threshold: number) =>
  button.pressed || button.value > threshold;

const dispatchVrEvent = (name: string, detail?: unknown) => {
  window.dispatchEvent(new CustomEvent(name, detail === undefined ? undefined : { detail }));
};



export default function VRController({
  originRef,
  worldRef,
  speed = 2,
  snapAngle = Math.PI / 6,
}: VRControllerProps) {
  const session = useXR((s) => s.session);
  const leftController = useXRInputSourceState("controller", "left");
  const rightController = useXRInputSourceState("controller", "right");
  const { camera } = useThree();


  const cameraDirection = useRef(new THREE.Vector3());
  const strafeDirection = useRef(new THREE.Vector3());
  const moveVector = useRef(new THREE.Vector3());
  const xrOffsetPosition = useRef(new THREE.Vector3());
  const xrOffsetQuaternion = useRef(new THREE.Quaternion());
  const xrOffsetYaw = useRef(0);
  const worldUp = useRef(new THREE.Vector3(0, 1, 0));

  const lastPrimaryRight = useRef(false);
  const lastSecondaryRight = useRef(false);
  const lastPrimaryLeft = useRef(false);
  const lastSecondaryLeft = useRef(false);
  const lastRightSqueeze = useRef(false);
  const lastShiftStepScale = useRef(false);
  const hasSnapped = useRef(false);
  const snapTimer = useRef(0);

  const getInputSource = (handedness: XRHandedness) => {
    if (!session) return undefined;
    const sources = Array.from(session.inputSources).filter((source) => source.gamepad);
    return (
      sources.find((source) => source.handedness === handedness && source.targetRayMode === "tracked-pointer") ??
      sources.find((source) => source.handedness === handedness) ??
      sources.find((source) => source.handedness === "none") ??
      sources[0]
    );
  };

  const getController = (
    handedness: Exclude<XRHandedness, "none">,
    namedGamepad: ControllerGamepad | undefined,
  ): ControllerSnapshot | null => {
    const rawGamepad = getInputSource(handedness)?.gamepad;
    if (!rawGamepad && !namedGamepad) return null;

    const namedStick = namedGamepad?.["xr-standard-thumbstick"];
    const rawStickAxes = strongestAxisPair(rawGamepad?.axes);
    const stickButton = rawGamepad
      ? readRawButton(rawGamepad, 3)
      : readNamedButton(namedStick);

    return {
      trigger: rawGamepad
        ? readRawButton(rawGamepad, 0)
        : readNamedButton(namedGamepad?.["xr-standard-trigger"]),
      squeeze: rawGamepad
        ? readRawButton(rawGamepad, 1)
        : readNamedButton(namedGamepad?.["xr-standard-squeeze"]),
      stick: {
        ...stickButton,
        x: chooseAxis(rawStickAxes.x, namedStick?.xAxis),
        y: chooseAxis(rawStickAxes.y, namedStick?.yAxis),
      },
      primary: rawGamepad
        ? readRawButton(rawGamepad, 4)
        : readNamedButton(namedGamepad?.[handedness === "right" ? "a-button" : "x-button"]),
      secondary: rawGamepad
        ? readRawButton(rawGamepad, 5)
        : readNamedButton(namedGamepad?.[handedness === "right" ? "b-button" : "y-button"]),
    };
  };

  const applyWorldTransform = () => {
    const world = worldRef.current;
    if (!world) return;

    xrOffsetQuaternion.current.setFromAxisAngle(worldUp.current, xrOffsetYaw.current);
    world.quaternion.copy(xrOffsetQuaternion.current).invert();
    world.position.copy(xrOffsetPosition.current).multiplyScalar(-1).applyQuaternion(world.quaternion);
  };

  const rotateWorld = (angle: number) => {
    xrOffsetYaw.current += angle;
    applyWorldTransform();
  };

  const moveWorldFromHeadset = (xAxis: number, yAxis: number, delta: number) => {
    const origin = originRef.current;
    if (!origin) return;

    const x = applyDeadzone(xAxis);
    const y = applyDeadzone(yAxis);
    if (x === 0 && y === 0) return;

    camera.getWorldDirection(cameraDirection.current);
    cameraDirection.current.y = 0;

    if (cameraDirection.current.lengthSq() < AXIS_EPSILON) {
      cameraDirection.current.set(0, 0, -1).applyQuaternion(origin.quaternion);
    }

    cameraDirection.current.normalize();
    strafeDirection.current.crossVectors(cameraDirection.current, worldUp.current).normalize();

    moveVector.current.set(0, 0, 0);
    moveVector.current.addScaledVector(cameraDirection.current, -y);
    moveVector.current.addScaledVector(strafeDirection.current, x);

    if (moveVector.current.lengthSq() > 1) moveVector.current.normalize();
    xrOffsetPosition.current.addScaledVector(moveVector.current, speed * delta);
    applyWorldTransform();
  };

  useEffect(() => {
    if (session) {
      xrOffsetPosition.current.set(0, 0, 0);
      xrOffsetYaw.current = 0;
      originRef.current?.position.set(0, 0, 0);
      originRef.current?.quaternion.identity();
      worldRef.current?.position.set(0, 0, 0);
      worldRef.current?.quaternion.identity();
      return;
    }

    if (lastRightSqueeze.current) dispatchVrEvent("ndmvr-menu-orbit-end");
    if (lastShiftStepScale.current) {
      dispatchVrEvent("ndmvr-shiftstep-scale", { pressed: false });
      dispatchVrEvent("ndmvr-menu-shift", { pressed: false });
    }

    lastRightSqueeze.current = false;
    lastShiftStepScale.current = false;
    lastPrimaryRight.current = false;
    lastSecondaryRight.current = false;
    lastPrimaryLeft.current = false;
    lastSecondaryLeft.current = false;
    hasSnapped.current = false;
    snapTimer.current = 0;
    worldRef.current?.position.set(0, 0, 0);
    worldRef.current?.quaternion.identity();
  }, [originRef, session, worldRef]);

  useFrame((_, delta) => {
    const origin = originRef.current;
    if (!origin || !session) return;

    const left = getController("left", leftController?.gamepad as ControllerGamepad | undefined);
    const right = getController("right", rightController?.gamepad as ControllerGamepad | undefined);
    const rightSqueezePressed = right ? buttonIsDown(right.squeeze, SQUEEZE_THRESHOLD) : false;
    const leftForMovement = left ?? right;

    if (leftForMovement && !rightSqueezePressed) {
      moveWorldFromHeadset(leftForMovement.stick.x, leftForMovement.stick.y, delta);
    }

    if (left) {
      if (buttonIsDown(left.trigger, TRIGGER_THRESHOLD)) {
        xrOffsetPosition.current.y += speed * delta;
        applyWorldTransform();
      }

      if (buttonIsDown(left.squeeze, SQUEEZE_THRESHOLD)) {
        xrOffsetPosition.current.y -= speed * delta;
        applyWorldTransform();
      }

      if (left.primary.pressed && !lastPrimaryLeft.current) {
        dispatchVrEvent("ndmvr-menu-reset");
      }

      if (left.secondary.pressed && !lastSecondaryLeft.current) {
        dispatchVrEvent("vr-toggle-help");
      }

      lastPrimaryLeft.current = left.primary.pressed;
      lastSecondaryLeft.current = left.secondary.pressed;
    } else {
      lastPrimaryLeft.current = false;
      lastSecondaryLeft.current = false;
    }

    if (right) {
      const turnAxis = applyDeadzone(right.stick.x);
      if (Math.abs(turnAxis) > SNAP_THRESHOLD) {
        const direction = turnAxis > 0 ? -1 : 1;

        if (!hasSnapped.current) {
          rotateWorld(direction * snapAngle);
          hasSnapped.current = true;
          snapTimer.current = 0;
        } else {
          snapTimer.current += delta;
          if (snapTimer.current >= SNAP_DELAY) {
            rotateWorld(direction * snapAngle);
            snapTimer.current = 0;
          }
        }
      } else {
        hasSnapped.current = false;
        snapTimer.current = 0;
      }

      const shiftPressed = rightSqueezePressed && buttonIsDown(right.trigger, TRIGGER_THRESHOLD);
      if (shiftPressed !== lastShiftStepScale.current) {
        dispatchVrEvent("ndmvr-shiftstep-scale", { pressed: shiftPressed });
        dispatchVrEvent("ndmvr-menu-shift", { pressed: shiftPressed });
        lastShiftStepScale.current = shiftPressed;
      }

      if (right.primary.pressed && !lastPrimaryRight.current) {
        dispatchVrEvent("ndmvr-menu-follow-toggle");
      }

      if (right.secondary.pressed && !lastSecondaryRight.current) {
        dispatchVrEvent("vr-toggle-menu");
      }

      lastPrimaryRight.current = right.primary.pressed;
      lastSecondaryRight.current = right.secondary.pressed;
    } else {
      lastPrimaryRight.current = false;
      lastSecondaryRight.current = false;
      hasSnapped.current = false;
      snapTimer.current = 0;
    }

    if (left && rightSqueezePressed) {
      const orbitX = Math.abs(left.stick.x) > DEADZONE ? left.stick.x : 0;
      const orbitY = Math.abs(left.stick.y) > DEADZONE ? left.stick.y : 0;

      if (orbitX !== 0 || orbitY !== 0) {
        dispatchVrEvent("ndmvr-menu-orbit", { axisX: orbitX, axisY: orbitY, delta });
      }
    }

    if (!rightSqueezePressed && lastRightSqueeze.current) {
      dispatchVrEvent("ndmvr-menu-orbit-end");
    }
    lastRightSqueeze.current = rightSqueezePressed;

  });

  return null;
}
