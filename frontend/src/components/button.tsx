import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const base =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full py-2 whitespace-nowrap text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-ink px-5 text-canvas enabled:hover:bg-muted",
  secondary:
    "bg-panel-strong px-5 enabled:hover:bg-line-strong/50",
  // Quiet row actions (edit, delete, discard).
  ghost: "px-3 text-muted enabled:hover:bg-panel-strong enabled:hover:text-ink",
  // Final step of a destructive confirmation.
  danger:
    "bg-danger px-5 text-canvas enabled:hover:bg-ink",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({
  className,
  type = "button",
  variant = "primary",
  ...props
}: ButtonProps) {
  return (
    <button
      className={`${base} ${variants[variant]}${className ? ` ${className}` : ""}`}
      type={type}
      {...props}
    />
  );
}
