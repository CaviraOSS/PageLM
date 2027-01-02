// Adapted from SmoothUI (MIT, © 2024 Eduardo Calvo) — https://github.com/educlopez/smoothui/blob/main/packages/smoothui/lib/animation.ts
export const SPRING_SNAPPY = {
  bounce: 0,
  duration: 0.2,
  type: "spring" as const,
};

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const DURATION_INSTANT = { duration: 0 };
