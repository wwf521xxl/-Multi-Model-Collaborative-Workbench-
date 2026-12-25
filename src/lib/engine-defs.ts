import type { EngineAccent, EngineRole } from './types';

export interface EngineDef {
  id: string;
  name: string;
  shortName: string;
  vendor: string;
  role: EngineRole;
  description: string;
  badge: string;
  accent: EngineAccent;
  capabilities: string[];
  apiKeyEnv: string;
  baseUrlEnv: string;
  defaultBaseUrl: string;
  modelEnv: string;
  defaultModel: string;
  maxTokens: number;
  timeoutMs: number;
  priceInputEnv: string;
  priceOutputEnv: string;
}

export const ENGINE_DEFS: EngineDef[] = [
  {
    id: 'flash',
    name: 'DeepSeek V4.1 Flash',
    shortName: 'V4.1 Flash',
    vendor: 'DeepSeek',
    role: 'fast',
    description: '低延迟主力，适合自动路由的首跳与简单任务。',
    badge: '极速',
    accent: 'cyan',
    capabilities: ['低延迟', '中文', '结构化输出', '高并发'],
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    baseUrlEnv: 'DEEPSEEK_BASE_URL',
    defaultBaseUrl: 'https://api.deepseek.com',
    modelEnv: 'DEEPSEEK_FLASH_MODEL',
    defaultModel: 'deepseek-flash',
    maxTokens: 4000,
    timeoutMs: 60000,
    priceInputEnv: 'DEEPSEEK_FLASH_INPUT_PRICE_PER_M',
    priceOutputEnv: 'DEEPSEEK_FLASH_OUTPUT_PRICE_PER_M',
  },
  {
    id: 'pro',
    name: 'DeepSeek V4 Pro',
    shortName: 'V4 Pro',
    vendor: 'DeepSeek',
    role: 'quality',
    description: '旗舰推理与长文能力，负责难题、复核与融合。',
    badge: '旗舰',
    accent: 'violet',
    capabilities: ['推理', '复杂任务', '长上下文', '评审'],
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    baseUrlEnv: 'DEEPSEEK_BASE_URL',
    defaultBaseUrl: 'https://api.deepseek.com',
    modelEnv: 'DEEPSEEK_PRO_MODEL',
    defaultModel: 'deepseek-v4-pro',
    maxTokens: 6000,
    timeoutMs: 60000,
    priceInputEnv: 'DEEPSEEK_PRO_INPUT_PRICE_PER_M',
    priceOutputEnv: 'DEEPSEEK_PRO_OUTPUT_PRICE_PER_M',
  },
  {
    id: 'qwen',
    name: '通义千问 Plus',
    shortName: 'Qwen Plus',
    vendor: '阿里云',
    role: 'general',
    description: '中文创作与长文能力强，配置 QWEN_API_KEY 后自动启用。',
    badge: '中文',
    accent: 'emerald',
    capabilities: ['中文创作', '长文', '通用问答'],
    apiKeyEnv: 'QWEN_API_KEY',
    baseUrlEnv: 'QWEN_BASE_URL',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    modelEnv: 'QWEN_MODEL',
    defaultModel: 'qwen-plus',
    maxTokens: 4000,
    timeoutMs: 60000,
    priceInputEnv: 'QWEN_INPUT_PRICE_PER_M',
    priceOutputEnv: 'QWEN_OUTPUT_PRICE_PER_M',
  },
  {
    id: 'glm',
    name: '智谱 GLM-4 Flash',
    shortName: 'GLM-4 Flash',
    vendor: '智谱 AI',
    role: 'fast',
    description: '低成本兜底，配置 ZHIPU_API_KEY 后自动启用。',
    badge: '低成本',
    accent: 'amber',
    capabilities: ['低成本', '中文', '高可用'],
    apiKeyEnv: 'ZHIPU_API_KEY',
    baseUrlEnv: 'ZHIPU_BASE_URL',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    modelEnv: 'ZHIPU_MODEL',
    defaultModel: 'glm-4-flash',
    maxTokens: 4000,
    timeoutMs: 60000,
    priceInputEnv: 'ZHIPU_INPUT_PRICE_PER_M',
    priceOutputEnv: 'ZHIPU_OUTPUT_PRICE_PER_M',
  },
];

export const ENGINE_DEF_MAP = new Map(ENGINE_DEFS.map((def) => [def.id, def]));
