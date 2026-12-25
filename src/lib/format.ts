import type {
  ComplianceAction,
  ComplianceCategory,
  CompliancePhaseResult,
  ComplianceSeverity,
  EngineAccent,
  FaultType,
  Mode,
  TraceStepStatus,
} from './types';

export const MODE_META: Record<
  Mode,
  { label: string; short: string; description: string; accent: 'cyan' | 'violet' | 'emerald' | 'amber' }
> = {
  route: {
    label: '自动路由',
    short: 'Route',
    description: '按任务类型选主引擎，失败按链降级',
    accent: 'cyan',
  },
  hedge: {
    label: '竞速并行',
    short: 'Hedge',
    description: '两个模型同时作答，首个通过校验的结果胜出',
    accent: 'amber',
  },
  fuse: {
    label: '融合评审',
    short: 'Fuse',
    description: '多个模型同时作答，结构化合并或评审融合',
    accent: 'violet',
  },
  single: {
    label: '单模型基线',
    short: 'Baseline',
    description: '只调用一个模型，用于对照实验',
    accent: 'emerald',
  },
};

export type AccentKey = EngineAccent | 'rose';

export const ACCENT_CLASSES: Record<
  AccentKey,
  {
    border: string;
    bg: string;
    text: string;
    dot: string;
    ring: string;
    gradient: string;
    soft: string;
  }
> = {
  cyan: {
    border: 'border-info-border',
    bg: 'bg-info-soft',
    text: 'text-info',
    dot: 'bg-info',
    ring: 'ring-info/25',
    gradient: 'from-info to-primary',
    soft: 'from-info/10 to-transparent',
  },
  violet: {
    border: 'border-violet-border',
    bg: 'bg-violet-soft',
    text: 'text-violet',
    dot: 'bg-violet',
    ring: 'ring-violet/25',
    gradient: 'from-violet to-primary',
    soft: 'from-violet/10 to-transparent',
  },
  emerald: {
    border: 'border-success-border',
    bg: 'bg-success-soft',
    text: 'text-success',
    dot: 'bg-success',
    ring: 'ring-success/25',
    gradient: 'from-success to-primary',
    soft: 'from-success/10 to-transparent',
  },
  amber: {
    border: 'border-warning-border',
    bg: 'bg-warning-soft',
    text: 'text-warning',
    dot: 'bg-warning',
    ring: 'ring-warning/25',
    gradient: 'from-warning to-primary',
    soft: 'from-warning/10 to-transparent',
  },
  rose: {
    border: 'border-danger-border',
    bg: 'bg-danger-soft',
    text: 'text-danger',
    dot: 'bg-danger',
    ring: 'ring-danger/25',
    gradient: 'from-danger to-primary',
    soft: 'from-danger/10 to-transparent',
  },
};

export const VARIANT_LABELS: Record<string, string> = {
  single_pro: '单模型 Pro',
  single_flash: '单模型 Flash',
  route: '自动路由',
  hedge: '竞速并行',
  fuse: '融合评审',
};

export const VARIANT_COLORS: Record<string, string> = {
  single_pro: 'var(--chart-pro)',
  single_flash: 'var(--chart-flash)',
  route: 'var(--chart-route)',
  hedge: 'var(--chart-hedge)',
  fuse: 'var(--chart-fuse)',
};

export function variantLabel(id: string | undefined): string {
  return (id && VARIANT_LABELS[id]) || id || '—';
}

export const SCENARIO_LABELS: Record<string, string> = {
  normal: '正常场景',
  fault: '故障注入',
  tail: '尾延迟场景',
  compliance: '合规演练',
};

export const FAULT_LABELS: Record<FaultType, string> = {
  none: '无故障',
  timeout: '主引擎超时',
  rate_limit: '429 限流',
  server_error: '500 服务错误',
  invalid_key: '非法 Key',
  slow: '慢响应 2.5s',
};

export const FAULT_DESCRIPTIONS: Record<FaultType, string> = {
  none: '真实调用模型，不做注入',
  timeout: '1.5s 后返回注入超时，触发降级',
  rate_limit: '返回注入 429，触发重试/降级',
  server_error: '返回注入 500，触发重试/降级',
  invalid_key: '返回注入 401，立即切换',
  slow: '延迟 2.5s 后正常返回，用于尾延迟对比',
};

export function modeLabel(mode: Mode): string {
  return MODE_META[mode]?.label || mode;
}

export function engineAccentById(id: string | undefined): EngineAccent {
  switch (id) {
    case 'pro':
      return 'violet';
    case 'flash':
      return 'cyan';
    case 'qwen':
      return 'emerald';
    case 'glm':
      return 'amber';
    default:
      return 'cyan';
  }
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('zh-CN').format(value);
}

export function formatTokens(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

export function formatPercent(rate: number | null | undefined): string {
  if (rate === null || rate === undefined) return '—';
  return `${Math.round(rate * 100)}%`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'success':
      return '任务完成';
    case 'blocked':
      return '合规拦截';
    case 'failed':
      return '未通过';
    default:
      return status;
  }
}

export function traceStatusLabel(status: TraceStepStatus): string {
  switch (status) {
    case 'ok':
      return '成功';
    case 'running':
      return '执行中';
    case 'warn':
      return '注意';
    case 'error':
      return '失败';
    case 'blocked':
      return '拦截';
    case 'cancelled':
      return '已取消';
    default:
      return status;
  }
}

export function complianceCategoryLabel(category: ComplianceCategory): string {
  switch (category) {
    case 'AD_EXTREME':
      return '广告法极限词';
    case 'PROHIBITED':
      return '高危内容';
    case 'PII':
      return '个人信息';
    case 'PROMPT_INJECTION':
      return '提示词注入';
    default:
      return '自定义规则';
  }
}

export function complianceActionLabel(action: ComplianceAction): string {
  switch (action) {
    case 'block':
      return '拦截';
    case 'rewrite':
      return '改写';
    case 'mask':
      return '脱敏';
    case 'warn':
      return '提示';
    default:
      return action;
  }
}

export function complianceSeverityLabel(severity: ComplianceSeverity): string {
  switch (severity) {
    case 'high':
      return '高';
    case 'medium':
      return '中';
    case 'low':
      return '低';
    default:
      return severity;
  }
}

export function complianceStatusLabel(status: CompliancePhaseResult['status']): string {
  switch (status) {
    case 'pass':
      return '通过';
    case 'hit':
      return '命中（仅提示）';
    case 'rewritten':
      return '已改写';
    case 'masked':
      return '已脱敏';
    case 'blocked':
      return '已拦截';
    default:
      return status;
  }
}

export function roleLabel(role: string | undefined): string {
  switch (role) {
    case 'candidate':
      return '候选';
    case 'single':
      return '单模型';
    case 'integrator':
      return '融合';
    case 'repair':
      return '修复';
    default:
      return role || '模型';
  }
}

export function scoreTone(score: number): string {
  if (score >= 80) return 'text-success';
  if (score >= 60) return 'text-warning';
  return 'text-danger';
}
