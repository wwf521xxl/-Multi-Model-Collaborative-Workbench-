'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  FileText,
  FlaskConical,
  LayoutDashboard,
  ScrollText,
  SlidersHorizontal,
} from 'lucide-react';
import { LogoMark } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';

const links = [
  { href: '/', label: '工作台', icon: LayoutDashboard },
  { href: '/compare', label: '对比实验', icon: BarChart3 },
  { href: '/cases', label: '用例库', icon: FlaskConical },
  { href: '/logs', label: '调度日志', icon: ScrollText },
  { href: '/report', label: '对比报告', icon: FileText },
  { href: '/admin', label: '管理', icon: SlidersHorizontal },
];

function NavLinks({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  return (
    <nav
      className={cn(
        mobile
          ? 'flex items-center gap-1 overflow-x-auto px-5 py-2'
          : 'hidden items-center gap-1 lg:flex',
      )}
    >
      {links.map((link) => {
        const active =
          link.href === '/' ? pathname === '/' : pathname === link.href || pathname.startsWith(`${link.href}/`);
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition',
              active
                ? 'bg-primary/10 text-primary shadow-[inset_0_0_0_1px_var(--border)]'
                : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground',
            )}
          >
            <Icon className={cn('h-3.5 w-3.5', active ? 'text-primary' : 'text-muted-foreground')} />
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SiteNav() {
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5">
        <Link href="/" className="flex items-center gap-3">
          <LogoMark />
          <div className="leading-tight">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-sm font-semibold tracking-[0.16em] text-foreground">
                NEXUS
              </span>
              <span className="text-sm font-medium text-foreground">协同调度台</span>
            </div>
            <div className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.24em] text-muted-foreground">
              multi-model control room
            </div>
          </div>
        </Link>

        <NavLinks />

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <span className="hidden items-center gap-2 rounded-full border border-success-border bg-success-soft px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-success sm:inline-flex">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
            </span>
            live
          </span>
          <span className="rounded-full border border-border bg-surface-muted px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            0324
          </span>
        </div>
      </div>
      <div className="lg:hidden">
        <NavLinks mobile />
      </div>
    </header>
  );
}
