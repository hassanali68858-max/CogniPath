"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

type Theme = "light" | "dark";
const KEY = "cognipath-theme";

/** Switches the whole app between light and dark. The choice is remembered in this browser. */
export function ThemeToggle({ className = "", showLabel = true }: { className?: string; showLabel?: boolean }) {
  const [theme, setTheme] = useState<Theme | null>(null); // null until mounted, so server and browser markup match

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* private mode: the choice just lasts until the page is closed */
    }
    setTheme(next);
  }

  const dark = theme === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={dark}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 font-medium text-slate-700 hover:bg-slate-100 sm:px-4 sm:py-2.5 ${className}`}
    >
      {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      {showLabel && <span className="hidden sm:inline">{dark ? "Light" : "Dark"}</span>}
    </button>
  );
}
