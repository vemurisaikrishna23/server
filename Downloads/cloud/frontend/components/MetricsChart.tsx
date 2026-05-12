'use client';

import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, Area, AreaChart,
} from 'recharts';
import type { MetricHistory } from '../hooks/useMetrics';

interface MetricsChartProps {
  history: MetricHistory;
  type: 'cpu' | 'memory' | 'network';
  title: string;
}

function formatTime(ts: number) {
  const d = new Date(ts);
  return `${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
}

export default function MetricsChart({ history, type, title }: MetricsChartProps) {
  const data = history.map((p) => {
    const base: Record<string, unknown> = { time: formatTime(p.timestamp) };
    if (type === 'cpu') {
      base['CPU'] = parseFloat(p.cpu?.toFixed(1) ?? '0');
    } else if (type === 'memory') {
      base['RAM %'] = p.memory?.percent ?? 0;
    } else if (type === 'network') {
      base['RX (KB)'] = Math.round((p.network?.rx ?? 0) / 1024);
      base['TX (KB)'] = Math.round((p.network?.tx ?? 0) / 1024);
    }
    return base;
  });

  const lines: { key: string; color: string; gradientId: string }[] =
    type === 'cpu'
      ? [{ key: 'CPU', color: '#FF8C42', gradientId: 'neonFillCpu' }]
      : type === 'memory'
      ? [{ key: 'RAM %', color: '#FF8C42', gradientId: 'neonFillMem' }]
      : [
          { key: 'RX (KB)', color: '#FF8C42', gradientId: 'neonFillRx' },
          { key: 'TX (KB)', color: '#D4540E', gradientId: 'neonFillTx' },
        ];

  const useArea = type !== 'network';

  return (
    <div className="bg-white rounded-3xl p-6 border border-zinc-200">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base text-zinc-700 font-medium">{title}</h3>
        <span className="text-xs text-orange-500 tabular-nums">live</span>
      </div>
      <ResponsiveContainer width="100%" height={180}>
        {useArea ? (
          <AreaChart data={data} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
            <defs>
              {lines.map((l) => (
                <linearGradient key={l.gradientId} id={l.gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={l.color} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={l.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid strokeDasharray="2 4" stroke="#E4E4E7" />
            <XAxis
              dataKey="time"
              tick={{ fill: '#71717A', fontSize: 10 }}
              interval="preserveStartEnd"
              stroke="#E4E4E7"
            />
            <YAxis
              tick={{ fill: '#71717A', fontSize: 10 }}
              domain={[0, 100]}
              stroke="#E4E4E7"
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid rgba(255, 140, 66, 0.3)',
                borderRadius: '12px',
                fontSize: '11px',
              }}
              labelStyle={{ color: '#F26B1C' }}
              itemStyle={{ color: '#18181B' }}
              cursor={{ stroke: '#FF8C42', strokeOpacity: 0.4, strokeWidth: 1 }}
            />
            {lines.map(({ key, color, gradientId }) => (
              <Area
                key={key}
                type="monotone"
                dataKey={key}
                stroke={color}
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        ) : (
          <LineChart data={data} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="2 4" stroke="#E4E4E7" />
            <XAxis
              dataKey="time"
              tick={{ fill: '#71717A', fontSize: 10 }}
              interval="preserveStartEnd"
              stroke="#E4E4E7"
            />
            <YAxis
              tick={{ fill: '#71717A', fontSize: 10 }}
              domain={['auto', 'auto']}
              stroke="#E4E4E7"
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid rgba(255, 140, 66, 0.3)',
                borderRadius: '12px',
                fontSize: '11px',
              }}
              labelStyle={{ color: '#F26B1C' }}
              itemStyle={{ color: '#18181B' }}
              cursor={{ stroke: '#FF8C42', strokeOpacity: 0.4, strokeWidth: 1 }}
            />
            {lines.length > 1 && (
              <Legend
                wrapperStyle={{
                  fontSize: '11px',
                  color: '#71717A',
                }}
              />
            )}
            {lines.map(({ key, color }) => (
              <Line
                key={key}
                type="monotone"
                dataKey={key}
                stroke={color}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
