import { useEffect, useState } from "react";

export function useKeyboard() {
  const [keys, setKeys] = useState({
    forward: false, backward: false, left: false, right: false, up: false, down: false
  });

  const applyCode = (code: string, value: boolean) => {
    if (code === 'KeyW' || code === 'ArrowUp') setKeys(k => ({ ...k, forward: value }));
    if (code === 'KeyS' || code === 'ArrowDown') setKeys(k => ({ ...k, backward: value }));
    if (code === 'KeyA' || code === 'ArrowLeft') setKeys(k => ({ ...k, left: value }));
    if (code === 'KeyD' || code === 'ArrowRight') setKeys(k => ({ ...k, right: value }));
    if (code === 'KeyE' || code === 'Space') setKeys(k => ({ ...k, up: value }));
    if (code === 'KeyQ' || code === 'ShiftLeft' || code === 'ShiftRight') setKeys(k => ({ ...k, down: value }));
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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
  }, []);

  return keys;
}
