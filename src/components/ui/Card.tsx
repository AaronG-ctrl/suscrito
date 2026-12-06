import React from "react";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg";
  variant?: "default" | "dark";
}

const PADDING_MAP = {
  none: "",
  sm: "p-3.5",
  md: "p-5",
  lg: "p-6",
} as const;

const VARIANT_MAP = {
  default: "border-slate-200 bg-white",
  dark: "border-ocean bg-ocean text-white",
} as const;

export function Card({
  padding = "md",
  variant = "default",
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`rounded-xl border shadow-sm ${VARIANT_MAP[variant]} ${PADDING_MAP[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
