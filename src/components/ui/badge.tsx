import { cn } from '@/lib/utils';

type Variant = 'default' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'rose' | 'slate' | 'outline';

const variants: Record<Variant, string> = {
  default: 'border-border bg-surface-muted text-foreground',
  cyan: 'border-info-border bg-info-soft text-info',
  emerald: 'border-success-border bg-success-soft text-success',
  amber: 'border-warning-border bg-warning-soft text-warning',
  violet: 'border-violet-border bg-violet-soft text-violet',
  rose: 'border-danger-border bg-danger-soft text-danger',
  slate: 'border-border bg-surface-muted text-muted-foreground',
  outline: 'border-border bg-transparent text-muted-foreground',
};

export function Badge({
  className,
  variant = 'default',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: Variant }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em]',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
