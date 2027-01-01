import type { ToastStatus } from "./types";

// The glyph is filled with the status colour; its mark is cut out in the
// toast's own surface colour, so it reads the same in light and dark.
const MARK = "var(--color-background, #fff)";

/** The 16px status glyph. `neutral` has none. */
export function StatusIcon({ status }: { status: ToastStatus }) {
  switch (status) {
    case "success":
      return (
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-success">
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path d="M5 8.2l2 2 4-4.2" stroke={MARK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "error":
      return (
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-destructive">
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path d="M8 4.6v4" stroke={MARK} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="11.2" r="0.9" fill={MARK} />
        </svg>
      );
    case "warning":
      return (
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-warning">
          <path
            d="M7.13 1.9a1 1 0 0 1 1.74 0l6.1 10.6a1 1 0 0 1-.87 1.5H1.9a1 1 0 0 1-.87-1.5z"
            fill="currentColor"
          />
          <path d="M8 5.6v3.4" stroke={MARK} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="11.3" r="0.9" fill={MARK} />
        </svg>
      );
    case "info":
      return (
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-primary">
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path d="M8 7.4v3.8" stroke={MARK} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.9" fill={MARK} />
        </svg>
      );
    case "loading":
      return (
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" className="animate-spin text-foreground">
          <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeOpacity="0.15" strokeWidth="1.8" />
          <path d="M8 1.8a6.2 6.2 0 0 1 6.2 6.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}
