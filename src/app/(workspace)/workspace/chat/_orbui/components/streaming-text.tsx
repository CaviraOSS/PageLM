"use client";

import { motion } from "motion/react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useMotion } from "../lib/motion";
import { cn } from "../lib/utils";

type Granularity = "word" | "char";

function tokenize(text: string, by: Granularity) {
  return by === "word" ? text.split(/(\s+)/).filter(Boolean) : Array.from(text);
}

export type StreamingTextProps = {
  /** The text received so far. New tokens animate in as it grows. */
  text: string;
  /** Show a blinking caret while more text is expected. */
  streaming?: boolean;
  /** Animate each word or each character. */
  by?: Granularity;
  className?: string;
};

export function StreamingText({ text, streaming = false, by = "word", className }: StreamingTextProps) {
  const m = useMotion();
  const tokens = useMemo(() => tokenize(text, by), [text, by]);

  return (
    <span className={cn("orb-streaming", className)}>
      {tokens.map((token, i) =>
        /^\s+$/.test(token) ? (
          <Fragment key={i}>{token}</Fragment>
        ) : (
          <motion.span
            key={i}
            initial={m.reduce ? false : { opacity: 0, filter: m.blur() }}
            animate={{ opacity: 1, filter: m.blur(0) }}
            transition={m.tween("slow")}
          >
            {token}
          </motion.span>
        ),
      )}
      {streaming && (
        <motion.span
          aria-hidden
          className="orb-streaming-caret"
          animate={{ opacity: [1, 0.15] }}
          transition={m.loop("blink")}
        />
      )}
    </span>
  );
}

/** Simulates a token stream from a full string — useful for demos and tests. */
export function useSimulatedStream(
  fullText: string,
  { interval = 40, by = "word", enabled = true }: { interval?: number; by?: Granularity; enabled?: boolean } = {},
) {
  const m = useMotion();
  const tokens = useMemo(() => tokenize(fullText, by), [fullText, by]);
  const [count, setCount] = useState(0);
  const visible = m.reduce && enabled ? tokens.length : count;
  const { ms, reduce } = m;

  useEffect(() => {
    if (!enabled || reduce || count >= tokens.length) return;
    const id = setTimeout(() => setCount((c) => c + 1), ms(interval));
    return () => clearTimeout(id);
  }, [enabled, reduce, count, tokens.length, interval, ms]);

  return { text: tokens.slice(0, visible).join(""), done: visible >= tokens.length };
}
