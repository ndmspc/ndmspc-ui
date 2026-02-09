import { useEffect, useState } from "react";

export function useKeyboard() {
  const [keys, setKeys] = useState({
    forward: false, backward: false, left: false, right: false, up: false, down: false
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === 'w') setKeys(k => ({ ...k, forward: true }));
      if (key === 's') setKeys(k => ({ ...k, backward: true }));
      if (key === 'a') setKeys(k => ({ ...k, left: true }));
      if (key === 'd') setKeys(k => ({ ...k, right: true }));
      if (key === 'e') setKeys(k => ({ ...k, up: true }));
      if (key === 'q') setKeys(k => ({ ...k, down: true }));
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === 'w') setKeys(k => ({ ...k, forward: false }));
      if (key === 's') setKeys(k => ({ ...k, backward: false }));
      if (key === 'a') setKeys(k => ({ ...k, left: false }));
      if (key === 'd') setKeys(k => ({ ...k, right: false }));
      if (key === 'e') setKeys(k => ({ ...k, up: false }));
      if (key === 'q') setKeys(k => ({ ...k, down: false }));
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, []);

  return keys;
}
