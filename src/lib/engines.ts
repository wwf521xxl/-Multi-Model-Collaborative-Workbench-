import { ENGINE_DEFS, ENGINE_DEF_MAP } from './engine-defs';
import { preferenceSort, selectFuseEngines, selectHedgeEngines } from './engine-policy';
import type { BusinessCase, EngineConfig, EnginePublic, ModelUsage } from './types';

function parsePrice(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function getEngines(): EngineConfig[] {
  return ENGINE_DEFS.map((def) => {
    const apiKey = process.env[def.apiKeyEnv];
    const baseUrl = process.env[def.baseUrlEnv] || def.defaultBaseUrl;
    const model = process.env[def.modelEnv] || def.defaultModel;
    return {
      id: def.id,
      name: def.name,
      shortName: def.shortName,
      model,
      vendor: def.vendor,
      role: def.role,
      description: def.description,
      badge: def.badge,
      accent: def.accent,
      capabilities: def.capabilities,
      baseUrl,
      apiKeyEnv: def.apiKeyEnv,
      apiKey,
      configured: Boolean(apiKey && baseUrl && model),
      maxTokens: def.maxTokens,
      timeoutMs: def.timeoutMs,
      priceInputPerM: parsePrice(process.env[def.priceInputEnv]),
      priceOutputPerM: parsePrice(process.env[def.priceOutputEnv]),
    };
  });
}

export function getActiveEngines(): EngineConfig[] {
  return getEngines().filter((engine) => engine.configured);
}

export function getEngineById(id: string, engines = getEngines()): EngineConfig | undefined {
  return engines.find((engine) => engine.id === id);
}

export function toEnginePublic(engine: EngineConfig): EnginePublic {
  const { apiKey: _apiKey, apiKeyEnv: _apiKeyEnv, baseUrl: _baseUrl, ...publicEngine } = engine;
  void _apiKey;
  void _apiKeyEnv;
  void _baseUrl;
  return publicEngine;
}

export function getEngineStatuses(): EnginePublic[] {
  return getEngines().map(toEnginePublic);
}

export function estimateCost(engine: EngineConfig, usage: ModelUsage): number | null {
  if (engine.priceInputPerM === null || engine.priceOutputPerM === null) return null;
  const cost =
    (usage.promptTokens / 1_000_000) * engine.priceInputPerM +
    (usage.completionTokens / 1_000_000) * engine.priceOutputPerM;
  return Number(cost.toFixed(6));
}

export function getSingleEngine(engineId?: string, engines = getActiveEngines()): EngineConfig | null {
  if (engineId) {
    const requested = engines.find((engine) => engine.id === engineId);
    if (requested) return requested;
  }
  return (
    engines.find((engine) => engine.id === 'pro') ||
    engines.find((engine) => engine.role === 'quality') ||
    engines[0] ||
    null
  );
}

export interface RoutePlan {
  primary: EngineConfig;
  fallbacks: EngineConfig[];
  reason: string;
}

export function getRoutePlan(
  caseDef: Pick<BusinessCase, 'taskType' | 'requiresJson' | 'risk' | 'id'>,
  engines = getActiveEngines(),
): RoutePlan | null {
  if (engines.length === 0) return null;
  const highComplexity =
    caseDef.requiresJson || caseDef.taskType === 'structured' || caseDef.taskType === 'service' || caseDef.risk === 'high';
  const preferredId = highComplexity ? 'pro' : 'flash';
  const primary =
    engines.find((engine) => engine.id === preferredId) ||
    engines.find((engine) => (highComplexity ? engine.role === 'quality' : engine.role === 'fast')) ||
    engines[0];
  const fallbackPreference = highComplexity
    ? ['flash', 'qwen', 'glm', 'pro']
    : ['pro', 'qwen', 'glm', 'flash'];
  const fallbacks = preferenceSort(
    engines.filter((engine) => engine.id !== primary.id),
    fallbackPreference,
  );
  const reason = highComplexity
    ? `${caseDef.id} 需要结构化输出/高准确度，优先 ${primary.name}，失败后按链降级`
    : `${caseDef.id} 属于创意/轻任务，优先 ${primary.name} 降延迟，失败后按链降级`;
  return { primary, fallbacks, reason };
}

export function getHedgeEngines(engines = getActiveEngines()): EngineConfig[] {
  return selectHedgeEngines(engines);
}

export function getFuseEngines(
  engines = getActiveEngines(),
  excludeJudge = false,
): EngineConfig[] {
  const judgeId = excludeJudge ? process.env.JUDGE_ENGINE : undefined;
  // Keep at least two candidates; if the judge is one of two remaining engines,
  // leave the overlap for a later evidence note rather than collapsing to one candidate.
  const effectiveExclusion = judgeId && engines.length >= 3 ? judgeId : undefined;
  return selectFuseEngines(engines, effectiveExclusion);
}

export interface JudgeSelection {
  engine: EngineConfig;
  overlapsCandidates: boolean;
  fallback: boolean;
  configuredJudgeId: string | null;
}

export function getCandidateEnginesForAnswers(
  answers: Array<{ engineId: string; role?: string }>,
  engines = getActiveEngines(),
): EngineConfig[] {
  const candidateIds = new Set(
    answers.filter((answer) => answer.role !== 'integrator').map((answer) => answer.engineId),
  );
  return engines.filter((engine) => candidateIds.has(engine.id));
}

export function getJudgeEngine(
  candidates: EngineConfig[],
  engines = getActiveEngines(),
): JudgeSelection | null {
  if (engines.length === 0) return null;
  const candidateIds = new Set(candidates.map((engine) => engine.id));
  const configuredJudgeId = process.env.JUDGE_ENGINE || null;
  const independent =
    engines.find((engine) => !candidateIds.has(engine.id) && engine.role === 'quality') ||
    engines.find((engine) => !candidateIds.has(engine.id));
  const configured = configuredJudgeId
    ? engines.find((engine) => engine.id === configuredJudgeId)
    : undefined;
  if (configured) {
    if (!candidateIds.has(configured.id)) {
      return {
        engine: configured,
        overlapsCandidates: false,
        fallback: false,
        configuredJudgeId,
      };
    }
    if (independent) {
      // Keep the configured judge as the preferred choice, but prefer an
      // independent active model over silently letting a candidate judge itself.
      return {
        engine: independent,
        overlapsCandidates: false,
        fallback: true,
        configuredJudgeId,
      };
    }
    return {
      engine: configured,
      overlapsCandidates: true,
      fallback: false,
      configuredJudgeId,
    };
  }
  if (independent) {
    return {
      engine: independent,
      overlapsCandidates: false,
      fallback: Boolean(configuredJudgeId),
      configuredJudgeId,
    };
  }
  const fallback =
    engines.find((engine) => engine.id === 'pro') ||
    engines.find((engine) => engine.role === 'quality') ||
    engines[0];
  return {
    engine: fallback,
    overlapsCandidates: candidateIds.has(fallback.id),
    fallback: Boolean(configuredJudgeId),
    configuredJudgeId,
  };
}

export interface JudgeRuntimeStatus {
  configuredId: string | null;
  effectiveId: string;
  effectiveName: string;
  fallback: boolean;
  overlapsCandidates: boolean;
  independent: boolean;
  degraded: boolean;
  textCandidates: string[];
}

export function getJudgeRuntimeStatus(engines = getActiveEngines()): JudgeRuntimeStatus | null {
  const textCandidates = getFuseEngines(engines, true);
  const selection = getJudgeEngine(textCandidates, engines);
  if (!selection) return null;
  return {
    configuredId: selection.configuredJudgeId,
    effectiveId: selection.engine.id,
    effectiveName: selection.engine.name,
    fallback: selection.fallback,
    overlapsCandidates: selection.overlapsCandidates,
    independent: !selection.overlapsCandidates,
    degraded: selection.fallback || selection.overlapsCandidates,
    textCandidates: textCandidates.map((engine) => engine.id),
  };
}

export function getEngineDef(id: string) {
  return ENGINE_DEF_MAP.get(id);
}
