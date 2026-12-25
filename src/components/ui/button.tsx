import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'subtle';
type Size = 'sm' | 'md' | 'lg' | 'icon';

const variantClasses: Record<Variant, string> = {
  primary:
    'border border-primary/20 bg-primary text-primary-foreground shadow-sm hover:bg-primary-hover active:bg-primary-hover/90',
  secondary:
    'border border-border bg-surface text-foreground hover:border-border-strong hover:bg-surface-muted',
  outline:
    'border border-border bg-transparent text-foreground hover:border-border-strong hover:bg-surface-muted',
  ghost: 'border border-transparent bg-transparent text-muted-foreground hover:bg-surface-muted hover:text-foreground',
  danger:
    'border border-danger-border bg-danger-soft text-danger hover:border-danger-border/80 hover:bg-danger-soft/70',
  subtle:
    'border border-border bg-surface-muted text-muted-foreground hover:border-border-strong hover:bg-surface-muted/70 hover:text-foreground',
};

const sizeClasses: Record<Size, string> = {
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-10 gap-2 px-4 text-sm',
  lg: 'h-12 gap-2.5 px-5 text-sm',
  icon: 'h-9 w-9 p-0',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex select-none items-center justify-center rounded-xl font-medium tracking-tight transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/50 disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  ),
);

Button.displayName = 'Button';
