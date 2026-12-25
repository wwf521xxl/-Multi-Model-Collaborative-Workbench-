import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Toaster } from 'sonner';
import { SiteNav } from '@/components/site-nav';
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
    <html lang="zh-CN">
      {/* 默认浅色主题；给 html 加 className="dark" 即可切回深色。 */}
      <body className="min-h-screen antialiased">
        <SiteNav />
        <main className="min-h-[calc(100vh-8rem)]">{children}</main>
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
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground/70">
                assignment 0324
              </span>
            </div>
          </div>
        </footer>
        <Toaster
          theme="light"
          position="bottom-right"
          toastOptions={{
            style: {
              background: 'var(--card)',
              border: '1px solid var(--border)',
              color: 'var(--foreground)',
            },
          }}
        />
      </body>
    </html>
  );
}
