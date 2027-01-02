// orbui.dev/components/orb-nebula — MIT, © 2026 OrbUI. Source: https://orbui.dev/r/orb-nebula.json
"use client";

import { useMotionValue, useSpring } from "motion/react";
import { useEffect, useRef } from "react";
import { useMotion } from "../../lib/orbui/motion";
import { cn } from "../../lib/orbui/cn";
import { ORB_COLOR, orbColors, useShader, type OrbColors } from "../../lib/orbui/webgl";

export type OrbNebulaState = "idle" | "listening" | "thinking" | "searching" | "creating" | "speaking";

export type OrbNebulaProps = {
  /**
   * What the assistant is doing. Each state is its own motion: "idle" (Ready) rests, "listening" draws in with the
   * voice, "thinking" loops slowly inside, "searching" scans, "creating" builds, holds and resets, and "speaking"
   * pushes out with the voice. Changes blend, never cut. Defaults to "idle".
   */
  state?: OrbNebulaState;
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
const SPEED: Record<OrbNebulaState, number> = {
  idle: 0.5,
  listening: 0.7,
  thinking: 1.15,
  searching: 1.4,
  creating: 0.8,
  speaking: 1,
};

/** Seconds per build, hold and reset while creating. */
const BUILD_CYCLE = 4.2;

/** The frame shown under reduced motion. */
const STILL = { time: 6.1, wave: 0.4, build: 0.42, spin: 1.2 };

/** The built-in palette: a deep base, then three bright hues. */
const COLORS: OrbColors = { dark: ["#12051f", "#b44dff", "#ff5fa2", "#5f7bff"], light: ["#1c0a30", "#8f2ee0", "#e03a80", "#3a55e0"] };

/* A dark sphere with bright filaments turning inside it. The filaments are
   the ridges of a noise field that is warped by a second one, so they curl
   and braid instead of drifting as fog. Each state moves the field its own
   way. Idle, it turns gently. Listening draws the filaments in toward a
   brighter core, faster as the voice rises. Thinking winds and unwinds the
   field around the center in a slow loop. Searching gathers the light into
   one patch that roams the ball while the rest dims. Creating blooms the
   filaments out from the middle, the pattern growing as it spreads, holds
   it, then lets the ball go dark. Speaking pushes the filaments outward and
   thickens them with the voice. Greys come from the orb tokens, so it stays
   monochrome in both themes; the rim is a thin lighter edge, not a halo. */
const FRAGMENT = `
precision highp float;
${ORB_COLOR}
// The orb's colors for this pixel, set at the top of main()
vec3 cDark;
vec3 cMid;
vec3 cLight;
vec3 cInk;
uniform float uTime;
uniform vec2 uResolution;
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

// A crisp anti-aliased line of half-width w, at distance d from its center
float line(float d, float w, float px) {
  return 1.0 - smoothstep(w, w + px * 1.5, d);
}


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

void main() {
  // Hue runs around the sphere and out from its middle, and drifts slowly
  vec2 hp = (gl_FragCoord.xy * 2.0 - uResolution) / min(uResolution.x, uResolution.y);
  float ht = atan(hp.y, hp.x) / 6.2831853 + length(hp) * 0.5 + uTime * 0.02;
  cDark = uC0;
  cMid = orbHue(ht);
  cLight = mix(orbHue(ht + 0.33), vec3(1.0), 0.3);
  cInk = orbHue(ht + 0.15);
  float res = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy * 2.0 - uResolution) / res;
  float px = 2.0 / res;
  float R = 0.9 * (1.0 + 0.04 * uLevel * uSpeak);
  vec2 q = p / R;
  float rr = length(q);
  float disc = 1.0 - smoothstep(1.0 - px / R, 1.0 + px / R, rr);
  float z = sqrt(max(0.0, 1.0 - rr * rr));

  // Creating: how far the bloom has spread, and the fade as it resets
  float ph = fract(uBuild);
  float progress = clamp(ph / 0.55, 0.0, 1.0);
  float fade = 1.0 - smoothstep(0.8, 0.97, ph);

  // Looking into a ball: the middle is magnified, the edge compressed
  vec2 uv = q / (0.55 + 0.45 * z);
  // Creating: the pattern starts fine and grows as it spreads
  uv /= mix(1.0, 0.55 + 0.45 * progress, uCreate);
  // Wind the field around the center; thinking winds and unwinds it in a slow loop
  float wind = (1.2 * uIdle + 1.6 * uListen + (2.4 + 1.8 * sin(uSpin * 0.7)) * uThink + 1.0 * uSearch + 1.4 * uCreate + 1.4 * uSpeak) * (1.0 - rr) + uT * 0.25;
  float c = cos(wind);
  float s = sin(wind);
  uv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
  // Flow in or out along the radius
  uv -= uv / (rr + 0.25) * uWave * 0.35;

  vec2 w = uv * 2.2 + 1.4 * vec2(fbm(uv * 1.8 + uT * 0.12), fbm(uv * 1.8 - uT * 0.1 + 4.0));
  float ridge = 1.0 - abs(2.0 * fbm(w) - 1.0);
  float filament = pow(ridge, 5.0 - 2.5 * uLevel);
  float core = exp(-rr * rr * (5.0 - 2.5 * uLevel * (uSpeak + 0.5 * uListen) + 4.0 * uSearch));
  float e = clamp(filament * (0.35 + 0.9 * core + 0.5 * uLevel) + core * (0.12 + 0.45 * uLevel), 0.0, 1.0);

  // Searching: one patch of light roaming the ball, the rest dimmed
  vec2 spot = 0.5 * vec2(sin(uT * 1.6), sin(uT * 2.1 + 1.3));
  float lit = exp(-dot(q - spot, q - spot) * 7.0);
  e = mix(e, clamp(filament * (0.15 + 1.4 * lit) + lit * 0.12, 0.0, 1.0), uSearch);

  // Creating: only the bloomed middle is lit, with its newest filaments brightest at the front
  float front = progress * 1.1;
  float grown = (1.0 - smoothstep(front - 0.15, front, rr)) * fade;
  float edge = exp(-pow((rr - front + 0.06) / 0.08, 2.0)) * fade;
  e = mix(e, clamp(e * grown + filament * edge * 0.6, 0.0, 1.0), uCreate);

  vec3 col = mix(cDark * 0.35, cMid, smoothstep(0.0, 0.5, e));
  col = mix(col, cLight, smoothstep(0.45, 1.0, e));
  // A thin lighter edge where the ball turns away
  col += orbGloss(q, z, px / R, uTime);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * disc, disc);
}
`;

export function OrbNebula({ state = "idle", level, size = 120, colors, className }: OrbNebulaProps) {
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
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
    >
      {/* Static fallback until (or unless) WebGL paints: a flat disc */}
      <div
        aria-hidden
        className={cn("absolute inset-[5%] rounded-full transition-opacity duration-(--orb-motion-duration-slow) ease-orb-out", ready && "opacity-0")}
        style={{ background: "var(--orb-orb-1)" }}
      />
      <div ref={ref} aria-hidden className="absolute inset-0" />
    </div>
  );
}
