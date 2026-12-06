"use client";

import { useEffect, useState } from "react";

export function isDocumentDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

export function useDocumentDark(): boolean {
  const [dark, setDark] = useState<boolean>(() => isDocumentDark());

  useEffect(() => {
    const el = document.documentElement;
    setDark(el.classList.contains("dark"));

    const observer = new MutationObserver(() => {
      setDark(el.classList.contains("dark"));
    });
    observer.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return dark;
}

export function getCartoTileUrl(_isDark: boolean): string {
  return "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
}

export const CARTO_TILE_OPTIONS = {
  maxNativeZoom: 18,
  maxZoom: 20,
  attribution: "&copy; Esri &copy; OpenStreetMap",
} as const;

export function driverArrowHtml(headingDeg: number): string {
  const rot = Math.round(headingDeg);
  return `<div style="position:relative;width:38px;height:38px;display:flex;align-items:center;justify-content:center;">
    <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(0,212,178,0.28);"></span>
    <span style="width:28px;height:28px;border-radius:9999px;background:#0A2540;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(10,37,64,0.45);display:flex;align-items:center;justify-content:center;transform:rotate(${rot}deg);transition:transform 220ms linear;">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="#00D4B2" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 2L4.5 20.3L12 16.5L19.5 20.3L12 2Z" />
      </svg>
    </span>
  </div>`;
}

export function destinationPinHtml(): string {
  return `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
    <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(10,37,64,0.22);"></span>
    <span style="width:20px;height:20px;border-radius:9999px;background:#0A2540;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(10,37,64,0.45);display:flex;align-items:center;justify-content:center;">
      <span style="width:6px;height:6px;border-radius:9999px;background:#00D4B2;"></span>
    </span>
  </div>`;
}

export function stopPinHtml(index: number, done: boolean): string {
  const bg = done ? "#10b981" : "#0A2540";
  const border = done ? "#ffffff" : "#00D4B2";
  const label = done ? "✓" : String(index);
  return `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2.5px solid ${border};color:#ffffff;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(10,37,64,0.35);">${label}</div>`;
}
