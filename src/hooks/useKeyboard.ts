import { useCallback, useEffect, useState } from "react";

const EMPTY_KEYS = {
  forward: false, backward: false, left: false, right: false, up: false, down: false,
};

function isTextInput(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export function useKeyboard(enabled: boolean) {
  const [keys, setKeys] = useState({
    ...EMPTY_KEYS,
  });

  const applyCode = useCallback((code: string, value: boolean) => {
    if (code === 'KeyW' || code === 'ArrowUp') setKeys(k => ({ ...k, forward: value }));
    if (code === 'KeyS' || code === 'ArrowDown') setKeys(k => ({ ...k, backward: value }));
    if (code === 'KeyA' || code === 'ArrowLeft') setKeys(k => ({ ...k, left: value }));
    if (code === 'KeyD' || code === 'ArrowRight') setKeys(k => ({ ...k, right: value }));
    if (code === 'KeyE' || code === 'Space') setKeys(k => ({ ...k, up: value }));
    if (code === 'KeyQ' || code === 'ShiftLeft' || code === 'ShiftRight') setKeys(k => ({ ...k, down: value }));
  }, []);

  useEffect(() => {
    if (enabled) return;
    const frame = requestAnimationFrame(() => setKeys(EMPTY_KEYS));
    return () => cancelAnimationFrame(frame);
  }, [enabled]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!enabled || isTextInput(e.target)) return;
      applyCode(e.code, true);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      applyCode(e.code, false);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
    };
  }, [applyCode, enabled]);

  return keys;
}
