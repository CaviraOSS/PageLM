"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { isValidElement, type MouseEvent, type ReactNode } from "react";
import { Tooltip } from "../../../components/motion/tooltip";
import { EASE_OUT } from "../../../lib/ease";
import { cn } from "../../../lib/utils";
import { StatusIcon } from "./status-icon";
import type { AnimatedToast, AnimatedToastAction, ToastClassNames, ToastContent, ToastStatus } from "./types";

/**
 * The surface every toast and the stack's back layers share: the page
 * colour, not the gray card fill, with the border doing the separation.
 */
export const TOAST_SURFACE = "border border-border-strong bg-background text-foreground";
/** One line: a 36px pill. A description makes it a small card instead. */
export const toastShape = (toast: AnimatedToast) => (toast.description ? "rounded-2xl" : "rounded-full");

// Rich colors tint the whole surface in the status colour. Mixed into the
// page colour, not layered on it, so the surface stays opaque over the back
// layers behind it.
const RICH: Partial<Record<ToastStatus, string>> = {
  success:
    "border-success/30 bg-[color-mix(in_oklab,var(--color-success)_12%,var(--color-background))]",
  info: "border-primary/30 bg-[color-mix(in_oklab,var(--color-primary)_10%,var(--color-background))]",
  warning:
    "border-warning/35 bg-[color-mix(in_oklab,var(--color-warning)_14%,var(--color-background))]",
  error:
    "border-destructive/30 bg-[color-mix(in_oklab,var(--color-destructive)_10%,var(--color-background))]",
};

/** The surface classes for a toast, tinted when rich colors are on. */
export const toastSurface = (toast: AnimatedToast, rich: boolean) =>
  cn(TOAST_SURFACE, rich && RICH[toast.status ?? "neutral"]);

/** A title or description, called if it is a function. */
export const renderContent = (content: ToastContent): ReactNode =>
  typeof content === "function" ? content() : content;

const isAction = (value: unknown): value is AnimatedToastAction =>
  Boolean(value) && typeof value === "object" && !isValidElement(value) && "label" in (value as object);

// A status change (loading to success) swaps the icon and text in place.
const SWAP = { duration: 0.2, ease: EASE_OUT } as const;

function Swap({
  id,
  reduce,
  className,
  children,
}: {
  id: string;
  reduce: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={id}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4, filter: "blur(2px)" }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, filter: "blur(2px)" }}
        transition={SWAP}
        className={className}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

export interface ToastBodyProps {
  toast: AnimatedToast;
  /** Closes the toast by hand: close button, action or cancel. */
  onClose?: (toast: AnimatedToast) => void;
  /** Close button on for the whole stack. */
  closeButton: boolean;
  /** Rich colors on for the whole stack. */
  richColors: boolean;
  dismissLabel: string;
  classNames?: ToastClassNames;
  icons?: Partial<Record<ToastStatus, ReactNode>>;
  renderToast?: (toast: AnimatedToast) => ReactNode;
  reduce: boolean;
}

/** One toast: a 36px pill, or a small card when it has a description. */
export function ToastBody({
  toast,
  onClose,
  closeButton,
  richColors,
  dismissLabel,
  classNames: stackClassNames,
  icons,
  renderToast,
  reduce,
}: ToastBodyProps) {
  if (toast.jsx !== undefined) return <>{toast.jsx}</>;
  if (renderToast) return <>{renderToast(toast)}</>;

  const classNames: ToastClassNames = {};
  for (const key of new Set([
    ...Object.keys(stackClassNames ?? {}),
    ...Object.keys(toast.classNames ?? {}),
  ]) as Set<keyof ToastClassNames>) {
    classNames[key] = cn(stackClassNames?.[key], toast.classNames?.[key]);
  }

  const status = toast.status ?? "neutral";
  const icon = icons?.[status] ?? toast.icon ?? <StatusIcon status={status} />;
  const hasIcon = status !== "neutral" || Boolean(icons?.neutral ?? toast.icon);
  const card = Boolean(toast.description);
  const dismissible = toast.dismissible !== false && Boolean(onClose);
  const canClose = (toast.closeButton ?? closeButton) && dismissible;
  const trailing = Boolean(toast.action || toast.cancel) || canClose;
  const titleText = renderContent(toast.title);
  const descriptionText = renderContent(toast.description);

  const press =
    (kind: "action" | "cancel") => (event: MouseEvent<HTMLButtonElement>) => {
      const button = toast[kind];
      if (!isAction(button)) return;
      button.onClick(toast, event);
      // An action can keep the toast open with preventDefault; cancel always closes.
      if (kind === "action" && event.defaultPrevented) return;
      if (dismissible) onClose?.(toast);
    };

  const button = (kind: "action" | "cancel") => {
    const value = toast[kind];
    if (!value) return null;
    if (!isAction(value)) return <>{value}</>;
    return (
      <button
        type="button"
        onClick={press(kind)}
        className={cn(
          "inline-flex h-7 items-center rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1",
          kind === "action"
            ? "bg-primary/10 text-primary hover:bg-primary/15 focus-visible:outline-primary"
            : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-foreground/30",
          classNames[kind],
        )}
      >
        {value.label}
      </button>
    );
  };

  const iconNode = hasIcon ? (
    <span className={cn("relative flex size-4 shrink-0 items-center justify-center", card && "mt-px", classNames.iconWrap)}>
      <Swap id={status} reduce={reduce} className="flex items-center justify-center">
        {icon}
      </Swap>
    </span>
  ) : null;

  const title = (
    <span className={cn("relative block min-w-0 text-[13px] leading-[18px] font-medium", classNames.title)}>
      <Swap id={`${status}-${String(titleText)}`} reduce={reduce} className="block truncate">
        {titleText}
      </Swap>
    </span>
  );

  const actions = trailing ? (
    <span className={cn("flex shrink-0 items-center gap-0.5", card ? "self-center" : "ml-0.5")}>
      {button("cancel")}
      {button("action")}
      {canClose ? (
        <Tooltip content={dismissLabel} side="top">
          <button
            type="button"
            onClick={() => onClose?.(toast)}
            aria-label={dismissLabel}
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-foreground/30",
              classNames.close,
            )}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </Tooltip>
      ) : null}
    </span>
  ) : null;

  const surface = toastSurface(toast, toast.richColors ?? richColors);

  if (card) {
    return (
      <div
        className={cn(
          surface,
          "flex items-start gap-2 rounded-2xl py-2.5",
          hasIcon ? "pl-3" : "pl-3.5",
          trailing ? "pr-2" : "pr-3.5",
          classNames.surface,
          toast.className,
        )}
      >
        {iconNode}
        <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", classNames.content)}>
          {title}
          <span className="relative block">
            <Swap id={`${status}-${String(descriptionText)}`} reduce={reduce} className="block">
              <span
                className={cn(
                  "line-clamp-2 text-[13px] leading-[18px] text-muted-foreground",
                  classNames.description,
                )}
              >
                {descriptionText}
              </span>
            </Swap>
          </span>
        </div>
        {actions}
      </div>
    );
  }

  return (
    <div
      className={cn(
        surface,
        "flex h-9 items-center gap-2 rounded-full",
        hasIcon ? "pl-2.5" : "pl-3.5",
        trailing ? "pr-1" : "pr-3.5",
        classNames.surface,
        toast.className,
      )}
    >
      {iconNode}
      <span className={cn("min-w-0", classNames.content)}>{title}</span>
      {actions}
    </div>
  );
}
