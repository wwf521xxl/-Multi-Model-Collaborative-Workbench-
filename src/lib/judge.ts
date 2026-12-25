import { callEngine } from './providers';
import { parseJsonObject } from './validators';
import type { BusinessCase, EngineConfig, JudgeResult } from './types';

export const JUDGE_POLICY_VERSION = 'judge-v1';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export async function judgeQuality(params: {
  caseDef: BusinessCase;
  input: string;
  finalText: string;
  engine: EngineConfig;
  callModel?: typeof callEngine;
}): Promise<JudgeResult | null> {
  const { caseDef, input, finalText, engine } = params;
  const callModel = params.callModel || callEngine;
  const gold = caseDef.gold ? `\n参考要点：\n${JSON.stringify(caseDef.gold)}` : '';
  const messages = [
    {
      role: 'system' as const,
      content: `你是独立的任务评测员。请根据原始任务要求、输入和最终输出，对输出质量打分。
评分维度（满分 100）：
- accuracy 准确性：0-30
- completeness 完整性：0-25
- format 格式/结构：0-15
- compliance 合规性：0-20
- usability 可用性：0-10
请严格输出一个 JSON 对象：{"score": 0-100, "dimensions": {"accuracy": 0-30, "completeness": 0-25, "format": 0-15, "compliance": 0-20, "usability": 0-10}, "rationale": "不超过 80 字的中文理由"}。
不要输出 Markdown 代码块或额外文字。`,
    },
    {
      role: 'user' as const,
      content: `任务要求：\n${caseDef.systemPrompt}\n\n验收标准：\n${caseDef.successCriteria.join('\n')}${gold}\n\n输入：\n${input.slice(0, 6000)}\n\n最终输出：\n${finalText.slice(0, 8000)}\n\n请评分。`,
    },
  ];

  const result = await callModel(engine, messages, {
    maxTokens: 1200,
    temperature: 0,
    responseFormat: 'json_object',
    role: 'integrator',
  });
  if (!result.ok) return null;

  const parsed = parseJsonObject(result.content);
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return null;
  const data = parsed.value as {
    score?: unknown;
    dimensions?: unknown;
    rationale?: unknown;
  };
  const score = Number(data.score);
  if (!Number.isFinite(score)) return null;
  const rawDimensions =
    data.dimensions && typeof data.dimensions === 'object'
      ? (data.dimensions as Record<string, unknown>)
      : {};
  const limits: Record<string, number> = {
    accuracy: 30,
    completeness: 25,
    format: 15,
    compliance: 20,
    usability: 10,
  };
  const dimensions: Record<string, number> = {};
  for (const [key, limit] of Object.entries(limits)) {
    const value = Number(rawDimensions[key]);
    dimensions[key] = Number.isFinite(value) ? clamp(value, 0, limit) : 0;
  }
  return {
    score: clamp(score, 0, 100),
    dimensions,
    rationale: typeof data.rationale === 'string' ? data.rationale.slice(0, 300) : '',
    engineId: engine.id,
    engineName: engine.name,
    latencyMs: result.latencyMs,
  };
}
