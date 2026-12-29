import { Icon } from './Icon';

// Tiny shared states for the practice tools. Nothing clever, just stop every
// tool from reinventing the same "nothing here / still loading / progress bar"
// markup and drifting into inconsistent little shits.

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
      <Icon name={icon} size={22} />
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
      className="led-progress"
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
