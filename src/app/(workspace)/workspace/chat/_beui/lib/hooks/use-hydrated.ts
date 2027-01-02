"use client";

import { useReducedMotionConfig } from "motion/react";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False on the server and in the render that hydrates its HTML, true right
 * after. A component mounted later on the client gets true straight away.
 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/**
 * `useReducedMotionConfig` for choosing which elements, classes, attributes or plain
 * styles to render. The server can't know the visitor's setting: a different
 * element breaks hydration, and a different class or style keeps the server's
 * value. This reads false until hydration is done, then updates.
 *
 * Motion props (`initial`, `animate`, a motion `style`) are applied by motion
 * itself: use `useReducedMotionConfig` there, so nothing moves in the first frame.
 * Motion only replaces the values it is given, so the reduced branch states
 * the resting value of everything the full branch moves (`y: 0`, `scale: 1`,
 * `filter: "blur(0px)"`), or the server's starting value stays.
 */
export function useHydratedReducedMotion() {
  const reduce = useReducedMotionConfig() ?? false;
  return useHydrated() && reduce;
}
