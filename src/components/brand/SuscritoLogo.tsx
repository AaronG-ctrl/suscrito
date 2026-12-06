import React from "react";

interface SuscritoLogoProps {
  variant?: "full" | "icon";
  theme?: "light" | "dark";
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
  layout?: "row" | "column";
  animated?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 28, text: "text-lg", gap: "gap-2" },
  md: { icon: 34, text: "text-xl", gap: "gap-2.5" },
  lg: { icon: 44, text: "text-2xl", gap: "gap-3" },
  xl: { icon: 68, text: "text-4xl", gap: "gap-3.5" },
  "2xl": { icon: 88, text: "text-5xl", gap: "gap-4" },
} as const;

export function SuscritoLogo({
  variant = "full",
  theme = "light",
  size = "md",
  layout = "row",
  animated = false,
  className = "",
}: SuscritoLogoProps) {
  const { icon, text, gap } = SIZE_MAP[size];
  const wordmarkColor = theme === "dark" ? "text-white" : "text-ocean dark:text-slate-100";
  const gradId = `suscrito-grad-${theme}-${size}`;
  const checkId = `suscrito-check-${theme}-${size}`;
  const flexDir = layout === "column" ? "flex-col" : "";

  return (
    <span className={`inline-flex ${flexDir} items-center ${gap} select-none ${className}`}>
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={gradId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00D4B2" />
            <stop offset="55%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#6358FF" />
          </linearGradient>
          <linearGradient id={checkId} x1="20" y1="20" x2="46" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00D4B2" />
            <stop offset="100%" stopColor="#00B89A" />
          </linearGradient>
        </defs>
        <path
          d="M46.5 16.5C42.5 12.8 37.2 10.5 31.3 10.5C19.2 10.5 9.5 20.2 9.5 32.3C9.5 44.4 19.2 54.1 31.3 54.1C42.1 54.1 51.1 46.2 52.8 35.8"
          stroke={`url(#${gradId})`}
          strokeWidth="5.5"
          strokeLinecap="round"
          pathLength={animated ? 100 : undefined}
          className={animated ? "animate-draw-ring" : undefined}
        />
        <path
          d="M47.8 41.5L53.2 34.4L58.4 41.2"
          stroke={`url(#${gradId})`}
          strokeWidth="4.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={animated ? 100 : undefined}
          className={animated ? "animate-draw-arrow" : undefined}
        />
        <path
          d="M22.5 32.2L29.2 38.8L44.5 22.8"
          stroke={`url(#${checkId})`}
          strokeWidth="5.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={animated ? 100 : undefined}
          className={animated ? "animate-draw-check" : undefined}
        />
      </svg>
      {variant === "full" && (
        <span className={`font-extrabold tracking-tight ${text} ${wordmarkColor}`}>
          Suscrito
        </span>
      )}
    </span>
  );
}
