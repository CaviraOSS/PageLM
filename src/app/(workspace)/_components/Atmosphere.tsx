'use client';

import { useLayoutEffect, useRef } from 'react';
import { paintMaterial } from './material';

export type AtmospherePreferences = {
  kind: string;
  color: string;
  intensity: number;
  motion: boolean;
  focus: boolean;
  lite: boolean;
};

export default function Atmosphere({ kind, color, intensity, motion, focus, lite }: AtmospherePreferences) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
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

      if (document.hidden) {
        lastFrame = 0;
        return;
      }

      const moving =
        !lite &&
        motion &&
        !focus &&
        !reducedMotion.matches;

      if (moving && lastFrame) time += Math.min(50, now - lastFrame);
      lastFrame = now;

      const scale = lite ? 0.55 : 1;
      const width = Math.max(1, Math.round(window.innerWidth * scale));
      const height = Math.max(1, Math.round(window.innerHeight * scale));

      if (canvas!.width !== width || canvas!.height !== height) {
        canvas!.width = width;
        canvas!.height = height;
        dirty = true;
      }

      const strength = Number.isFinite(intensity)
        ? Math.max(0, Math.min(100, intensity)) / 100
        : 0.8;

      if (dirty || (moving && now - lastPaint > 78)) {
        dirty = false;
        lastPaint = now;
        paintMaterial(
          canvas!,
          kind,
          time,
          focus ? 0 : strength,
          color,
          false,
          lite,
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

    window.addEventListener('resize', invalidate);
    document.addEventListener('visibilitychange', onVisibility);
    reducedMotion.addEventListener('change', invalidate);
    schedule();

    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', invalidate);
      document.removeEventListener('visibilitychange', onVisibility);
      reducedMotion.removeEventListener('change', invalidate);
    };
  }, [kind, color, intensity, motion, focus, lite]);

  return <canvas id="atmosphere" ref={canvasRef} aria-hidden="true" />;
}
