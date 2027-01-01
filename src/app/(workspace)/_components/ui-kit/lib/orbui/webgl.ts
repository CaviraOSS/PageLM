// OrbUI (MIT, © 2026 OrbUI) — lib/orbui/webgl.ts. Source: https://orbui.dev/r/orb-nebula.json
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motionSpec } from "./motion";

/* ============================================================
   WEBGL SHADER HOOK
   One full-screen fragment shader in a canvas the hook owns.

   Browsers cap live WebGL contexts (~16 per page), and a gallery
   of shader components would blow past that. So the canvas is
   created only while its host is near the viewport and fully
   released (context lost, canvas removed) when it scrolls away.

   Built-in uniforms:
     vec2  vUv          varying, 0–1, y up
     float uTime        seconds of drawn time (pauses when idle)
     vec2  uResolution  canvas size in device pixels
     sampler2D uImage   the `image` option, if any
     vec2  uCover       multiply (uv - 0.5) by this, then + 0.5, for object-fit: cover
   ============================================================ */

const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export type UniformValue = number | readonly number[];

/** A CSS color or token, or one for each theme. */
export type ThemeColor = string | { light: string; dark: string };

/** Four colors (a deep base, then three bright hues), or a set for each theme. */
export type OrbColors = readonly string[] | { light: readonly string[]; dark: readonly string[] };

/**
 * The uniforms an orb's palette needs: uC0 (the deep base) to uC3. Pass the result as
 * useShader's colors, and put ORB_COLOR in the fragment shader.
 */
export function orbColors(given: OrbColors | undefined, fallback: OrbColors): Record<string, ThemeColor> {
  const set = given ?? fallback;
  const dark = "dark" in set ? set.dark : set;
  const light = "light" in set ? set.light : set;
  return Object.fromEntries([0, 1, 2, 3].map((i) => [`uC${i}`, { dark: dark[i] ?? dark[dark.length - 1], light: light[i] ?? light[light.length - 1] }]));
}

/* GLSL for orb palettes. orbHue(t) loops through the three bright colors once per unit of t,
   so hue can run around a sphere or along a line with no seam. orbRamp(t) climbs from the base
   through the three colors, for shading by brightness. orbTone maps added light into 0 to 1,
   so bright spots burn toward white instead of clipping flat. */
export const ORB_COLOR = `
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
vec3 orbHue(float t) {
  t = fract(t) * 3.0;
  float f = fract(t);
  f = f * f * (3.0 - 2.0 * f);
  if (t < 1.0) return mix(uC1, uC2, f);
  if (t < 2.0) return mix(uC2, uC3, f);
  return mix(uC3, uC1, f);
}
vec3 orbRamp(float t) {
  t = clamp(t, 0.0, 1.0) * 3.0;
  if (t < 1.0) return mix(uC0, uC1, t);
  if (t < 2.0) return mix(uC1, uC2, t - 1.0);
  return mix(uC2, uC3, t - 2.0);
}
vec3 orbTone(vec3 c) { return 1.0 - exp(-max(c, 0.0)); }
// Richer colour: pushes light away from grey before it is tone mapped
vec3 orbVivid(vec3 c, float s) { return max(mix(vec3(dot(c, vec3(0.333))), c, s), 0.0); }
// Polished glass, added as light: a coloured fresnel rim, bounce light along the bottom, a thin
// bright edge, a curved key highlight with a soft sheen round it, and a crescent along the top.
// q is the point on the ball's face (1 at the rim), z its depth, edge one pixel in those units.
vec3 orbGloss(vec2 q, float z, float edge, float t) {
  float r = length(q);
  float a = atan(q.y, q.x) / 6.2831853;
  float fres = pow(1.0 - z, 3.0);
  vec3 g = orbHue(a + 0.15 + t * 0.03) * fres * 0.9;
  g += orbHue(0.6 + t * 0.02) * smoothstep(0.3, 1.0, -q.y) * fres * 1.2;
  g += mix(orbHue(a + 0.3), vec3(1.0), 0.4) * exp(-abs(r - 0.975) / max(edge * 1.4, 0.004)) * 0.45;
  float k = max(dot(vec3(q, z), normalize(vec3(-0.45, 0.6, 0.66))), 0.0);
  g += vec3(pow(k, 60.0) * 1.6 + pow(k, 8.0) * 0.12);
  g += vec3(smoothstep(0.84, 0.93, r) * smoothstep(0.985, 0.94, r) * smoothstep(0.1, 0.75, q.y - 0.3 * q.x) * 0.55);
  return g;
}
`;

