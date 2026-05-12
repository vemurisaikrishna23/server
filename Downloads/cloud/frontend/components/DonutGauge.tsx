'use client';

// SVG donut gauge — used on the cluster page for CPU load + memory.
// percent: 0-100. The arc fills clockwise from the top.
export default function DonutGauge({
  percent,
  color = '#22C55E',
  trackColor = '#F4F4F0',
  size = 92,
  thickness = 11,
  label,
  sublabel,
}: {
  percent: number;
  color?: string;
  trackColor?: string;
  size?: number;
  thickness?: number;
  label: React.ReactNode;
  sublabel?: React.ReactNode;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          {/* Track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={trackColor}
            strokeWidth={thickness}
          />
          {/* Filled arc */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={thickness}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="text-base font-bold text-zinc-900 tabular-nums leading-none">{label}</div>
        </div>
      </div>
      {sublabel && (
        <div className="text-[10px] text-zinc-500 uppercase tracking-wider">{sublabel}</div>
      )}
    </div>
  );
}
