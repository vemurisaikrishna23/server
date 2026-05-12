'use client';

// Single dark cabinet packed with horizontal server bays, matching the new
// reference image. Each bay shows a row of internal components (RAM/CPU heat
// sinks rendered as colorful tiny tiles). The front-most/selected bay has the
// glowing orange LED bar at the bottom.

export default function ServerRackIllustration({
  width = 380,
  online = 6,
  highlightedIndex,
  total = 20,
}: {
  width?: number;
  online?: number;
  highlightedIndex?: number; // which bay glows orange (0-indexed). default: last online
  total?: number;            // total bays drawn — looks like a real rack with many slots
}) {
  const COLS = 4;
  const ROWS = 5;
  const TOTAL = ROWS * COLS; // 20
  const totalBays = Math.min(total, TOTAL);
  const highlight = highlightedIndex ?? Math.min(online, totalBays) - 1;

  // Cabinet dimensions in SVG units
  const CABINET_W = 360;
  const CABINET_H = 380;
  const PAD_X = 30;
  const PAD_TOP = 36;
  const PAD_BOTTOM = 40;
  const innerW = CABINET_W - PAD_X * 2;
  const innerH = CABINET_H - PAD_TOP - PAD_BOTTOM;
  const BAY_W = innerW / COLS - 3;
  const BAY_H = innerH / ROWS - 4;
  const BAY_GAP_X = 3;
  const BAY_GAP_Y = 4;

  // Slight isometric perspective
  const SKEW = 0;

  return (
    <svg
      viewBox={`0 0 ${CABINET_W + 40} ${CABINET_H + 60}`}
      width={width}
      className="drop-shadow-[0_30px_50px_rgba(0,0,0,0.18)]"
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <defs>
        <linearGradient id="cabFront" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2F343C" />
          <stop offset="100%" stopColor="#1B1F25" />
        </linearGradient>
        <linearGradient id="cabTop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3A4049" />
          <stop offset="100%" stopColor="#2A2F37" />
        </linearGradient>
        <linearGradient id="cabSide" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#0F1218" />
          <stop offset="100%" stopColor="#1B1F25" />
        </linearGradient>
        <linearGradient id="bayInner" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0A0C10" />
          <stop offset="100%" stopColor="#15181E" />
        </linearGradient>
        <radialGradient id="bayLed" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#FFC580" />
          <stop offset="55%" stopColor="#FF8C42" />
          <stop offset="100%" stopColor="#D45A12" />
        </radialGradient>
        <radialGradient id="bayLedGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#FFB477" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#FFB477" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g transform="translate(20, 10)">
        {/* Ground shadow */}
        <ellipse
          cx={CABINET_W / 2 + 14}
          cy={CABINET_H + 18}
          rx={CABINET_W * 0.55}
          ry={10}
          fill="black"
          opacity="0.12"
        />

        {/* Top face */}
        <polygon
          points={`0,0 ${CABINET_W},0 ${CABINET_W + 18},${-12} ${18},${-12}`}
          fill="url(#cabTop)"
        />
        {/* Right side face */}
        <polygon
          points={`${CABINET_W},0 ${CABINET_W + 18},${-12} ${CABINET_W + 18},${CABINET_H - 12} ${CABINET_W},${CABINET_H}`}
          fill="url(#cabSide)"
        />

        {/* Cabinet front */}
        <rect x={0} y={0} width={CABINET_W} height={CABINET_H} fill="url(#cabFront)" rx={6} />

        {/* Top vent strip */}
        <rect x={PAD_X} y={10} width={innerW} height={4} fill="#0A0C10" rx={1} />
        <g>
          {Array.from({ length: 24 }, (_, i) => (
            <rect
              key={i}
              x={PAD_X + 4 + i * ((innerW - 8) / 24)}
              y={11}
              width={(innerW - 8) / 24 - 1}
              height={2}
              fill="#2A2F37"
              opacity="0.5"
            />
          ))}
        </g>

        {/* Bays grid */}
        {Array.from({ length: totalBays }, (_, i) => {
          const col = i % COLS;
          const row = Math.floor(i / COLS);
          const x = PAD_X + col * (BAY_W + BAY_GAP_X);
          const y = PAD_TOP + row * (BAY_H + BAY_GAP_Y);
          const isHighlighted = i === highlight;
          const isOnline = i < online;

          // Internal component dots — a row of tiny colored squares per bay
          const dots = [];
          const dotCount = 8;
          const dotW = (BAY_W - 16) / dotCount;
          for (let d = 0; d < dotCount; d++) {
            const colorPool = isOnline
              ? ['#3B82F6', '#60A5FA', '#06B6D4', '#10B981', '#34D399', '#FCD34D', '#1F2937']
              : ['#1F2937', '#374151', '#1F2937', '#374151', '#1F2937', '#374151'];
            const color = colorPool[(i * 7 + d * 3) % colorPool.length];
            dots.push(
              <rect
                key={d}
                x={x + 8 + d * dotW}
                y={y + BAY_H / 2 - 5}
                width={dotW - 1.5}
                height={10}
                fill={color}
                opacity={isOnline ? 0.85 : 0.4}
                rx={1}
              />,
            );
          }

          return (
            <g key={i}>
              {/* Bay frame */}
              <rect
                x={x}
                y={y}
                width={BAY_W}
                height={BAY_H}
                fill="url(#bayInner)"
                rx={2}
                stroke={isHighlighted ? '#FF8C42' : '#0A0C10'}
                strokeWidth={isHighlighted ? 1.2 : 0.5}
              />
              {/* Component dots */}
              {dots}
              {/* Bottom LED */}
              {isHighlighted ? (
                <>
                  <rect
                    x={x + BAY_W - 26}
                    y={y + BAY_H - 7}
                    width={20}
                    height={3.5}
                    rx={1}
                    fill="url(#bayLed)"
                  />
                  <rect
                    x={x + BAY_W - 32}
                    y={y + BAY_H - 12}
                    width={32}
                    height={14}
                    fill="url(#bayLedGlow)"
                  />
                </>
              ) : (
                <rect
                  x={x + BAY_W - 26}
                  y={y + BAY_H - 7}
                  width={20}
                  height={3.5}
                  rx={1}
                  fill={isOnline ? '#22C55E' : '#404040'}
                  opacity={isOnline ? 0.6 : 0.7}
                />
              )}
            </g>
          );
        })}

        {/* Bottom plinth highlight */}
        <rect
          x={0}
          y={CABINET_H - 8}
          width={CABINET_W}
          height={8}
          fill="#0A0C10"
          opacity="0.7"
          rx={3}
        />
      </g>
    </svg>
  );
}
