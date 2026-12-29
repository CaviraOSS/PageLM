'use client';

import { useLayoutEffect, useRef } from 'react';
import { paintMaterial } from './material';

type Preferences = {kind: string; color: string; intensity: number; motion: boolean; focus: boolean; lite: boolean};
type AtmosphereBridge = {
  update: (preferences: Preferences) => void;
  preview: (canvas: HTMLCanvasElement, kind: string, color: string) => void;
};
declare global {
  interface Window { __pagelmAtmosphere?: AtmosphereBridge }
}

export default function Atmosphere() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefs: Preferences = {kind:'dither',color:'blue',intensity:80,motion:true,focus:false,lite:false};
    let frame = 0, time = 0, lastFrame = 0, lastPaint = -Infinity, dirty = true;
    const schedule = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
    };
    function draw(now: number) {
      frame = 0;
      if (document.hidden) { lastFrame = 0; return; }
      const moving = !prefs.lite && prefs.motion && !prefs.focus && !reduced.matches;
      if (moving && lastFrame) time += Math.min(50, now - lastFrame);
      lastFrame = now;
      const scale = prefs.lite ? .55 : 1;
      const width = Math.max(1, Math.round(window.innerWidth * scale));
      const height = Math.max(1, Math.round(window.innerHeight * scale));
      if (canvas!.width !== width || canvas!.height !== height) {
        canvas!.width = width; canvas!.height = height; dirty = true;
      }
      const intensity = Number.isFinite(prefs.intensity) ? Math.max(0, Math.min(100, prefs.intensity)) / 100 : .8;
      if (dirty || (moving && now - lastPaint > 78)) {
        dirty = false; lastPaint = now;
        paintMaterial(canvas!, prefs.kind, time, prefs.focus ? 0 : intensity, prefs.color, false, prefs.lite);
      }
      if (moving) schedule();
    }
    const invalidate = () => { dirty = true; schedule(); };
    const onVisibility = () => {
      if (document.hidden) {
        if (frame) cancelAnimationFrame(frame);
        frame = 0; lastFrame = 0;
      } else invalidate();
    };
    const bridge: AtmosphereBridge = {
      update(next) {
        const changed = Object.keys(next).some(key => next[key as keyof Preferences] !== prefs[key as keyof Preferences]);
        prefs = { ...next };
        if (changed) invalidate();
      },
      preview(element, kind, color) { paintMaterial(element, kind, 0, .8, color, true); }
    };
    window.__pagelmAtmosphere = bridge;
    window.addEventListener('resize', invalidate);
    document.addEventListener('visibilitychange', onVisibility);
    reduced.addEventListener('change', invalidate);
    schedule();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', invalidate);
      document.removeEventListener('visibilitychange', onVisibility);
      reduced.removeEventListener('change', invalidate);
      if (window.__pagelmAtmosphere === bridge) delete window.__pagelmAtmosphere;
    };
  }, []);

  return <canvas id="atmosphere" ref={canvasRef} aria-hidden="true" />;
}
