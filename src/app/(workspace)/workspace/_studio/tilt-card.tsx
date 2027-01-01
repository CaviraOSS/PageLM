'use client';

// beUI TiltCard (MIT, starc007/ui-components): pointer-following 3D tilt on a
// spring with a glare highlight that tracks the cursor. AMOLED conversion:
// class names resolved in styles/workspace/motion/studio.css, glare tint is
// the workspace ink instead of the theme foreground.
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn, SPRING_MOUSE, useHoverCapable } from './core';

export interface TiltCardProps {
  children: ReactNode;
  /** Tilt range edge to edge, in degrees, so each edge leans half of it. Default: 12 */
  max?: number;
  /** Shows a soft highlight that follows the pointer. Default: true */
  glare?: boolean;
  className?: string;
}

export function TiltCard({ children, max = 12, glare = true, className }: TiltCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const canHover = useHoverCapable();
  // Decorative cursor-follow: skip on touch (phantom hover) and reduced motion.
  const enabled = !reduce && canHover;
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const gx = useMotionValue(50);
  const gy = useMotionValue(50);

  const srx = useSpring(rx, SPRING_MOUSE);
  const sry = useSpring(ry, SPRING_MOUSE);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || !enabled) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    ry.set((px - 0.5) * max);
    rx.set((0.5 - py) * max);
    gx.set(px * 100);
    gy.set(py * 100);
  };

  const onLeave = () => {
    rx.set(0);
    ry.set(0);
  };

  const transform = useMotionTemplate`perspective(1000px) rotateX(${srx}deg) rotateY(${sry}deg)`;
  const glareBg = useMotionTemplate`radial-gradient(circle at ${gx}% ${gy}%, var(--ink, #f2f2f1), transparent 50%)`;

  return (
    <motion.div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={{ transform, transformStyle: 'preserve-3d' }}
      className={cn('am-tilt', className)}
    >
      {children}
      {glare && enabled ? (
        <motion.div aria-hidden style={{ background: glareBg }} className="am-tilt__glare" />
      ) : null}
    </motion.div>
  );
}