export type ShaderFrame = {
  /** Seconds of drawn time. */
  time: number;
  /** Seconds since the previous frame (0 on the first). */
  delta: number;
  width: number;
  height: number;
};

export type UseShaderOptions = {
  /** GLSL ES 1.0 fragment shader. Declare `varying vec2 vUv;` and any uniforms you use. */
  fragment: string;
  /** Texture bound to `uImage`. Same-origin or CORS-enabled. */
  image?: string;
  /** Build a mipmapped texture so `texture2D(uImage, uv, bias)` gives smooth blur. */
  mipmaps?: boolean;
  /**
   * Theme colors as vec3 uniforms: { uInk: "--orb-text-primary" }, a hex, or a color per theme
   * ({ light, dark }). Re-read when the theme flips.
   */
  colors?: Record<string, ThemeColor>;
  /** Uniform values for the next draw. Read refs here, not state. */
  uniforms?: (frame: ShaderFrame) => Record<string, UniformValue>;
  /** Keep drawing every frame while this returns true; otherwise draw on demand via `invalidate`. */
  animate?: () => boolean;
  /** Transparent canvas: output premultiplied alpha. */
  transparent?: boolean;
  /** Device-pixel-ratio cap. */
  maxDpr?: number;
};

const images = new Map<string, Promise<HTMLImageElement>>();

function loadImage(src: string) {
  let promise = images.get(src);
  if (!promise) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    promise = img.decode().then(() => img);
    promise.catch(() => images.delete(src));
    images.set(src, promise);
  }
  return promise;
}

let probe: CanvasRenderingContext2D | null = null;

/** Any CSS color or custom property → linear 0–1 RGB. */
export function cssColor(value: string, el: Element = document.documentElement): [number, number, number] {
  const resolved = value.startsWith("--") ? getComputedStyle(el).getPropertyValue(value).trim() : value;
  probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe || !resolved) return [0, 0, 0];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = resolved;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

