'use client';

import { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function AccessForm() {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code.trim() || pending) return;
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) {
        setError(data.message || '验证失败，请检查演示口令。');
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('next') || '/';
      const next = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
      window.location.assign(next);
    } catch {
      setError('验证请求失败，请稍后重试。');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <label htmlFor="demo-access-code" className="block text-xs font-medium text-foreground">
        演示口令
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="demo-access-code"
          type="password"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="输入验收方提供的演示口令"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          required
          aria-describedby={error ? 'access-error' : undefined}
        />
        <Button type="submit" className="shrink-0 sm:w-36" disabled={pending || !code.trim()}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
          {pending ? '验证中...' : '验证并进入'}
        </Button>
      </div>
      {error && (
        <p id="access-error" role="alert" className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
