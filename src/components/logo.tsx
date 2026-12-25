import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-info-border bg-info-soft',
        className,
      )}
    >
      <div className="absolute h-4 w-4 -translate-x-1 -translate-y-0.5 rotate-45 rounded-[4px] border border-info" />
      <div className="absolute h-4 w-4 translate-x-1 translate-y-0.5 rotate-45 rounded-[4px] border border-violet" />
      <div className="absolute h-1.5 w-1.5 rounded-full bg-info" />
    </div>
  );
}
