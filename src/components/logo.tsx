import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-cyan-300/25 bg-cyan-300/10',
        className,
      )}
    >
      <div className="absolute h-4 w-4 -translate-x-1 -translate-y-0.5 rotate-45 rounded-[4px] border border-cyan-200/80" />
      <div className="absolute h-4 w-4 translate-x-1 translate-y-0.5 rotate-45 rounded-[4px] border border-violet-300/80" />
      <div className="absolute h-1.5 w-1.5 rounded-full bg-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.95)]" />
    </div>
  );
}
