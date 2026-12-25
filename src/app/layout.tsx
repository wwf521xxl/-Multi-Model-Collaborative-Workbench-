import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/site-nav';
import { ThemeProvider } from '@/components/theme-provider';
import { ThemedToaster } from '@/components/themed-toaster';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'NEXUS · 多模型协同调度台',
    template: '%s · NEXUS 多模型协同调度台',
  },
  description:
    '面向业务任务的多模型协同执行工作台：自动路由、竞速并行、融合评审、异常自动切换与内容合规过滤，一条时间线看清调度全过程。',
  keywords: ['多模型协同', '模型路由', '容灾切换', '内容合规', 'DeepSeek', '智能体编排'],
};

export const viewport: Viewport = {
  themeColor: '#f5f7fb',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
          storageKey="nexus-theme"
        >
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:border focus:border-info focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground"
          >
            跳到主要内容
          </a>
          <SiteNav />
          <main id="main-content" tabIndex={-1} className="min-h-[calc(100vh-8rem)]">
            {children}
          </main>
          <footer className="mt-16 border-t border-border">
            <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em]">
                <span className="h-1.5 w-1.5 rounded-full bg-info" />
                NEXUS / multi-model control room
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <Link href="/cases" className="transition hover:text-foreground">
                  业务用例
                </Link>
                <Link href="/logs" className="transition hover:text-foreground">
                  调度日志
                </Link>
                <Link href="/report" className="transition hover:text-foreground">
                  对比报告
                </Link>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  assignment 0324
                </span>
              </div>
            </div>
          </footer>
          <ThemedToaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
