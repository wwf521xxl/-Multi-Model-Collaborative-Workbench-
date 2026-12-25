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
    <div
      role="img"
      aria-label={`${label}柱状图，${data.length} 个方案对比；详细数值见数据表。`}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 6, right: 58, left: 4, bottom: 4 }}
        >
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--chart-grid)"
          horizontal={false}
        />
        <XAxis
          type="number"
          domain={yDomain}
          tickFormatter={(value) => (axisFormatter ? axisFormatter(Number(value)) : String(value))}
          tick={{ fill: 'var(--muted-foreground)', fontSize: 9 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={88}
          tick={{ fill: 'var(--foreground)', fontSize: 10 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          cursor={{ fill: 'var(--chart-grid)' }}
          contentStyle={{
            background: 'var(--popover)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            fontSize: 11,
            color: 'var(--popover-foreground)',
          }}
          labelStyle={{ color: 'var(--muted-foreground)' }}
          itemStyle={{ color: 'var(--popover-foreground)' }}
          formatter={(value) => [valueFormatter(Number(value)), label]}
        />
        <Bar dataKey={dataKey} radius={[0, 6, 6, 0]} isAnimationActive={false} barSize={18}>
          {data.map((entry) => (
            <Cell key={entry.variant} fill={VARIANT_COLORS[entry.variant] || 'var(--chart-route)'} />
          ))}
          <LabelList
            dataKey={dataKey}
            position="right"
            formatter={(value) => valueFormatter(Number(value))}
            fill="var(--muted-foreground)"
            fontSize={9}
          />
        </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
