import React from "react";

type ButtonVariant = "primary" | "dark" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-mint text-ocean hover:bg-mint-hover font-semibold shadow-sm focus-visible:ring-mint",
  dark:
    "bg-ocean text-white hover:bg-ocean/90 font-semibold shadow-sm focus-visible:ring-ocean",
  outline:
    "bg-white text-ocean border border-slate-200 hover:bg-slate-50 font-semibold focus-visible:ring-ocean",
  ghost:
    "bg-transparent text-secondary hover:bg-slate-100 hover:text-ocean font-medium focus-visible:ring-slate-300",
  danger:
    "bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 font-semibold focus-visible:ring-red-400",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-xs",
  md: "h-11 px-4 text-sm",
  lg: "h-12 px-5 text-base",
};

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
  type = "button",
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
