"use client";

import { startTransition, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

interface BusinessLiveSyncProps {
  scope: "supplier" | "client";
  intervalMs?: number;
}

const IDLE_PAUSE_MS = 20 * 60 * 1000;

export function BusinessLiveSync({
  scope,
  intervalMs = 3500,
}: BusinessLiveSyncProps) {
  const router = useRouter();
  const lastVersionRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const lastActivityRef = useRef(Date.now());

  const checkForUpdates = useCallback(
    async (force = false) => {
      if (typeof document === "undefined") return;
      if (document.visibilityState !== "visible") return;
      if (inFlightRef.current) return;
      if (!force && Date.now() - lastActivityRef.current > IDLE_PAUSE_MS) {
        return;
      }

      inFlightRef.current = true;
      try {
        const res = await fetch(`/api/business/sync-version?scope=${scope}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          version?: string | null;
        };
        const nextVersion = data?.version ?? null;
        if (!nextVersion) return;

        if (lastVersionRef.current === null) {
          lastVersionRef.current = nextVersion;
          return;
        }

        if (nextVersion !== lastVersionRef.current) {
          lastVersionRef.current = nextVersion;
          startTransition(() => {
            router.refresh();
          });
        }
      } catch {
        // Silencioso para no interrumpir al usuario ante microcortes de red
      } finally {
        inFlightRef.current = false;
      }
    },
    [router, scope]
  );

  useEffect(() => {
    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const handleVisibilityOrFocus = () => {
      markActive();
      if (document.visibilityState === "visible") {
        void checkForUpdates(true);
      }
    };

    void checkForUpdates(true);

    const timer = window.setInterval(() => {
      void checkForUpdates(false);
    }, intervalMs);

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    window.addEventListener("touchstart", markActive, { passive: true });

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("pointerdown", markActive);
      window.removeEventListener("keydown", markActive);
      window.removeEventListener("touchstart", markActive);
    };
  }, [checkForUpdates, intervalMs]);

  return null;
}
