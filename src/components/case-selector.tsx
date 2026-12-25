'use client';

import {
  FileText,
  Headphones,
  Megaphone,
  ShieldAlert,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { BusinessCase } from '@/lib/types';

const icons: Record<BusinessCase['icon'], LucideIcon> = {
  'megaphone': Megaphone,
  'file-text': FileText,
  'headphones': Headphones,
  'shield-alert': ShieldAlert,
  'sparkles': Sparkles,
};

export function CaseSelector({
  cases,
  selectedId,
  onChange,
  disabled = false,
}: {
  cases: BusinessCase[];
  selectedId: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const selected = cases.find((item) => item.id === selectedId);
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        {cases.map((item) => {
          const Icon = icons[item.icon] || Sparkles;
          const active = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChange(item.id)}
              className={cn(
                'group flex min-h-[58px] items-start gap-2 rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60',
                active
                  ? 'border-cyan-300/35 bg-cyan-300/[0.07] ring-1 ring-cyan-300/10'
                  : 'border-white/[0.06] bg-white/[0.015] hover:border-white/15 hover:bg-white/[0.035]',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border',
                  active
                    ? 'border-cyan-300/30 bg-cyan-300/10 text-cyan-200'
                    : 'border-white/[0.08] bg-white/[0.03] text-slate-500',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-xs font-medium text-slate-100">{item.shortName}</span>
                  {item.isBusinessCase && <Badge variant="slate">业务</Badge>}
                  {item.isDemo && <Badge variant="amber">演示</Badge>}
                  {item.id === 'custom' && <Badge variant="outline">自定义</Badge>}
                </span>
                <span className="mt-0.5 block truncate font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500">
                  {item.category}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {selected && (
        <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2">
          <p className="text-[11px] leading-relaxed text-slate-400">{selected.description}</p>
        </div>
      )}
    </div>
  );
}
