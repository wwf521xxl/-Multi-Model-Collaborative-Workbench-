import { cn } from '@/lib/utils';

type Variant = 'default' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'rose' | 'slate' | 'outline';

const variants: Record<Variant, string> = {
  default: 'border-white/10 bg-white/[0.06] text-slate-200',
  cyan: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200',
  emerald: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200',
  amber: 'border-amber-400/25 bg-amber-400/10 text-amber-200',
  violet: 'border-violet-400/25 bg-violet-400/10 text-violet-200',
  rose: 'border-rose-400/25 bg-rose-400/10 text-rose-200',
  slate: 'border-slate-400/15 bg-slate-400/10 text-slate-300',
  outline: 'border-white/15 bg-transparent text-slate-300',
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
