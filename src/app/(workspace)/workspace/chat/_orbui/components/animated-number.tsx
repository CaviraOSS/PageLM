"use client";

import { motion } from "motion/react";
import { useMotion } from "../lib/motion";
import { cn } from "../lib/utils";

export type AnimatedNumberProps = {
  value: number;
  /** Turns the number into display text. Digits roll; everything else is static. */
  format?: (value: number) => string;
  className?: string;
};

const defaultFormat = (n: number) => n.toLocaleString("en-US");

export function AnimatedNumber({ value, format = defaultFormat, className }: AnimatedNumberProps) {
  const text = format(value);
  const chars = Array.from(text);

  return (
    <span aria-label={text} role="text" className={cn("orb-number", className)}>
      {chars.map((char, i) => {
        // Key from the right so units stay units when the number grows
        const key = chars.length - i;
        return /\d/.test(char) ? (
          <Digit key={`d${key}`} digit={Number(char)} />
        ) : (
          <span key={`s${key}`} aria-hidden>
            {char}
          </span>
        );
      })}
    </span>
  );
}

function Digit({ digit }: { digit: number }) {
  const m = useMotion();
  return (
    <span aria-hidden className="orb-digit">
      <motion.span
        className="orb-digit-strip"
        // Reduced motion lands on the digit without rolling
        initial={m.reduce ? false : { y: "0em" }}
        animate={{ y: `${-digit}em` }}
        transition={m.reduce ? { duration: 0 } : m.spring("base")}
      >
        {Array.from({ length: 10 }, (_, n) => (
          <span key={n} className="orb-digit-cell">
            {n}
          </span>
        ))}
      </motion.span>
    </span>
  );
}
