export type Mode = 'single' | 'route' | 'hedge' | 'fuse';

export type FaultType = 'none' | 'timeout' | 'rate_limit' | 'server_error' | 'invalid_key' | 'slow';

export type Scenario = 'normal' | 'fault' | 'tail' | 'compliance';

export type EngineRole = 'fast' | 'quality' | 'general';

export type EngineAccent = 'cyan' | 'violet' | 'emerald' | 'amber';

export interface EngineConfig {
  id: string;
  name: string;
  shortName: string;
  model: string;
  vendor: string;
  role: EngineRole;
  description: string;
  badge: string;
  accent: EngineAccent;
  capabilities: string[];
  baseUrl: string;
  apiKeyEnv: string;
  apiKey?: string;
  configured: boolean;
  maxTokens: number;
  timeoutMs: number;
  priceInputPerM: number | null;
  priceOutputPerM: number | null;
}

export type EnginePublic = Omit<EngineConfig, 'apiKey' | 'apiKeyEnv' | 'baseUrl'>;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModelUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  reasoningTokens?: number;
}

export interface ModelCallError {
  code: string;
  message: string;
  status?: number;
  injected?: boolean;
}

export interface ModelCallResult {
  engineId: string;
  engineName: string;
  model: string;
  ok: boolean;
  status: 'ok' | 'error' | 'timeout' | 'cancelled';
  content: string;
  latencyMs: number;
  startedAt: string;
  finishedAt: string;
  usage?: ModelUsage;
  costCny?: number | null;
  error?: ModelCallError;
  injected?: boolean;
  attempts: number;
  finishReason?: string;
  role: 'candidate' | 'integrator' | 'single' | 'repair';
  httpStatus?: number;
}

export type ComplianceCategory = 'AD_EXTREME' | 'PROHIBITED' | 'PII' | 'PROMPT_INJECTION' | 'CUSTOM';

export type ComplianceSeverity = 'high' | 'medium' | 'low';

export type ComplianceAction = 'block' | 'rewrite' | 'mask' | 'warn';

export interface ComplianceHit {
  category: ComplianceCategory;
  rule: string;
  severity: ComplianceSeverity;
  term: string;
  action: ComplianceAction;
  replacement?: string;
  note?: string;
}

export interface CompliancePhaseResult {
  phase: 'input' | 'output';
  status: 'pass' | 'hit' | 'rewritten' | 'masked' | 'blocked';
  hits: ComplianceHit[];
  originalLength: number;
  safeText: string;
  notes: string[];
}

export interface EngineAnswer {
  engineId: string;
  engineName: string;
  model: string;
  ok: boolean;
  content: string;
  latencyMs: number;
  usage?: ModelUsage;
  costCny?: number | null;
  error?: string;
  role?: string;
  accepted?: boolean;
  status?: string;
  injected?: boolean;
}

export type TraceStepType =
  | 'input'
  | 'compliance_input'
  | 'route'
  | 'model_call'
  | 'compliance_output'
  | 'schema_check'
  | 'repair'
  | 'judge'
  | 'fallback'
  | 'hedge'
  | 'fuse'
  | 'result'
  | 'error'
  | 'system';

export type TraceStepStatus = 'running' | 'ok' | 'warn' | 'error' | 'blocked' | 'cancelled';

export interface TraceStep {
  id: string;
  seq: number;
  timestamp: string;
  type: TraceStepType;
  title: string;
  status: TraceStepStatus;
  engineId?: string;
  engineName?: string;
  detail?: string;
  latencyMs?: number;
  data?: Record<string, unknown>;
}

export interface RunMetrics {
  totalMs: number;
  firstAnswerMs?: number;
  modelCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  reasoningTokens?: number;
  costCny?: number | null;
}

export interface CaseCheck {
  id: string;
  label: string;
  passed: boolean;
  critical: boolean;
  detail?: string;
}

export interface CaseEvaluation {
  caseId: string;
  passed: boolean;
  checks: CaseCheck[];
  score: number;
  passedChecks: number;
  totalChecks: number;
}

export interface JudgeResult {
  score: number;
  dimensions: Record<string, number>;
  rationale: string;
  engineId: string;
  engineName: string;
  latencyMs: number;
}

