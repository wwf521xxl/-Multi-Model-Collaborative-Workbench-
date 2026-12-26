import { redirect } from 'next/navigation';
import { LockKeyhole, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AccessForm } from '@/components/access-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { accessGateState } from '@/lib/access';

export const dynamic = 'force-dynamic';

export default function AccessPage() {
  const gate = accessGateState();
  if (gate === 'disabled') {
    redirect('/');
  }

  if (gate === 'misconfigured') {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-2xl items-center px-5 py-14">
        <Card className="w-full">
          <CardHeader>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-danger-border bg-danger-soft text-danger">
                <ShieldAlert className="h-4 w-4" />
              </span>
              <div>
                <Badge variant="rose">access gate</Badge>
                <CardTitle className="mt-2 text-xl">访问控制未配置</CardTitle>
                <CardDescription className="mt-2 text-sm">
                  当前为生产环境，但服务端没有配置演示访问口令。为避免未授权访问，页面与 API
                  已全部拒绝。
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3.5 py-3 text-xs leading-relaxed text-danger">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                请在部署环境设置非空的
                <code className="mx-1 rounded bg-card px-1 py-0.5 font-mono">DEMO_ACCESS_CODE</code>
                后重启服务；本地开发环境不设置该变量时仍可直接访问。
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl items-center px-5 py-14">
      <Card className="w-full">
        <CardHeader>
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-warning-border bg-warning-soft text-warning">
              <LockKeyhole className="h-4 w-4" />
            </span>
            <div>
              <Badge variant="amber">access gate</Badge>
              <CardTitle className="mt-2 text-xl">进入协同调度台</CardTitle>
              <CardDescription className="mt-2 text-sm">
                当前演示环境已启用访问控制。输入验收口令后，页面与模型运行接口会写入 12 小时有效的授权 Cookie。
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 pt-5">
          <AccessForm />
          <div className="flex items-start gap-2 rounded-xl border border-success-border bg-success-soft px-3.5 py-3 text-xs leading-relaxed text-success">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              口令由项目维护者提供；不在公开仓库、日志或截图中出现。若口令失效，请联系维护者更新
              <code className="mx-1 rounded bg-card px-1 py-0.5 font-mono">DEMO_ACCESS_CODE</code>
              后重启服务。
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
