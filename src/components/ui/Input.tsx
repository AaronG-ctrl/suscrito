import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Input({
  label,
  error,
  hint,
  id,
  className = "",
  ...rest
}: InputProps) {
  const inputId = id ?? rest.name;

  return (
    <div className="min-w-0 space-y-1 sm:space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block truncate whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-secondary"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`h-10 w-full min-w-0 max-w-full rounded-lg border bg-white px-3.5 text-sm text-ocean placeholder:text-slate-400 focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/30 sm:h-11 ${
          error ? "border-red-400" : "border-slate-200"
        } ${className}`}
        {...rest}
      />
      {hint && !error && <p className="text-xs text-secondary">{hint}</p>}
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
