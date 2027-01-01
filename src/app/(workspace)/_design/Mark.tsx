export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="lm-mark">
      <path
        d="M12 5.4C9.9 3.9 7.3 3.4 4 3.7v13.1c3.3-.3 5.9.2 8 1.7 2.1-1.5 4.7-2 8-1.7V3.7c-3.3-.3-5.9.2-8 1.7Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M12 5.4v13.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path
        d="M12 8.4c1.15.85 1.75 1.9 1.75 3.15 0 1.05-.7 1.75-1.75 2.2-1.05-.45-1.75-1.15-1.75-2.2 0-1.25.6-2.3 1.75-3.15Z"
        fill="var(--lm-ember, #e8a646)"
      />
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`lm-wordmark ${className}`.trim()}>
      <Mark size={19} />
      <span>PageLM</span>
    </span>
  );
}

export default Mark;
