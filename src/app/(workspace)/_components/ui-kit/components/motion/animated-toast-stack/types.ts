import type { MouseEvent, ReactNode } from "react";

export type ToastStatus = "neutral" | "info" | "loading" | "success" | "warning" | "error";
export type ToastPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";
export type ToastSwipeDirection = "top" | "right" | "bottom" | "left";

/** A node, or a function that returns one when the toast renders. */
export type ToastContent = ReactNode | (() => ReactNode);

export type AnimatedToastAction = {
  /** Text of the button. */
  label: ReactNode;
  /**
   * Fires on press, with the toast and the click. The toast then closes;
   * call `event.preventDefault()` to keep it open (actions only).
   */
  onClick: (toast: AnimatedToast, event: MouseEvent<HTMLButtonElement>) => void;
};

export type AnimatedToast = {
  /** Unique key, used to update or dismiss the toast. */
  id: string;
  /** Main line, one line that truncates. */
  title: ToastContent;
  /** Muted second line, up to 2 lines. Turns the pill into a small card. */
  description?: ToastContent;
  /** Sets the icon and its colour; `neutral` shows no icon and `loading` spins and never times out. Default: `neutral` */
  status?: ToastStatus;
  /** Icon shown before the title, used when the stack's `icons` has none for the status. */
  icon?: ReactNode;
  /** Pill button at the end, such as Undo, or your own element. Pressing it closes the toast. */
  action?: AnimatedToastAction | ReactNode;
  /** Quiet button before the action, such as Cancel, or your own element. Pressing it closes the toast. */
  cancel?: AnimatedToastAction | ReactNode;
  /** Your own content in place of the built-in pill. `toast.custom` sets it. */
  jsx?: ReactNode;
  /** Time before the toast closes, in ms; 0 or Infinity keeps it open. Default: the stack's `duration` */
  duration?: number;
  /** Set to false so the toast can't be swiped or closed by hand. Default: true */
  dismissible?: boolean;
  /** Show a close button at the end of the toast. Default: the stack's `closeButton` */
  closeButton?: boolean;
  /** Tint the toast in its status colour. Default: the stack's `richColors` */
  richColors?: boolean;
  /** Screen edge for this toast; `Toaster` shows it in its own stack there. Default: the toaster's `position` */
  position?: ToastPosition;
  /** Which `Toaster` shows it, matched to the toaster's `id`. Default: the toaster without an id */
  toasterId?: string;
  /** Classes merged onto this toast's surface. */
  className?: string;
  /** Classes for this toast's inner parts, keyed by slot. */
  classNames?: ToastClassNames;
  /** Called when someone closes the toast: the close button, a swipe, the action or cancel. */
  onDismiss?: (toast: AnimatedToast) => void;
  /** Called when the toast closes because its time ran out. */
  onAutoClose?: (toast: AnimatedToast) => void;
  /** When the countdown started, in ms since epoch. Set by the stack. */
  createdAt?: number;
};

export type ToastInput = Omit<AnimatedToast, "id" | "createdAt"> & {
  id?: string;
};

/** Options for one toast from the `toast()` functions. */
export type ToastOptions = Partial<Omit<ToastInput, "title">>;

type PromiseResult<Data> = ToastContent | ((data: Data) => ToastContent | Promise<ToastContent>);
type PromiseResultWithOptions<Data> =
  | (ToastOptions & { title: ToastContent })
  | ((data: Data) => (ToastOptions & { title: ToastContent }) | Promise<ToastOptions & { title: ToastContent }>);

export type ToastPromiseOptions<Data = unknown> = Omit<ToastOptions, "description" | "status"> & {
  /** Title while the promise runs. Without it no toast shows until it settles. */
  loading?: ToastContent;
  /** Title once it resolves: a node, a function of the result, or options with a `title`. */
  success?: PromiseResult<Data> | PromiseResultWithOptions<Data>;
  /** Title once it rejects: a node, a function of the error, or options with a `title`. */
  error?: PromiseResult<unknown> | PromiseResultWithOptions<unknown>;
  /** Description for every state, or a function of the result or error. */
  description?: PromiseResult<unknown>;
  /** Runs after it settles, either way. */
  finally?: () => void | Promise<void>;
};

export type ToastClassNames = {
  /** The anchored layer the stack sits in. */
  root?: string;
  /** One toast's list item, which carries its motion. */
  item?: string;
  /** The toast's pill or card. */
  surface?: string;
  /** The box around the status icon. */
  iconWrap?: string;
  /** The column holding the title and description. */
  content?: string;
  /** The title text. */
  title?: string;
  /** The description text. */
  description?: string;
  /** The action button. */
  action?: string;
  /** The cancel button. */
  cancel?: string;
  /** The close button. */
  close?: string;
};

/** Space between the stack and the viewport edges: one value, or per side. In px when a number. */
export type ToastOffset =
  | number
  | string
  | { top?: number | string; right?: number | string; bottom?: number | string; left?: number | string };

export interface UseAnimatedToastStackOptions {
  /** Toasts in the stack on first render. */
  initialToasts?: ToastInput[];
  /** Time before a toast without its own `duration` closes, in ms. Default: 4000 */
  defaultDuration?: number;
  /** Most toasts kept. Older ones drop off when a new one arrives. */
  limit?: number;
}
