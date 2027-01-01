"use client";

import { useMotionValue, useSpring } from "motion/react";
import { useEffect, useRef } from "react";
import { useMotion } from "./lib/motion";
import { cn } from "./lib/cn";
import { ORB_COLOR, orbColors, useShader, type OrbColors } from "./lib/webgl";

export type OrbDitherState = "idle" | "listening" | "thinking" | "searching" | "creating" | "speaking";

export type OrbDitherProps = {
  /**
   * What the assistant is doing. Each state is its own motion: "idle" (Ready) rests, "listening" draws in with the
   * voice, "thinking" loops slowly, "searching" roams, "creating" builds, holds and resets, and "speaking" pushes
   * out with the voice. Changes blend, never cut. Defaults to "idle".
   */
  state?: OrbDitherState;
  /** Live audio level from 0 to 1. Omit it to use a simulated level. */
  level?: number;
  /** Size of the orb in px, or any CSS length. */
  size?: number | string;
  /**
   * Four colors: a deep base, then three bright hues the orb runs through. Pass a set for each
   * theme ({ light, dark }) to tune it for light surfaces. Leave it out for the built-in palette.
   */
  colors?: OrbColors;
  className?: string;
};

// Pace of the ambient motion, per state
const SPEED: Record<OrbDitherState, number> = { idle: 0.5, listening: 0.7, thinking: 1.1, searching: 1.2, creating: 0.8, speaking: 1 };

/** Seconds per build, hold and reset while creating. */
const BUILD_CYCLE = 4.2;

/** The frame shown under reduced motion. */
const STILL = { time: 6.1, wave: 0.4, build: 0.42, spin: 1.2 };

/** The built-in palette: a deep base, then three bright hues. */
const COLORS: OrbColors = { dark: ["#0b0620", "#5a2bd9", "#ff4f8b", "#ffd36b"], light: ["#1a0f3a", "#5a2bd9", "#e8306f", "#f0b23a"] };

/* A lit sphere printed in four colours with an ordered dither, the way old screens faked
   gradients: each pixel picks one colour from the palette by comparing the light with a fixed
   4×4 pattern, so shading falls off in crisp checkered steps. Clouds drift over the ball and a
   lamp moves round it. Idle, the lamp orbits slowly. Listening brings the lamp to the front and
   brightens it with the voice. Thinking churns the clouds and banks them into spiralling bands.
   Searching narrows the lamp to a spotlight that roams. Creating resolves the ball from coarse
   blocks down to fine dither, holds and fades. Speaking pulses rings of light out from the middle. */
const FRAGMENT = `
precision highp float;
${ORB_COLOR}
uniform vec2 uResolution;
uniform float uTime;
uniform float uT;
uniform float uWave;
uniform float uLevel;
uniform float uIdle;
uniform float uListen;
uniform float uThink;
uniform float uSpeak;
uniform float uSearch;
uniform float uCreate;
// Build cycle: the fractional part runs 0 to 1 per build, hold and reset
uniform float uBuild;
// Turns of the slow thinking loop, only advancing while thinking
uniform float uSpin;

const float TAU = 6.2831853;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float fbm(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}
// Ordered dither: a 4×4 Bayer threshold from 0 to 1
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

void main() {
  float R = 0.86 * (1.0 + 0.03 * uLevel * uSpeak);
  float res = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy * 2.0 - uResolution) / res;
  float px = 2.0 / res;
  vec2 q = p / R;
  float r = length(q);
  float inside = 1.0 - smoothstep(1.0 - px / R, 1.0 + px / R, r);
  float z = sqrt(max(0.0, 1.0 - r * r));
  float a = atan(q.y, q.x);

  // Creating: how far the build has got, and the fade as it resets
  float ph = fract(uBuild);
  float grow = clamp(ph / 0.55, 0.0, 1.0);
  float fade = 1.0 - smoothstep(0.8, 0.97, ph);

  // Searching: a point that roams the ball
  vec2 seek = vec2(0.5 * sin(uT * 1.3), 0.42 * sin(uT * 0.9 + 1.2));

  // Pixel size: a few device pixels, and coarse blocks that refine while creating
  float cell = max(px * 3.0, 0.022) * mix(1.0, mix(6.0, 1.0, smoothstep(0.0, 1.0, grow)), uCreate);
  vec2 g = floor(p / cell);
  vec2 qs = (g + 0.5) * cell / R;
  float rs = length(qs);
  float on = step(rs, 1.0);
  float zs = sqrt(max(0.0, 1.0 - rs * rs));
  vec3 n = vec3(qs, zs);

  // The lamp orbits; listening brings it to the front, searching narrows it to a roaming spot
  float la = uT * 0.5;
  vec3 lamp = normalize(mix(vec3(cos(la), 0.45, sin(la) + 0.6), vec3(-0.25, 0.3, 1.0), uListen));
  float lit = max(dot(n, lamp), 0.0);
  float spot = exp(-dot(qs - seek * 1.4, qs - seek * 1.4) * 9.0);
  lit = mix(lit, lit * 0.3 + spot, uSearch);

  // Clouds drifting over the ball, wound into bands while thinking
  float wind = (0.4 + 2.2 * uThink) * (1.0 - rs);
  vec2 cq = mat2(cos(wind), -sin(wind), sin(wind), cos(wind)) * qs / (0.55 + 0.45 * zs);
  float cloud = fbm(cq * 2.4 + vec2(uT * 0.18, uT * 0.05));
  float bands = 0.5 + 0.5 * sin(cq.y * 7.0 + cloud * 4.0 - uT * 1.5);
  float tone = lit * (0.55 + 0.7 * cloud) + uThink * 0.25 * bands * lit;
  // Speaking pulses rings of light out from the middle
  tone += uSpeak * (0.12 + 0.4 * uLevel) * pow(0.5 + 0.5 * sin(rs * 10.0 - uWave * TAU), 4.0);
  tone += uListen * 0.25 * uLevel;
  tone = clamp(tone * (0.9 + 0.3 * uLevel) + 0.05, 0.0, 1.0);
  tone *= mix(1.0, fade, uCreate);

  // Four colours, picked per pixel by the dither threshold
  float level = clamp(floor(tone * 3.0 + bayer4(g)) / 3.0, 0.0, 1.0);
  vec3 col = orbRamp(level);
  gl_FragColor = vec4(col * on, on);
}
`;

