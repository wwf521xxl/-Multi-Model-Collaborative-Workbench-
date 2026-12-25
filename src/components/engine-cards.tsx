import { CircleCheck, CircleSlash2, Cpu } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ACCENT_CLASSES } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { EnginePublic } from '@/lib/types';

export function EngineCards({
  engines,
  showUnconfigured = false,
  className,
}: {
  engines: EnginePublic[];
  showUnconfigured?: boolean;
  className?: string;
}) {
  const visible = showUnconfigured ? engines : engines.filter((engine) => engine.configured);
  if (visible.length === 0) {
    return (
      <div className="rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-xs text-warning">
        未检测到已配置的模型。请在 .env.local 中设置 DEEPSEEK_API_KEY、QWEN_API_KEY 或 ZHIPU_API_KEY。
      </div>
    );
  }
  return (
    <div className={cn('grid gap-2.5 sm:grid-cols-2', className)}>
      {visible.map((engine) => {
        const accent = ACCENT_CLASSES[engine.accent];
        return (
          <div
            key={engine.id}
            className={cn(
              'relative overflow-hidden rounded-xl border bg-surface-muted/60 p-3.5 transition',
              engine.configured ? accent.border : 'border-dashed border-border',
            )}
          >
            <div
              className={cn(
                'pointer-events-none absolute inset-x-0 -top-10 h-24 bg-gradient-to-b opacity-50 blur-2xl',
                accent.soft,
              )}
            />
            <div className="relative flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'grid h-8 w-8 shrink-0 place-items-center rounded-lg border',
                    accent.border,
                    accent.bg,
                    accent.text,
                  )}
                >
                  <Cpu className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-foreground">{engine.name}</div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                    {engine.model}
                  </div>
                </div>
              </div>
              <Badge variant={engine.configured ? 'emerald' : 'slate'}>
                {engine.configured ? (
                  <>
                    <CircleCheck className="h-3 w-3" /> 在线
                  </>
                ) : (
                  <>
                    <CircleSlash2 className="h-3 w-3" /> 未配置
                  </>
                )}
              </Badge>
            </div>
            <p className="relative mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
              {engine.description}
            </p>
            <div className="relative mt-2.5 flex flex-wrap items-center gap-1.5">
              <Badge variant="outline">{engine.badge}</Badge>
              {engine.capabilities.slice(0, 3).map((capability) => (
                <span
                  key={capability}
                  className="rounded-md border border-border bg-surface-muted/60 px-1.5 py-0.5 text-[9px] text-muted-foreground"
                >
                  {capability}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
