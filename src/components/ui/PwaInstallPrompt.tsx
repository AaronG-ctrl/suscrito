"use client";

import React, { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "suscrito_pwa_dismissed";

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (isStandalone) return;

    try {
      if (window.localStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      // Ignore storage access errors in restricted browsers
    }

    const ua = window.navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowIosGuide(false);
      setDismissed(false);
    };

    const handleInstalled = () => {
      setDeferredPrompt(null);
      setShowIosGuide(false);
      setDismissed(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);

    if (isIos) {
      setShowIosGuide(true);
      setDismissed(false);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  function handleDismiss() {
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage access errors
    }
    setDeferredPrompt(null);
    setShowIosGuide(false);
    setDismissed(true);
  }

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDismissed(true);
      setDeferredPrompt(null);
    }
  }

  if (dismissed || (!deferredPrompt && !showIosGuide)) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Instalar aplicación Suscrito"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-2xl border border-ocean/15 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ocean text-white dark:bg-mint dark:text-ink">
          {showIosGuide ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ocean dark:text-slate-100">
            Instala Suscrito en tu teléfono
          </p>
          <p className="mt-0.5 text-xs text-secondary dark:text-slate-400">
            {showIosGuide
              ? "Toca el botón Compartir y luego «Agregar a pantalla de inicio»."
              : "Acceso rápido a tus entregas y PIN sin ocupar espacio."}
          </p>

          {deferredPrompt && (
            <button
              type="button"
              onClick={handleInstall}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-ocean px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-ocean/90 dark:bg-mint dark:text-ink dark:hover:bg-mint-hover"
            >
              <Download className="h-3.5 w-3.5" />
              Instalar
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Cerrar aviso de instalación"
          className="rounded-lg p-1 text-secondary transition hover:bg-ocean/5 hover:text-ocean dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
