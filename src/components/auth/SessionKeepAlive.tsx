"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps the Supabase session active across PWA/mobile background resumes
 * by triggering session validation/refresh on mount, visibilitychange, and pageshow.
 */
export function SessionKeepAlive() {
  useEffect(() => {
    const supabase = createClient();
    void supabase.auth.getSession();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void supabase.auth.getSession();
      }
    };

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void supabase.auth.getSession();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  return null;
}
