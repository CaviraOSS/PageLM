'use client';

// Tabler Icons (MIT, @tabler/icons-react) mapped to every studio tool route and
// legacy icon name. These replace the hand-drawn monochrome glyphs on the studio
// hub, practice tiles and study-tool empty states. Tabler Icons is MIT licensed;
// no Wensity or beUI icon files are committed.

import {
  IconAtom,
  IconBooks,
  IconBrain,
  IconBrush,
  IconCalendarEvent,
  IconCards,
  IconChartInfographic,
  IconChartRadar,
  IconChecks,
  IconClipboardCheck,
  IconClipboardList,
  IconClockHour4,
  IconCode,
  IconCompass,
  IconCpu,
  IconFileReport,
  IconFlask,
  IconHeadphones,
  IconListCheck,
  IconMap2,
  IconMathFunction,
  IconMessageChatbot,
  IconMessages,
  IconMicrophone,
  IconMovie,
  IconNotebook,
  IconPresentation,
  IconSchool,
  IconScale,
  IconSitemap,
  IconUsersGroup,
  IconWriting,
} from '@tabler/icons-react';
import type { ComponentType } from 'react';

export type ToolGlyphIcon = ComponentType<{ size?: number | string; stroke?: number | string; 'aria-hidden'?: boolean }>;

export const toolGlyphs: Record<string, ToolGlyphIcon> = {
  // Studio routes
  notes: IconWriting,
  slides: IconPresentation,
  infographics: IconChartInfographic,
  whiteboard: IconBrush,
  report: IconFileReport,
  video: IconMovie,
  mindmap: IconSitemap,
  simulations: IconFlask,
  'math-lab': IconMathFunction,
  'code-lab': IconCode,
  'concept-atlas': IconMap2,
  companion: IconCompass,
  transcript: IconMicrophone,
  learning: IconChartRadar,
  exam: IconClipboardCheck,
  viva: IconMessageChatbot,
  'answer-evaluator': IconChecks,
  podcast: IconHeadphones,
  debate: IconScale,
  courses: IconSchool,
  assignments: IconClipboardList,
  collab: IconUsersGroup,
  planner: IconCalendarEvent,
  models: IconCpu,
  cards: IconCards,
  quiz: IconListCheck,
  // Legacy Icon names used by study-tool empty states and legacy callers
  card: IconCards,
  map: IconSitemap,
  quiz2: IconListCheck,
  clock: IconClockHour4,
  audio: IconHeadphones,
  learn: IconBrain,
  library: IconBooks,
  notes2: IconNotebook,
  atom: IconAtom,
  messages: IconMessages,
};

export function toolGlyph(route: string, fallback = 'notes'): ToolGlyphIcon {
  return toolGlyphs[route] ?? toolGlyphs[fallback] ?? IconNotebook;
}

/** Tabler glyph in a quiet hairline tile (no artwork behind it). */
export function StudyGlyph({ route }: { route: string; accent?: string }) {
  const Glyph = toolGlyph(route);
  return (
    <span className="st-empty-glyph" aria-hidden="true">
      <span className="st-empty-icon">
        <Glyph size={22} stroke={1.6} aria-hidden />
      </span>
    </span>
  );
}