export function OrbDither({ state = "idle", level, size = 120, colors, className }: OrbDitherProps) {
  const m = useMotion();
  const reduce = m.reduce;
  const sim = useRef({
    clock: 0,
    time: STILL.time,
    wave: STILL.wave,
    speed: SPEED[state],
    idle: Number(state === "idle"),
    listen: Number(state === "listening"),
    think: Number(state === "thinking"),
    speak: Number(state === "speaking"),
    search: Number(state === "searching"),
    create: Number(state === "creating"),
    build: 0,
    spin: 0,
  });

  // The emphasis spring decides how organic the pulse feels
  const rawLevel = useMotionValue(0);
  const { visualDuration, bounce } = m.spec.spring.emphasis;
  const smoothLevel = useSpring(rawLevel, { visualDuration: visualDuration * 0.5 * m.scale, bounce });

  const { ref, ready, invalidate } = useShader({
    fragment: FRAGMENT,
    transparent: true,
    colors: orbColors(colors, COLORS),
    uniforms: ({ delta }) => {
      const s = sim.current;
      const idle = Number(state === "idle");
      const listen = Number(state === "listening");
      const think = Number(state === "thinking");
      const speak = Number(state === "speaking");
      const search = Number(state === "searching");
      const create = Number(state === "creating");

      if (reduce) {
        // One still frame that still says which state it is in
        return { uT: STILL.time, uWave: STILL.wave, uLevel: level ?? 0.3, uIdle: idle, uListen: listen, uThink: think, uSpeak: speak, uSearch: search, uCreate: create, uBuild: STILL.build, uSpin: STILL.spin };
      }

      // State weights ease toward the new state, so layers crossfade instead of cutting
      const dt = delta / m.scale;
      const ease = 1 - Math.exp(-dt * 2.5);
      s.clock += dt;
      s.speed += (SPEED[state] - s.speed) * ease;
      s.idle += (idle - s.idle) * ease;
      s.listen += (listen - s.listen) * ease;
      s.think += (think - s.think) * ease;
      s.speak += (speak - s.speak) * ease;
      // Creating starts its build from nothing when it comes in from another state
      if (create && s.create < 0.02) s.build = 0;
      s.search += (search - s.search) * ease;
      s.create += (create - s.create) * ease;
      s.build += (create * dt) / BUILD_CYCLE;
      s.spin += s.think * dt;
      s.time += s.speed * dt;

      const lvl = Math.max(0, smoothLevel.get());
      // A signed travel phase: reversing direction slows, stops and turns, never jumps
      s.wave += (s.speak * (0.25 + 0.5 * lvl) - s.listen * (0.15 + 0.5 * lvl) + s.idle * 0.04) * dt;

      const ms = s.clock * 1000;
      const wobble = Math.abs(Math.sin(ms / 140) * Math.sin(ms / 53 + 1));
      const breathing = 0.08 * (0.5 + 0.5 * Math.sin(ms / 900));
      rawLevel.set(level ?? (state === "speaking" ? 0.2 + 0.8 * wobble : state === "listening" ? 0.1 + 0.35 * wobble : breathing));

      return { uT: s.time, uWave: s.wave, uLevel: lvl, uIdle: s.idle, uListen: s.listen, uThink: s.think, uSpeak: s.speak, uSearch: s.search, uCreate: s.create, uBuild: s.build, uSpin: s.spin };
    },
    animate: () => !reduce,
  });

  // Restart the loop when reduced motion turns off; with it on, repaint the still frame
  useEffect(() => {
    invalidate();
  }, [reduce, state, level, invalidate]);

  return (
    <div
      role="img"
      aria-label={`Voice assistant ${state}`}
      className={cn("am-orb", className)}
      style={{ width: size, height: size }}
    >
      {/* Static fallback until (or unless) WebGL paints: a flat disc */}
      <div
        aria-hidden
        className={cn("am-orb__still am-orb__still--7", ready && "is-ready")}
        style={{ background: "var(--orb-orb-1)" }}
      />
      <div ref={ref} aria-hidden className="am-orb__canvas" />
    </div>
  );
}
