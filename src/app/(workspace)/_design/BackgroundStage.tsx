'use client';

import type { BackgroundFinish } from '../_components/background-mode';
import type { ColorSceneId, PlateId } from './art';
import Plate from './Plate';
import ColorDither from './ColorDither';
import FullColorScene from './FullColorScene';

export type BackgroundStageProps = {
  backdrop: BackgroundFinish;
  art: PlateId;
  colorScene: ColorSceneId;
  accentHex: string;
  intensity: number;
  ditherStrength: number;
  drift?: boolean;
  motion?: boolean;
  lite?: boolean;
  showPen?: boolean;
  quiet?: boolean;
  thumb?: boolean;
  full?: boolean;
  exact?: boolean;
  customSrc?: string | null;
  className?: string;
};

export default function BackgroundStage({
  backdrop,
  art,
  colorScene,
  accentHex,
  intensity,
  ditherStrength,
  drift = true,
  motion = true,
  lite = false,
  showPen = false,
  quiet = false,
  thumb = false,
  full = false,
  exact = false,
  customSrc = null,
  className = '',
}: BackgroundStageProps) {
  if (backdrop === 'full-color') {
    return (
      <FullColorScene
        scene={colorScene}
        customSrc={customSrc}
        strength={ditherStrength}
        drift={drift}
        motion={motion}
        lite={lite}
        thumb={thumb}
        full={full}
        quiet={quiet}
        className={className}
      />
    );
  }
  if (backdrop === 'color-dither') {
    return (
      <ColorDither
        scene={colorScene}
        customSrc={customSrc}
        strength={ditherStrength}
        drift={drift}
        motion={motion}
        lite={lite}
        thumb={thumb}
        full={full}
        quiet={quiet}
        className={className}
      />
    );
  }
  return (
    <Plate
      plate={art}
      finish={backdrop}
      accent={accentHex}
      intensity={intensity}
      motion={motion}
      lite={lite}
      thumb={thumb}
      quiet={quiet}
      exact={exact}
      showPen={showPen}
      customSrc={customSrc}
      className={className}
    />
  );
}
