export function Mark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x="14.2" y="8" width="3.6" height="16" rx="1.8" fill="currentColor" />
    </svg>
  );
}
