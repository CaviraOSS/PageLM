"use client";

import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useEffect, useRef } from "react";
import { useMotion } from "./lib/motion";
import { cn } from "./lib/cn";
import { ORB_COLOR, orbColors, useShader, type OrbColors } from "./lib/webgl";

export type VoiceOrbState = "idle" | "listening" | "thinking" | "searching" | "creating" | "speaking";

export type VoiceOrbProps = {
  /**
   * What the assistant is doing. Each state moves the silver reflections its own way,
   * and changes blend: idle (Ready) lets them drift; listening turns them into rings
   * that slide in to the centre; thinking winds them into two slowly turning spiral
   * arms; searching gathers them into one hot spot that roams the surface; creating
   * winds lines on from the bottom up, holds, then melts them back; speaking pushes
   * wide wavefronts out from the centre with the voice.
   * @default "idle"
   */
  state?: VoiceOrbState;
  /** Live audio level from 0 to 1. Omit it to use a simulated level. */
  level?: number;
  /** Diameter in px, or any CSS length such as "100%". */
  size?: number | string;
  /**
   * Four colors: a deep base, then three bright hues the orb runs through. Pass a set for each
   * theme ({ light, dark }) to tune it for light surfaces. Leave it out for the built-in palette.
   */
  colors?: OrbColors;
  className?: string;
};

// How fast the liquid surface flows, per state
const flow: Record<VoiceOrbState, number> = {
  idle: 0.25,
  listening: 0.45,
  thinking: 0.5,
  searching: 0.9,
  creating: 0.35,
  speaking: 0.9,
};

/** Seconds for one creating cycle: wind on, hold, melt. */
const BUILD = 4.6;

/** The frame shown under reduced motion. */
const STILL = { flow: 7, clock: 2, rings: 0.3, spin: 1, build: 0.3 };

/** The built-in palette: a deep base, then three bright hues. */
const COLORS: OrbColors = { dark: ["#04121f", "#19e3b1", "#3a7bff", "#c64bff"], light: ["#0b1530", "#0aa884", "#2756e6", "#9a2fe0"] };

/* A dark liquid-metal sphere: a warped noise field on the surface,
   silver reflections along its ridges, a fresnel rim and one soft
   key light. Colors come from the --orb-* tokens. Each state reads
   the same field into its own reflection pattern and they crossfade
   by weight: drifting ribbons (idle), rings sliding inward (listening),
   two spiral arms (thinking), a roaming hot spot that drags the key
   light with it (searching), latitude lines winding on from the bottom
   (creating) and wide wavefronts travelling out (speaking). */
