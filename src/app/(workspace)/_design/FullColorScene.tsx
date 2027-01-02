'use client';

import ColorDither from './ColorDither';
import type { ColorSceneId } from './art';
import './full-color.css';

export type FullColorSceneProps = {
  scene: ColorSceneId;
  customSrc?: string | null;
  /** Dither strength 0–100. */
  strength?: number;
  drift?: boolean;
  motion?: boolean;
  lite?: boolean;
  thumb?: boolean;
  full?: boolean;
  quiet?: boolean;
  className?: string;
};

/**
 * Full Color background — a full-spectrum colour dither of the painted scene
 * (or a user's custom image) onto AMOLED black. Every colour from the artwork
 * survives as an ordered dither dot; unlike Color Dither there is no scene
 * palette or ink restriction, and unlike a plain photo it is entirely dithered.
 */
export default function FullColorScene({
  scene,
  customSrc = null,
  strength = 82,
  drift = true,
  motion = true,
  lite = false,
  thumb = false,
  full = false,
  quiet = false,
  className = '',
}: FullColorSceneProps) {
  return (
    <div
      className={`lm-fc${thumb ? ' lm-fc--thumb' : ''}${quiet ? ' lm-fc--quiet' : ''}${full ? ' lm-fc--full' : ''} ${className}`.trim()}
      data-finish="full-color"
      data-scene={customSrc ? 'custom' : scene}
      aria-hidden="true"
    >
      <ColorDither
        scene={scene}
        customSrc={customSrc}
        strength={strength}
        drift={drift}
        motion={motion}
        lite={lite}
        thumb={thumb}
        full={full}
        quiet={quiet}
        vivid
      />
    </div>
  );
}