export function useShader<T extends HTMLElement = HTMLDivElement>(options: UseShaderOptions) {
  const ref = useRef<T>(null);
  const live = useRef(options);
  const kick = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);
  const { fragment, image, mipmaps = false, transparent = false, maxDpr = 2 } = options;
  const colorKey = JSON.stringify(options.colors ?? {});

  useEffect(() => {
    live.current = options;
  });

  /** Request a frame, e.g. after a prop the shader reads has changed. */
  const invalidate = useCallback(() => kick.current(), []);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const colors = JSON.parse(colorKey) as Record<string, ThemeColor>;

    const mount = () => {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      Object.assign(canvas.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        opacity: "0",
        transition: "opacity var(--orb-motion-duration-slow) var(--orb-motion-ease-out)",
        pointerEvents: "none",
      });
      host.appendChild(canvas);

      const gl = canvas.getContext("webgl", { alpha: transparent, premultipliedAlpha: true, antialias: false });
      if (!gl) {
        canvas.remove();
        return () => {};
      }

      const compile = (type: number, source: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && process.env.NODE_ENV !== "production") {
          console.warn("useShader:", gl.getShaderInfoLog(s));
        }
        return s;
      };
      const program = gl.createProgram()!;
      const vs = compile(gl.VERTEX_SHADER, VERTEX);
      const fs = compile(gl.FRAGMENT_SHADER, fragment);
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.useProgram(program);

      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(program, "aPos");
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      const locations = new Map<string, WebGLUniformLocation | null>();
      const set = (name: string, v: UniformValue) => {
        if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
        const loc = locations.get(name);
        if (!loc) return;
        if (typeof v === "number") gl.uniform1f(loc, v);
        else if (v.length === 2) gl.uniform2f(loc, v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(loc, v[0], v[1], v[2]);
        else if (v.length === 4) gl.uniform4f(loc, v[0], v[1], v[2], v[3]);
      };

      const readColors = () => {
        // Light theme when the theme's text is dark
        const [r, g, b] = cssColor("--orb-text-primary", host);
        const light = r * 0.3 + g * 0.59 + b * 0.11 < 0.5;
        Object.entries(colors).forEach(([name, token]) => set(name, cssColor(typeof token === "string" ? token : light ? token.light : token.dark, host)));
      };
      readColors();
      const themeObserver = new MutationObserver(() => {
        readColors();
        kick.current();
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });

      let texture: WebGLTexture | null = null;
      let source: HTMLImageElement | null = null;
      let disposed = false;
      let raf = 0;
      let last = 0;
      let time = 0;
      let width = 1;
      let height = 1;

      let zoom = 1;
      const resize = () => {
        // A CSS-zoomed ancestor enlarges the canvas on screen, so render that many more pixels to stay sharp
        zoom = cssZoom(host);
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr) * zoom;
        width = Math.max(1, Math.round(host.clientWidth * dpr));
        height = Math.max(1, Math.round(host.clientHeight * dpr));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
        set("uResolution", [width, height]);
        if (source) {
          const canvasAspect = width / height;
          const imageAspect = source.naturalWidth / source.naturalHeight;
          set("uCover", [Math.min(1, canvasAspect / imageAspect), Math.min(1, imageAspect / canvasAspect)]);
        }
      };

      let frames = 0;
      const draw = (now: number) => {
        // Colours can change without any event (a token set on a parent, like the Studio's Compare), so look again a few times a second
        if (frames++ % 20 === 0 && frames > 1) readColors();
        // Zoom changes don't resize the canvas in its own pixels, so the resize observer misses them
        if (cssZoom(host) !== zoom) resize();
        // Shaders run at the design system tempo, so orbs stay calm
        const delta = last ? Math.min((now - last) / 1000, 0.1) * motionSpec.tempo : 0;
        last = now;
        time += delta;
        const opts = live.current;
        set("uTime", time);
        const values = opts.uniforms?.({ time, delta, width, height });
        if (values) for (const name in values) set(name, values[name]);
        if (transparent) {
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (canvas.style.opacity === "0") {
          canvas.style.opacity = "1";
          setReady(true);
        }
        raf = opts.animate?.() ? requestAnimationFrame(draw) : 0;
      };

      kick.current = () => {
        if (disposed || raf || (image && !source)) return;
        last = 0;
        draw(performance.now());
      };

      // A throttled tab can stall rAF mid-animation; keep frames landing anyway
      const watchdog = setInterval(() => {
        if (raf && performance.now() - last > 400) {
          cancelAnimationFrame(raf);
          raf = 0;
          kick.current();
        }
      }, 200);

      const ro = new ResizeObserver(() => {
        resize();
        if (!raf) kick.current();
      });
      ro.observe(host);
      resize();

      if (image) {
        loadImage(image)
          .then((img) => {
            if (disposed) return;
            texture = gl.createTexture();
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            let upload: TexImageSource = img;
            if (mipmaps) {
              // WebGL 1 mipmaps need power-of-two sizes
              const pot = document.createElement("canvas");
              pot.width = 1024;
              pot.height = 1024;
              pot.getContext("2d")!.drawImage(img, 0, 0, 1024, 1024);
              upload = pot;
            }
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, upload);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            if (mipmaps) {
              gl.generateMipmap(gl.TEXTURE_2D);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            } else {
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            }
            gl.uniform1i(gl.getUniformLocation(program, "uImage"), 0);
            source = img;
            resize();
            kick.current();
          })
          .catch(() => {});
      } else {
        kick.current();
      }

      return () => {
        disposed = true;
        cancelAnimationFrame(raf);
        clearInterval(watchdog);
        ro.disconnect();
        themeObserver.disconnect();
        kick.current = () => {};
        gl.deleteTexture(texture);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        canvas.remove();
        setReady(false);
      };
    };

    // Only hold a context while the host is on or near the screen
    let unmount: (() => void) | null = null;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !unmount) unmount = mount();
        else if (!entry.isIntersecting && unmount) {
          unmount();
          unmount = null;
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(host);

    return () => {
      io.disconnect();
      unmount?.();
    };
  }, [fragment, image, mipmaps, transparent, maxDpr, colorKey]);

  return { ref, ready, invalidate };
}

/** The effective CSS zoom on an element (1 where the browser doesn't report it). */
export function cssZoom(el: Element) {
  return (el as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
}