const FRAGMENT = `
precision highp float;
${ORB_COLOR}
// The orb's colors for this pixel, set at the top of main()
vec3 cDark;
vec3 cMid;
vec3 cLight;
vec3 cInk;
uniform float uTime;
varying vec2 vUv;
uniform float uFlow;
uniform float uClock;
uniform float uLevel;
uniform float uIdle;
uniform float uListen;
uniform float uThink;
uniform float uSearch;
uniform float uCreate;
uniform float uSpeak;
uniform float uIn;
uniform float uOut;
uniform float uSpin;
uniform float uBuild;
uniform vec2 uResolution;

const float TAU = 6.2831853;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.4);
    a *= 0.5;
  }
  return v;
}

void main() {
  // Hue runs around the sphere and out from its middle, and drifts slowly
  vec2 hp = (gl_FragCoord.xy * 2.0 - uResolution) / min(uResolution.x, uResolution.y);
  float ht = atan(hp.y, hp.x) / 6.2831853 + length(hp) * 0.5 + uTime * 0.02;
  cDark = uC0;
  cMid = orbHue(ht);
  cLight = mix(orbHue(ht + 0.33), vec3(1.0), 0.3);
  cInk = orbHue(ht + 0.15);
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  // Two device pixels of edge softening at any size
  float alpha = smoothstep(1.0, 1.0 - 4.0 / uResolution.x, r);
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }

  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
  float a = atan(p.y, p.x);

  // Flowing surface: low-frequency warp, louder audio bends it harder
  vec3 q = n * 0.9 + vec3(0.0, 0.0, uFlow * 0.3);
  vec3 warp = vec3(fbm(q + uFlow * 0.15), fbm(q + 4.3), fbm(q - uFlow * 0.12));
  float field = fbm(q + warp * (0.9 + uLevel * 1.8));

  // Idle: two thin silver ribbons that slide over the surface
  float ribIdle = pow(0.5 + 0.5 * sin(field * 9.0 + uFlow * 0.6), 18.0) + 0.45 * pow(0.5 + 0.5 * sin(field * 5.0 - uFlow * 0.4 + 2.0), 30.0);

  // Listening: rings that slide in from the rim and vanish at the centre
  float ribListen = pow(0.5 + 0.5 * sin(field * 2.5 + r * 16.0 + uIn * TAU), 12.0) * smoothstep(0.05, 0.6, r);

  // Thinking: two spiral arms folding slowly round the centre
  float ribThink = pow(0.5 + 0.5 * sin(2.0 * a + r * 7.0 - uSpin + field * 3.0), 10.0);

  // Searching: the reflections gather into one hot spot that roams the surface
  vec2 seek = vec2(0.5 * sin(uClock * 1.3), 0.42 * sin(uClock * 0.9 + 1.2));
  vec2 ds = p - seek;
  // and sends a quick ring out around itself, like a ping
  float ping = fract(uClock * 1.4);
  float pingRing = exp(-pow((length(ds) - ping * 0.4) * 28.0, 2.0)) * (1.0 - ping);
  float ribSearch = 1.3 * exp(-dot(ds, ds) * 16.0) + 0.7 * pingRing + 0.12 * ribIdle;

  // Creating: lines wind on from the bottom up, hold, then melt back into the liquid
  float lines = pow(0.5 + 0.5 * sin(n.y * 26.0 + field * 0.8), 10.0);
  float front = mix(-1.15, 1.15, smoothstep(0.0, 0.5, uBuild));
  float melt = smoothstep(0.72, 0.92, uBuild);
  float wound = (1.0 - smoothstep(front - 0.05, front + 0.05, n.y)) * (1.0 - melt);
  float edge = exp(-pow((n.y - front) * 12.0, 2.0)) * (1.0 - smoothstep(0.44, 0.5, uBuild));
  float ribCreate = mix(ribIdle * 0.35, lines, wound) + edge;

  // Speaking: wide bright wavefronts pushed out from the centre with the voice
  float ribSpeak = pow(0.5 + 0.5 * sin(field * 1.5 + r * 8.0 - uOut * TAU), 4.0) * (0.55 + 0.8 * uLevel);

  float ribbon = ribIdle * uIdle + ribListen * uListen + ribThink * uThink + ribSearch * uSearch + ribCreate * uCreate + ribSpeak * uSpeak;

  // The key light follows the hot spot while searching
  vec3 L = normalize(mix(vec3(-0.45, 0.6, 0.65), vec3(seek * 1.2, 0.55), uSearch));
  float diffuse = max(dot(n, L), 0.0);
  float key = pow(diffuse, 40.0);
  float fresnel = pow(1.0 - n.z, 3.0);

  // Mostly glossy black, lifted toward graphite where it faces the light
  // A dark tinted body; the ribbons glow in hues that follow the field, and the rim shifts
  // hue like a thin film as it turns away. Light adds up and is tone mapped.
  // Inside the glass: a warped cloud of coloured light, thickest toward the middle of the ball,
  // with brighter folds where the field gathers. The voice lifts the whole cloud.
  float cloud = smoothstep(0.2, 0.85, field);
  vec3 inner = orbHue(field * 1.6 + warp.x * 0.7 + uTime * 0.03) * (0.18 + 0.9 * cloud);
  inner += orbHue(field * 1.6 + 0.45 + warp.y * 0.6 + uTime * 0.03) * pow(cloud, 3.0) * 0.9;
  inner *= (0.45 + 0.7 * n.z) * (0.75 + 0.6 * uLevel);
  // The ribbons are the state, and burn brighter than the cloud
  vec3 glow = inner;
  glow += orbHue(field * 1.8 + n.y * 0.35 + uTime * 0.03 + 0.2) * clamp(ribbon * (0.55 + uLevel * 0.45), 0.0, 1.6) * (0.6 + 0.8 * diffuse) * 2.0;
  // The glass
  glow = orbVivid(glow, 1.3);
  glow += orbGloss(p, sqrt(max(0.0, 1.0 - r * r)), 2.0 / uResolution.x, uTime);
  vec3 lit = orbTone(glow * 0.95);
  vec3 col = cDark * 0.5 * (1.0 - lit) + lit;

  gl_FragColor = vec4(col * alpha, alpha);
}
`;

