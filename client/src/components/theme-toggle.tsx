import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Moon, Sun } from "lucide-react";

const THEME_STORAGE_KEY = "theme";

function readStoredTheme(): "dark" | "light" | null {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "dark" || stored === "light" ? stored : null;
  } catch {
    return null;
  }
}

function prefersDark(): boolean {
  return !!(
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(() => {
    if (typeof document !== "undefined") {
      return document.documentElement.classList.contains("dark");
    }
    return false;
  });

  // Apply the class to <html> whenever our local state changes. We
  // intentionally do NOT touch localStorage here — that only happens when the
  // user explicitly clicks the toggle below. Writing on every state change
  // would persist the system-derived value on first mount and stop the user
  // from ever following their OS theme again.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  // For users who have never picked a theme, follow the OS as it changes
  // (e.g. day/night auto-switching). Once a value is stored we leave it alone.
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => {
      if (readStoredTheme() === null) {
        setIsDark(e.matches);
      }
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  // Keep the theme in sync across other open tabs. The browser fires a
  // `storage` event in every other tab on the same origin whenever
  // localStorage changes, so we can mirror the new value into local state
  // without any extra UI or polling.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key !== THEME_STORAGE_KEY) return;
      if (e.newValue === "dark" || e.newValue === "light") {
        const next = e.newValue === "dark";
        setIsDark((prev) => (prev === next ? prev : next));
      } else if (e.newValue === null) {
        // Another tab cleared the explicit choice; fall back to the OS.
        const next = prefersDark();
        setIsDark((prev) => (prev === next ? prev : next));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const handleToggle = () => {
    const next = !isDark;
    setIsDark(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Private mode / sandboxed iframes can throw — the in-memory state
      // still updates so the UI reflects the user's choice this session.
    }
  };

  return (
    <Button
      size="icon"
      variant="ghost"
      onClick={handleToggle}
      data-testid="button-theme-toggle"
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
