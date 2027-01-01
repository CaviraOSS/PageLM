'use client';

import { workspace_asset_version } from '../_runtime/assets.generated';

/**
 * The tool pages (Flashcards, Planner, SmartNotes, Podcasts…) still draw from
 * the original workspace stylesheets. They are ~1.9 MB of CSS, so Lantern
 * surfaces only mount them when a legacy tool, a session answer or an overlay
 * that needs them is actually on screen.
 */
export const LEGACY_STYLES = [
  '/assets/workspace/fonts.css', '/assets/workspace/style.css', '/assets/workspace/amoled.css',
  '/assets/workspace/vendor/studio-ui.css', '/assets/workspace/refine.css',
  '/assets/workspace/areas/studio.css', '/assets/workspace/areas/notes-planner.css',
  '/assets/workspace/areas/smartnotes.css', '/assets/workspace/areas/practice.css',
  '/assets/workspace/areas/podcast.css', '/assets/workspace/areas/notes-react.css',
  '/assets/workspace/areas/study-tools.css', '/assets/workspace/areas/react.css',
] as const;

export default function LegacyStyles() {
  return (
    <>
      {LEGACY_STYLES.map(href => (
        <link key={href} rel="stylesheet" href={`${href}?v=${workspace_asset_version}`} />
      ))}
    </>
  );
}
