"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  function toggle() {
    const isDark = resolvedTheme
      ? resolvedTheme === "dark"
      : document.documentElement.classList.contains("dark");
    setTheme(isDark ? "light" : "dark");
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch between light and dark mode"
      title="Switch theme"
      className={`icon-btn ${className}`}
    >
      <Moon className="size-[18px] dark:hidden" strokeWidth={1.9} />
      <Sun className="hidden size-[18px] dark:block" strokeWidth={1.9} />
    </button>
  );
}
