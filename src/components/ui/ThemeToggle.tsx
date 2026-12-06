"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const THEME_STORAGE_KEY = "suscrito_theme";

interface ThemeToggleProps {
  variant?: "icon" | "pill";
  className?: string;
}

export function ThemeToggle({ variant = "icon", className = "" }: ThemeToggleProps) {
  const [mounted, setMounted] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setMounted(true);
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggleTheme() {
    const nextDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", nextDark);
    setIsDark(nextDark);

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextDark ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", nextDark ? "#090F1A" : "#F6F9FC");
    }
  }

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={mounted && isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-secondary/80 transition-colors hover:bg-slate-200/60 hover:text-ocean dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 ${className}`}
      >
        {mounted && isDark ? (
          <>
            <Sun className="h-3.5 w-3.5" />
            <span>Modo claro</span>
          </>
        ) : (
          <>
            <Moon className="h-3.5 w-3.5" />
            <span>Modo oscuro</span>
          </>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={mounted && isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
      title={mounted && isDark ? "Modo claro" : "Modo oscuro"}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/90 text-secondary shadow-[0_1px_2px_rgba(10,37,64,0.04)] transition-colors hover:text-ocean dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:text-white ${className}`}
    >
      {mounted && isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
