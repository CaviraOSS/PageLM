import { StudyGlyph } from '../workspace/_studio/tool-glyphs';

// Tiny shared states for the practice tools. Nothing clever, just stop every
// tool from reinventing the same "nothing here / still loading / progress bar"
// markup and drifting into inconsistent little shits.

const emptyAccents: Record<string, string> = {
  quiz: '#99d1ba',
  map: '#9daeea',
  card: '#c2b0ea',
  exam: '#e3ad87',
};

export function EmptyState({
  icon,
  title,
  description,
}: {
  icon: string;
  title: string;
  description: string;
}) {
  return (
    <div className="practice-empty">
      <StudyGlyph route={icon} accent={emptyAccents[icon] ?? '#9daeea'} />
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
    </div>
  );
}

export function LoadingState({
  label,
  rows = 3,
}: {
  label: string;
  rows?: number;
}) {
  return (
    <div className="practice-loading">
      <p role="status">{label}</p>
      {Array.from({ length: rows }, (_, index) => (
        <i key={index} aria-hidden="true" />
      ))}
    </div>
  );
}

export function PracticeProgress({
  completed,
  label,
}: {
  completed: boolean[];
  label: string;
}) {
  const done = completed.filter(Boolean).length;

  return (
    <div
      className="led-progress [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[height:9px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:7px] [&:where(*,#tw-sheet-style)_i]:[display:block] [&:where(*,#tw-sheet-style)_i]:[flex:none] [&:where(*,#tw-sheet-style)_i]:[height:7px] [&:where(*,#tw-sheet-style)_i]:[min-width:7px] [&:where(*,#tw-sheet-style)_i]:[border-radius:50%] [&:where(*,#tw-sheet-style)_i]:[background:#323232] [&:where(*,#tw-sheet-style)_i]:[border:1px_solid_#ffffff0f] [&:where(*,#tw-sheet-style)_i.lit]:[background:#dededb] [&:where(*,#tw-sheet-style)_i.lit]:[border-color:#dededb] [&:where(*,#tw-sheet-style)_i]:[width:7px] [&:where(*,#tw-sheet-style)_i]:[border-color:#ffffff16] [.practice-tile_&:where(*,#tw-sheet-amoled)]:[background:#ffffff30] [.practice-tile.secondary_&:where(*,#tw-sheet-amoled)]:[background:#ffffff12] [.practice-tile_&:where(*,#tw-sheet-amoled)_i.lit]:[background:currentColor] [&:where(*,#tw-sheet-amoled)]:[background:#1a1a1f] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled)]:[border-radius:99px] [&:where(*,#tw-sheet-amoled)_i.lit]:[background:#eef0ff]"
      role="progressbar"
      aria-label={label}
      aria-valuenow={done}
      aria-valuemin={0}
      aria-valuemax={completed.length}
    >
      {completed.map((isDone, index) => (
        <i
          key={index}
          className={isDone ? 'lit' : ''}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}
