'use client';

import { useLayoutEffect, useRef } from 'react';
import { paintMaterial } from './material';

type Preferences = {
  kind: string;
  color: string;
  intensity: number;
  motion: boolean;
  focus: boolean;
  lite: boolean;
};

type AtmosphereBridge = {
  update: (preferences: Preferences) => void;
  preview: (canvas: HTMLCanvasElement, kind: string, color: string) => void;
};

declare global {
  interface Window {
    __pagelmAtmosphere?: AtmosphereBridge;
  }
}

/**
 * The pretty background canvas. It only redraws when something actually
 * changed or while the material is animating — don't make this thing chug
 * on a laptop just to show some fancy pixels.
 */
export default function Atmosphere() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let preferences: Preferences = {
      kind: 'dither',
      color: 'blue',
      intensity: 80,
      motion: true,
      focus: false,
      lite: false,
    };

    let frame = 0;
    let time = 0;
    let lastFrame = 0;
    let lastPaint = -Infinity;
    let dirty = true;

    const schedule = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    };

    function draw(now: number) {
      frame = 0;

      // Tab's in the background, so fuck off and stop burning frames.
      if (document.hidden) {
        lastFrame = 0;
        return;
      }

      const moving =
        !preferences.lite &&
        preferences.motion &&
        !preferences.focus &&
        !reducedMotion.matches;

      if (moving && lastFrame) time += Math.min(50, now - lastFrame);
      lastFrame = now;

      // Lite mode draws at roughly half resolution. Saves a metric shitton of
      // pixels on weak devices and nobody's gonna notice a dithered gradient
      // being slightly softer anyway.
      const scale = preferences.lite ? 0.55 : 1;
      const width = Math.max(1, Math.round(window.innerWidth * scale));
      const height = Math.max(1, Math.round(window.innerHeight * scale));

      if (canvas!.width !== width || canvas!.height !== height) {
        canvas!.width = width;
        canvas!.height = height;
        dirty = true;
      }

      const intensity = Number.isFinite(preferences.intensity)
        ? Math.max(0, Math.min(100, preferences.intensity)) / 100
        : 0.8;

      if (dirty || (moving && now - lastPaint > 78)) {
        dirty = false;
        lastPaint = now;
        paintMaterial(
          canvas!,
          preferences.kind,
          time,
          preferences.focus ? 0 : intensity,
          preferences.color,
          false,
          preferences.lite,
        );
      }

      if (moving) schedule();
    }

    const invalidate = () => {
      dirty = true;
      schedule();
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        lastFrame = 0;
      } else {
        invalidate();
      }
    };

    const bridge: AtmosphereBridge = {
      update(next) {
        const changed = (Object.keys(next) as Array<keyof Preferences>).some(
          key => next[key] !== preferences[key],
        );
        preferences = { ...next };
        if (changed) invalidate();
      },
      preview(element, kind, color) {
        paintMaterial(element, kind, 0, 0.8, color, true);
      },
    };

    window.__pagelmAtmosphere = bridge;
    window.addEventListener('resize', invalidate);
    document.addEventListener('visibilitychange', onVisibility);
    reducedMotion.addEventListener('change', invalidate);
    schedule();

    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', invalidate);
      document.removeEventListener('visibilitychange', onVisibility);
      reducedMotion.removeEventListener('change', invalidate);
      if (window.__pagelmAtmosphere === bridge) {
        delete window.__pagelmAtmosphere;
      }
    };
  }, []);

  return <canvas id="atmosphere" ref={canvasRef} aria-hidden="true" />;
}
