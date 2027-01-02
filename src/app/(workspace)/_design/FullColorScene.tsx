'use client';

import { colorSceneById, type ColorSceneId } from './art';
import './full-color.css';

export type FullColorSceneProps = {
  scene: ColorSceneId;
  customSrc?: string | null;
  drift?: boolean;
  motion?: boolean;
  lite?: boolean;
  thumb?: boolean;
  full?: boolean;
  quiet?: boolean;
  className?: string;
};

/**
 * Full Color background — renders crisp full-color scenic artwork (or a user's
 * custom uploaded image) with ZERO ink/dither dot overlay, feathered cleanly
 * into AMOLED black with a restrained readability gradient/vignette.
 */
export default function FullColorScene({
  scene,
  customSrc = null,
  drift = true,
  motion = true,
  lite = false,
  thumb = false,
  full = false,
  quiet = false,
  className = '',
}: FullColorSceneProps) {
  const meta = colorSceneById[scene] ?? colorSceneById['amber-hollow'];
  const src = customSrc || meta.src;
  const objectPosition = customSrc ? '50% 45%' : meta.objectPosition;

  return (
    <div
      className={`lm-fc${thumb ? ' lm-fc--thumb' : ''}${quiet ? ' lm-fc--quiet' : ''}${full ? ' lm-fc--full' : ''}${drift && motion && !lite && !thumb && !full ? ' lm-fc--alive' : ''} ${className}`.trim()}
      data-finish="full-color"
      data-scene={customSrc ? 'custom' : scene}
      aria-hidden="true"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        draggable={false}
        className="lm-fc__img"
        style={{ objectPosition }}
      />
      <div className="lm-fc__vignette" />
    </div>
  );
}