export function VoiceOrb({ state = "idle", level, size = 120, colors, className }: VoiceOrbProps) {
  const m = useMotion();
  const reduce = m.reduce;
  const rawLevel = useMotionValue(0);
  const sim = useRef({
    clock: STILL.clock,
    flow: STILL.flow,
    rin: STILL.rings,
    rout: STILL.rings,
    spin: STILL.spin,
    build: 0,
    speed: flow[state],
    idle: Number(state === "idle"),
    listen: Number(state === "listening"),
    think: Number(state === "thinking"),
    search: Number(state === "searching"),
    create: Number(state === "creating"),
    speak: Number(state === "speaking"),
  });

  // The emphasis spring decides how organic the pulse feels
  const { visualDuration, bounce } = m.spec.spring.emphasis;
  const smoothLevel = useSpring(rawLevel, { visualDuration: visualDuration * 0.5 * m.scale, bounce });
  const orbScale = useTransform(smoothLevel, [0, 1], [1, 1.08]);

  const { ref, ready, invalidate } = useShader({
    fragment: FRAGMENT,
    transparent: true,
    colors: orbColors(colors, COLORS),
    uniforms: ({ delta }) => {
      const s = sim.current;
      const idle = Number(state === "idle");
      const listen = Number(state === "listening");
      const think = Number(state === "thinking");
      const search = Number(state === "searching");
      const create = Number(state === "creating");
      const speak = Number(state === "speaking");

      if (reduce) {
        // One still frame that still says which state it is in
        return {
          uFlow: STILL.flow,
          uClock: STILL.clock,
          uIn: STILL.rings,
          uOut: STILL.rings,
          uSpin: STILL.spin,
          uBuild: STILL.build,
          uLevel: level ?? 0.15,
          uIdle: idle,
          uListen: listen,
          uThink: think,
          uSearch: search,
          uCreate: create,
          uSpeak: speak,
        };
      }

      // Ease the flow speed and state weights toward the target so state changes never jump
      const dt = delta / m.scale;
      const ease = 1 - Math.exp(-dt * 2.5);
      s.clock += dt;
      s.speed += (flow[state] - s.speed) * ease;
      // Creating starts from bare liquid each time it comes in
      if (create && s.create < 0.02) s.build = 0;
      s.idle += (idle - s.idle) * ease;
      s.listen += (listen - s.listen) * ease;
      s.think += (think - s.think) * ease;
      s.search += (search - s.search) * ease;
      s.create += (create - s.create) * ease;
      s.speak += (speak - s.speak) * ease;
      s.flow += s.speed * dt;
      s.build = (s.build + dt / BUILD) % 1;
      s.spin = (s.spin + 0.8 * dt) % (Math.PI * 2);

      const lvl = Math.max(0, smoothLevel.get());
      s.rin = (s.rin + (0.4 + 0.5 * lvl) * dt) % 1;
      s.rout = (s.rout + (0.4 + 0.8 * lvl) * dt) % 1;

      const ms = s.clock * 1000;
      const wobble = Math.abs(Math.sin(ms / 140) * Math.sin(ms / 53 + 1));
      const breathing = 0.08 * (0.5 + 0.5 * Math.sin(ms / 900));
      rawLevel.set(level ?? (state === "speaking" ? 0.2 + 0.8 * wobble : state === "listening" ? 0.1 + 0.35 * wobble : breathing));

      return {
        uFlow: s.flow,
        uClock: s.clock,
        uIn: s.rin,
        uOut: s.rout,
        uSpin: s.spin,
        uBuild: s.build,
        uLevel: lvl,
        uIdle: s.idle,
        uListen: s.listen,
        uThink: s.think,
        uSearch: s.search,
        uCreate: s.create,
        uSpeak: s.speak,
      };
    },
    animate: () => !reduce,
  });

  // Repaint the still frame (reduced motion) or restart the loop when inputs change
  useEffect(() => invalidate(), [reduce, state, level, invalidate]);

  return (
    <div
      role="img"
      aria-label={`Voice assistant ${state}`}
      className={cn("am-orb", className)}
      style={{ width: size, height: size }}
    >
      <motion.div className="am-orb__scale" style={{ scale: orbScale }}>
        {/* Static fallback until (or unless) WebGL paints */}
        <div
          aria-hidden
          className={cn("am-orb__still", ready && "is-ready")}
          style={{ background: "radial-gradient(circle at 34% 28%, var(--orb-orb-3), var(--orb-orb-1) 55%, var(--orb-orb-shade) 100%)" }}
        />
        <div ref={ref} className="am-orb__canvas" />
      </motion.div>
    </div>
  );
}
