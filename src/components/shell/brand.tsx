export function BrandMark({ className = "size-7" }: { className?: string }) {
  // FirstLight mark (from the FirstLight AI brand icon).
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="#18140D" />
      <g stroke="#D4AF37" strokeWidth="14" fill="none" strokeLinecap="round">
        <line x1="116" y1="256" x2="396" y2="256" />
        <line x1="256" y1="116" x2="256" y2="396" />
        <rect x="186" y="186" width="140" height="140" transform="rotate(45 256 256)" />
      </g>
      <circle cx="256" cy="256" r="16" fill="#D4AF37" />
    </svg>
  );
}

export function BrandLockup() {
  return (
    <div className="flex items-center gap-2">
      <BrandMark />
      <div className="leading-tight">
        <div className="text-sm font-semibold tracking-tight">FirstLight</div>
        <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">Market Intelligence</div>
      </div>
    </div>
  );
}
