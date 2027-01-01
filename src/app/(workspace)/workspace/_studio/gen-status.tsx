'use client';

// Generation status for the study tools: the beUI Loader (Bayer dither) beside
// the beUI AgentProgress glyph and running timer. No sample data is invented;
// the label names the work the page is actually doing.
import { Loader } from './loader';
import { AgentProgress } from './motion-bits';

export function GenStatus({ label, dither = true, className }: { label: string; dither?: boolean; className?: string }) {
  return (
    <div className={className ? `am-gen-row ${className}` : 'am-gen-row'}>
      {dither ? <Loader variant="dither" size={20} label={label} /> : null}
      <AgentProgress label={label} />
    </div>
  );
}
