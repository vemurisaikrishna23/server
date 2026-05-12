'use client';

// Six isometric server cubes — pure SVG, modelled on the reference image.
// Layout: 2 staggered rows × 3 cubes. Each cube has:
//   - 3D top + front + right side faces (subtle gradients)
//   - 5×3 grid of horizontal "drive bay" rectangles on the front face
//   - A small orange LED bar at the bottom-right of the front
//   - Soft ground shadow

export default function ClusterCubesIllustration({
  width = 540,
  online = 6,
}: {
  width?: number;
  online?: number;
}) {
  // === Cube geometry ===
  const BOX_W = 140;
  const BOX_H = 140;        // roughly square front face (matches reference)
  const DEPTH = 56;
  const ISO_Y = 0.5;
  const GAP_X = 165;
  const GAP_Z = 110;

  const boxes = [
    { row: 1, col: 0 }, { row: 1, col: 1 }, { row: 1, col: 2 }, // back
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }, // front
  ];

  const project = (col: number, row: number) => ({
    x: col * GAP_X + (row === 0 ? GAP_X * 0.4 : 0),
    y: row === 0 ? GAP_Z * 0.6 : 0,
  });

  // Back rows first
  const drawOrder = boxes
    .map((b, i) => ({ ...b, i }))
    .sort((a, b) => (a.row !== b.row ? b.row - a.row : a.col - b.col));

  const baseW = 3 * GAP_X + GAP_X * 0.4 + BOX_W + 60;
  const baseH = GAP_Z * 0.6 + BOX_H + DEPTH + 60;

  // Bay grid config — matches the reference image: 5 rows × 3 columns of
  // wide drive-bay rectangles, with a small bottom strip reserved for the LED.
  const BAY_ROWS = 5;
  const BAY_COLS = 3;
  const PAD_X = 6;
  const PAD_TOP = 6;
  const PAD_BOTTOM = 22; // reserves bottom strip for LED
  const GAP_BX = 3;
  const GAP_BY = 3;
  const CELL_W = (BOX_W - PAD_X * 2 - (BAY_COLS - 1) * GAP_BX) / BAY_COLS;
  const CELL_H = (BOX_H - PAD_TOP - PAD_BOTTOM - (BAY_ROWS - 1) * GAP_BY) / BAY_ROWS;

  return (
    <svg
      viewBox={`0 0 ${baseW} ${baseH}`}
      width={width}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <defs>
        {/* Front face — dark charcoal, very subtle gradient */}
        <linearGradient id="cc-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#2A2F37" />
          <stop offset="100%" stopColor="#1F242C" />
        </linearGradient>
        {/* Top face — slightly lighter */}
        <linearGradient id="cc-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#363B43" />
          <stop offset="100%" stopColor="#2A2F37" />
        </linearGradient>
        {/* Right side face — darkest */}
        <linearGradient id="cc-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%"   stopColor="#14171D" />
          <stop offset="100%" stopColor="#1F242C" />
        </linearGradient>
        {/* Bay recess — pure dark */}
        <linearGradient id="cc-bay" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#0A0C10" />
          <stop offset="100%" stopColor="#0E1116" />
        </linearGradient>
        {/* Bay inner module */}
        <linearGradient id="cc-module" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#1F242C" />
          <stop offset="100%" stopColor="#171B22" />
        </linearGradient>
{/* Orange LED — solid amber, no gradient, no glow */}

        {/* Reusable cube — defined once, used 6 times */}
        <symbol id="cc-cube" overflow="visible">
          {/* Right side face */}
          <polygon
            points={`${BOX_W},0 ${BOX_W + DEPTH},${-DEPTH * ISO_Y} ${BOX_W + DEPTH},${BOX_H - DEPTH * ISO_Y} ${BOX_W},${BOX_H}`}
            fill="url(#cc-side)"
          />
          {/* Top face */}
          <polygon
            points={`0,0 ${DEPTH},${-DEPTH * ISO_Y} ${DEPTH + BOX_W},${-DEPTH * ISO_Y} ${BOX_W},0`}
            fill="url(#cc-top)"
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
          <rect x={0} y={0} width={BOX_W} height={BOX_H} fill="url(#cc-front)" />
          {/* Top edge highlight (catches the light) */}
          <rect x={0} y={0} width={BOX_W} height={1} fill="#4A5058" opacity="0.6" />

          {/* === Bay grid === */}
          {Array.from({ length: BAY_ROWS }, (_, r) =>
            Array.from({ length: BAY_COLS }, (_, c) => {
              const x = PAD_X + c * (CELL_W + GAP_BX);
              const y = PAD_TOP + r * (CELL_H + GAP_BY);
              // Deterministic blink pattern for tiny indicator dots
              const litR = (r * 7 + c * 3) % 4;
              const showDot = litR === 0 || litR === 3;
              const dotColor =
                (r + c) % 3 === 0 ? '#3B82F6' : (r + c) % 3 === 1 ? '#22C55E' : '#FCD34D';
              return (
                <g key={`b-${r}-${c}`}>
                  {/* Bay recess */}
                  <rect x={x} y={y} width={CELL_W} height={CELL_H} fill="url(#cc-bay)" rx={0.6} />
                  {/* Inner module (slightly smaller than the bay, gives the recessed look) */}
                  <rect
                    x={x + 1.5}
                    y={y + 1.5}
                    width={CELL_W - 3}
                    height={CELL_H - 3}
                    fill="url(#cc-module)"
                    rx={0.4}
                  />
                  {/* Horizontal detail line inside the module */}
                  <rect
                    x={x + 3}
                    y={y + CELL_H / 2 - 0.5}
                    width={CELL_W - 6}
                    height={1}
                    fill="#0E1116"
                  />
                  {/* Tiny indicator dot */}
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

          {/* Amber LED bar — solid, pill-shaped, no glow */}
          <rect
            x={BOX_W - 38}
            y={BOX_H - 12}
            width={28}
            height={6}
            rx={3}
            fill="#E89540"
          />
        </symbol>
      </defs>

      {/* Ground shadows */}
      <g>
        {drawOrder.map((b) => {
          const p = project(b.col, b.row);
          const frontY = p.y + DEPTH * ISO_Y;
          return (
            <ellipse
              key={`sh-${b.i}`}
              cx={p.x + BOX_W / 2 + DEPTH / 2}
              cy={frontY + BOX_H + 6}
              rx={BOX_W * 0.55}
              ry={6}
              fill="black"
              opacity="0.10"
            />
          );
        })}
      </g>

      {/* Cubes */}
      {drawOrder.map((b) => {
        const p = project(b.col, b.row);
        const frontY = p.y + DEPTH * ISO_Y;
        const isOnline = b.i < online;
        return (
          <g key={b.i} transform={`translate(${p.x}, ${frontY})`}>
            <use href="#cc-cube" />
            {!isOnline && (
              <rect
                x={BOX_W - 38}
                y={BOX_H - 12}
                width={28}
                height={6}
                rx={3}
                fill="#2A2D33"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
