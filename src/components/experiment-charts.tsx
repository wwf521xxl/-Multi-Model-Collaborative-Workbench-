'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { VARIANT_COLORS } from '@/lib/format';
import type { ExperimentAggregate } from '@/lib/types';

type MetricKey =
  | 'completionRate'
  | 'meanLatencyMs'
  | 'p50LatencyMs'
  | 'p95LatencyMs'
  | 'meanTokens'
  | 'meanScore';

export function MetricBarChart({
  data,
  dataKey,
  valueFormatter,
  axisFormatter,
  yDomain,
  label,
}: {
  data: ExperimentAggregate[];
  dataKey: MetricKey;
  valueFormatter: (value: number) => string;
  axisFormatter?: (value: number) => string;
  yDomain?: [number, number];
  label: string;
}) {
  const height = Math.max(190, data.length * 48 + 32);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 6, right: 58, left: 4, bottom: 4 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="rgba(148,163,184,0.1)"
          horizontal={false}
        />
        <XAxis
          type="number"
          domain={yDomain}
          tickFormatter={(value) => (axisFormatter ? axisFormatter(Number(value)) : String(value))}
          tick={{ fill: '#64748b', fontSize: 9 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={88}
          tick={{ fill: '#cbd5e1', fontSize: 10 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          cursor={{ fill: 'rgba(255,255,255,0.03)' }}
          contentStyle={{
            background: '#0a1422',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 12,
            fontSize: 11,
          }}
          labelStyle={{ color: '#94a3b8' }}
          itemStyle={{ color: '#e2e8f0' }}
          formatter={(value) => [valueFormatter(Number(value)), label]}
        />
        <Bar dataKey={dataKey} radius={[0, 6, 6, 0]} isAnimationActive={false} barSize={18}>
          {data.map((entry) => (
            <Cell key={entry.variant} fill={VARIANT_COLORS[entry.variant] || '#22d3ee'} />
          ))}
          <LabelList
            dataKey={dataKey}
            position="right"
            formatter={(value) => valueFormatter(Number(value))}
            fill="#94a3b8"
            fontSize={9}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