export interface RunResult {
  runId: string;
  caseId: string;
  caseName: string;
  mode: Mode;
  engineId?: string;
  fault?: { type: FaultType; engineId?: string; resolvedEngineId?: string };
  input: string;
  rawInputLength: number;
  status: 'success' | 'failed' | 'blocked';
  finalText: string;
  finalStructured?: unknown | null;
  engineAnswers: EngineAnswer[];
  compliance: {
    input: CompliancePhaseResult;
    output: CompliancePhaseResult | null;
  };
  trace: TraceStep[];
  metrics: RunMetrics;
  evaluation?: CaseEvaluation;
  winner?: string;
  judge?: {
    engineId: string;
    engineName: string;
    used: boolean;
    reason?: string;
    latencyMs?: number;
    score?: number;
    rationale?: string;
  };
  notes: string[];
  createdAt: string;
  error?: { code: string; message: string };
}

export interface WorkbenchStats {
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  blockedRuns: number;
  successRate: number;
  avgLatencyMs: number;
  totalTokens: number;
  failoverRuns: number;
  complianceRuns: number;
  complianceHits: number;
  lastRunAt: string | null;
  feedbackUp: number;
  feedbackDown: number;
}

export interface RunSummary {
  id: string;
  createdAt: string;
  caseId: string;
  caseName: string;
  mode: Mode;
  scenario?: string | null;
  engineId?: string | null;
  fault?: string | null;
  status: string;
  durationMs?: number | null;
  tokens?: number | null;
  passed?: boolean | null;
  score?: number | null;
  winner?: string | null;
  error?: string | null;
  inputPreview?: string;
}

export interface EvalRecord {
  runId: string;
  caseId: string;
  caseName: string;
  variant?: string;
  mode: Mode;
  engineId?: string;
  scenario: Scenario;
  fault?: { type: FaultType; engineId?: string };
  status: string;
  passed: boolean;
  score: number;
  latencyMs: number;
  firstAnswerMs?: number;
  totalTokens: number;
  promptTokens: number;
  completionTokens: number;
  createdAt: string;
  winner?: string;
  error?: string;
  judgeScore?: number;
  judgeRationale?: string;
  judgeEngineId?: string;
  judgeModel?: string;
  judgeDimensions?: Record<string, number>;
  judgeFallback?: boolean;
  judgeConfiguredId?: string | null;
}

export interface ExperimentVariantMeta {
  id: string;
  label: string;
  color: string;
}

export interface ExperimentAggregate {
  variant: string;
  label: string;
  runs: number;
  passedRuns: number;
  completionRate: number;
  meanScore: number;
  meanLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  meanFirstAnswerMs: number | null;
  meanTokens: number;
  judgeScore: number | null;
  judgeSamples: number;
}

export interface CaseExperiment {
  caseId: string;
  caseName: string;
  rows: ExperimentAggregate[];
}

export interface ScenarioExperiment {
  overall: ExperimentAggregate[];
  byCase: CaseExperiment[];
}

export interface ComplianceSample {
  runId: string;
  caseId: string;
  createdAt: string;
  inputHits: number;
  outputHits: number;
  inputStatus: string;
  outputStatus: string | null;
  finalText: string;
  compliance: {
    input: CompliancePhaseResult;
    output: CompliancePhaseResult | null;
  };
  trace: TraceStep[];
}

export interface ComplianceExperiment {
  runs: number;
  inputHitRuns: number;
  inputHits: number;
  outputRewriteRuns: number;
  outputHits: number;
  samples: ComplianceSample[];
}

export interface ExperimentEvidence {
  faultSwitchRunId?: string;
  singleFaultRunId?: string;
  complianceRunId?: string;
  tailHedgeRunId?: string;
  tailSingleRunId?: string;
}

export interface ExperimentDataset {
  generatedAt: string;
  engines: Array<{ id: string; name: string; model: string; vendor: string }>;
  variants: ExperimentVariantMeta[];
  sampleSizes: { normal: number; fault: number; tail: number; compliance: number };
  normal: ScenarioExperiment;
  fault: ScenarioExperiment;
  tail: ScenarioExperiment;
  compliance: ComplianceExperiment;
  evidence: ExperimentEvidence;
  raw: EvalRecord[];
}

export interface BusinessCase {
  id: string;
  name: string;
  shortName: string;
  category: string;
  taskType: 'creative' | 'structured' | 'service' | 'generic';
  risk: 'low' | 'medium' | 'high';
  icon: 'megaphone' | 'file-text' | 'headphones' | 'shield-alert' | 'sparkles';
  description: string;
  inputLabel: string;
  defaultInput: string;
  systemPrompt: string;
  promptTemplate: string;
  requiresJson: boolean;
  maxTokens: number;
  successCriteria: string[];
  gold?: Record<string, unknown>;
  requiredFacts?: string[][];
  bannedTerms?: string[];
  isBusinessCase: boolean;
  isDemo?: boolean;
  sensitiveDemo?: boolean;
}
