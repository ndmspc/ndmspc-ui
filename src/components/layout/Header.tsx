import { useEffect, useState } from "react";
import { Sun, Moon } from "lucide-react";
import { UserAccount } from "../user/UserAccount";
import { Button } from "../ui/button";

export function TopHeader() {
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  );

  useEffect(() => {
    const root = window.document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [isDark]);

  return (
    <div className="flex items-center gap-1">
      {/* QUICK TOGGLE BUTTON */}
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-full transition-all duration-300 active:scale-90"
        onClick={() => setIsDark(!isDark)}
        title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      >
        {isDark ? (
          <Sun className="h-4 w-4 text-yellow-400 fill-yellow-400/20" />
        ) : (
          <Moon className="h-4 w-4 text-slate-700 fill-slate-700/10" />
        )}
      </Button>
      {/* SEPARATE USER COMPONENT */}
      <UserAccount />
    </div>
  );
}
