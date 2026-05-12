'use client';

// A single isometric server cube — same style as the cluster's 6-cube view,
// rendered standalone for the focused-server state on the cluster page.

export default function SingleCubeIllustration({
  width = 280,
  online = true,
}: {
  width?: number;
  online?: boolean;
}) {
  const BOX_W = 140;
  const BOX_H = 140;
  const DEPTH = 56;
  const ISO_Y = 0.5;

  // Bay grid config — same as ClusterCubesIllustration
  const BAY_ROWS = 5;
  const BAY_COLS = 3;
  const PAD_X = 6;
  const PAD_TOP = 6;
  const PAD_BOTTOM = 22;
  const GAP_BX = 3;
  const GAP_BY = 3;
  const CELL_W = (BOX_W - PAD_X * 2 - (BAY_COLS - 1) * GAP_BX) / BAY_COLS;
  const CELL_H = (BOX_H - PAD_TOP - PAD_BOTTOM - (BAY_ROWS - 1) * GAP_BY) / BAY_ROWS;

  // SVG canvas size — room for the projected top + side faces + ground shadow
  const baseW = BOX_W + DEPTH + 40;
  const baseH = BOX_H + DEPTH + 40;

  // Translate everything so the cube sits cleanly within the canvas
  const tx = 20;
  const ty = 20 + DEPTH * ISO_Y;

  return (
    <svg
      viewBox={`0 0 ${baseW} ${baseH}`}
      width={width}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <defs>
        <linearGradient id="sc-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2A2F37" />
          <stop offset="100%" stopColor="#1F242C" />
        </linearGradient>
        <linearGradient id="sc-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#363B43" />
          <stop offset="100%" stopColor="#2A2F37" />
        </linearGradient>
        <linearGradient id="sc-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#14171D" />
          <stop offset="100%" stopColor="#1F242C" />
        </linearGradient>
        <linearGradient id="sc-bay" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0A0C10" />
          <stop offset="100%" stopColor="#0E1116" />
        </linearGradient>
        <linearGradient id="sc-module" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1F242C" />
          <stop offset="100%" stopColor="#171B22" />
        </linearGradient>
      </defs>

      {/* Ground shadow */}
      <ellipse
        cx={tx + BOX_W / 2 + DEPTH / 2}
        cy={ty + BOX_H + 8}
        rx={BOX_W * 0.6}
        ry={8}
        fill="black"
        opacity="0.12"
      />

      <g transform={`translate(${tx}, ${ty})`}>
        {/* Right side face */}
        <polygon
          points={`${BOX_W},0 ${BOX_W + DEPTH},${-DEPTH * ISO_Y} ${BOX_W + DEPTH},${BOX_H - DEPTH * ISO_Y} ${BOX_W},${BOX_H}`}
          fill="url(#sc-side)"
        />
        {/* Top face */}
        <polygon
          points={`0,0 ${DEPTH},${-DEPTH * ISO_Y} ${DEPTH + BOX_W},${-DEPTH * ISO_Y} ${BOX_W},0`}
          fill="url(#sc-top)"
        />
        {/* Subtle top vents */}
        <g opacity="0.35">
          {Array.from({ length: 5 }, (_, i) => {
            const t = (i + 1) / 6;
            return (
              <line
                key={i}
                x1={t * BOX_W}
                y1={0}
                x2={t * BOX_W + DEPTH}
                y2={-DEPTH * ISO_Y}
                stroke="#0F1218"
                strokeWidth={0.8}
              />
            );
          })}
        </g>

        {/* Front face */}
        <rect x={0} y={0} width={BOX_W} height={BOX_H} fill="url(#sc-front)" />
        <rect x={0} y={0} width={BOX_W} height={1} fill="#4A5058" opacity="0.6" />

        {/* Bay grid */}
        {Array.from({ length: BAY_ROWS }, (_, r) =>
          Array.from({ length: BAY_COLS }, (_, c) => {
            const x = PAD_X + c * (CELL_W + GAP_BX);
            const y = PAD_TOP + r * (CELL_H + GAP_BY);
            const litR = (r * 7 + c * 3) % 4;
            const showDot = litR === 0 || litR === 3;
            const dotColor =
              (r + c) % 3 === 0 ? '#3B82F6' : (r + c) % 3 === 1 ? '#22C55E' : '#FCD34D';
            return (
              <g key={`b-${r}-${c}`}>
                <rect x={x} y={y} width={CELL_W} height={CELL_H} fill="url(#sc-bay)" rx={0.6} />
                <rect
                  x={x + 1.5}
                  y={y + 1.5}
                  width={CELL_W - 3}
                  height={CELL_H - 3}
                  fill="url(#sc-module)"
                  rx={0.4}
                />
                <rect
                  x={x + 3}
                  y={y + CELL_H / 2 - 0.5}
                  width={CELL_W - 6}
                  height={1}
                  fill="#0E1116"
                />
                {showDot && (
                  <circle
                    cx={x + CELL_W - 3.5}
                    cy={y + CELL_H / 2}
                    r={0.9}
                    fill={dotColor}
                    opacity="0.9"
                  />
                )}
              </g>
            );
          }),
        )}

        {/* Amber LED — solid pill */}
        <rect
          x={BOX_W - 38}
          y={BOX_H - 12}
          width={28}
          height={6}
          rx={3}
          fill={online ? '#E89540' : '#2A2D33'}
        />
      </g>
    </svg>
  );
}
