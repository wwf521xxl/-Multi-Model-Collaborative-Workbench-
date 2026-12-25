'use client';
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Monitor, Moon, Sun } from 'lucide-react';

const ORDER = ['light', 'dark', 'system'] as const;
type ThemeChoice = (typeof ORDER)[number];

const LABELS: Record<ThemeChoice, string> = {
  light: '浅色',
  dark: '深色',
  system: '跟随系统',
};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const current: ThemeChoice = mounted && ORDER.includes(theme as ThemeChoice) ? (theme as ThemeChoice) : 'light';
  const Icon = current === 'dark' ? Moon : current === 'system' ? Monitor : Sun;
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`切换主题，当前${LABELS[current]}，点击切换到${LABELS[next]}`}
      title={`切换主题：${LABELS[current]} → ${LABELS[next]}`}
      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-muted text-muted-foreground transition hover:border-border-strong hover:bg-surface-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/50"
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}
