'use client';

import { GitMerge, Route, Target, Zap, type LucideIcon } from 'lucide-react';
import { ACCENT_CLASSES, MODE_META } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Mode } from '@/lib/types';

const icons: Record<Mode, LucideIcon> = {
  route: Route,
  hedge: Zap,
  fuse: GitMerge,
  single: Target,
};

export function ModeSelector({
  mode,
  onChange,
  disabled = false,
}: {
  mode: Mode;
  onChange: (mode: Mode) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(Object.keys(MODE_META) as Mode[]).map((item) => {
        const meta = MODE_META[item];
        const accent = ACCENT_CLASSES[meta.accent];
        const Icon = icons[item];
        const active = mode === item;
        return (
          <button
            key={item}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(item)}
            className={cn(
              'group relative overflow-hidden rounded-xl border px-3 py-2.5 text-left transition duration-200 disabled:cursor-not-allowed disabled:opacity-60',
              active
                ? cn('bg-surface-muted/60 ring-1', accent.border, accent.ring)
                : 'border-border bg-surface-muted/60 hover:border-border-strong hover:bg-surface-muted',
            )}
          >
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'grid h-6 w-6 place-items-center rounded-md border',
                  active
                    ? cn(accent.border, accent.bg, accent.text)
                    : 'border-border bg-surface-muted/60 text-muted-foreground',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-foreground">{meta.label}</span>
                  {active && <span className={cn('h-1 w-1 rounded-full', accent.dot)} />}
                </div>
                <div className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground/80">
                  {meta.short}
                </div>
              </div>
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">{meta.description}</p>
          </button>
        );
      })}
    </div>
  );
}
