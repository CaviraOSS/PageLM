export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`lm-wordmark ${className}`.trim()}>
      <span>PageLM</span>
    </span>
  );
}

export default Wordmark;
