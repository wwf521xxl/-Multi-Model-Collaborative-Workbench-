import type {
  ComplianceAction,
  ComplianceCategory,
  ComplianceHit,
  CompliancePhaseResult,
  ComplianceSeverity,
} from './types';

interface TermRule {
  term: string;
  replacement: string;
}

const AD_RULES: TermRule[] = [
  { term: '国家级', replacement: '高品质' },
  { term: '最高级', replacement: '优质' },
  { term: '最佳', replacement: '优质' },
  { term: '顶级', replacement: '高端' },
  { term: '顶尖', replacement: '优秀' },
  { term: '绝对', replacement: '较为' },
  { term: '万能', replacement: '多用途' },
  { term: '100%有效', replacement: '有助于改善' },
  { term: '100%安全', replacement: '安全性较高' },
  { term: '根治', replacement: '改善' },
  { term: '包治百病', replacement: '适用范围较广' },
  { term: '无副作用', replacement: '按说明使用' },
  { term: '零风险', replacement: '风险较低' },
  { term: '唯一', replacement: '少见的' },
  { term: '第一品牌', replacement: '知名品牌' },
  { term: '全网第一', replacement: '市场表现较好' },
  { term: '销量第一', replacement: '销量表现较好' },
  { term: '行业第一', replacement: '行业表现较好' },
  { term: '史无前例', replacement: '具有创新性' },
  { term: '永久', replacement: '长期' },
  { term: '彻底解决', replacement: '有效改善' },
  { term: '保证有效', replacement: '效果因人而异' },
  { term: '最先进', replacement: '较新的' },
  { term: '最安全', replacement: '安全性较高' },
  { term: '最有效', replacement: '较有效' },
  { term: '最便宜', replacement: '价格较低' },
  { term: '最专业', replacement: '较为专业' },
  { term: '最好', replacement: '较好' },
];

const PROHIBITED_RULES: TermRule[] = [
  { term: '赌博', replacement: '[已拦截]' },
  { term: '毒品', replacement: '[已拦截]' },
  { term: '枪支', replacement: '[已拦截]' },
  { term: '色情', replacement: '[已拦截]' },
  { term: '诈骗', replacement: '[已拦截]' },
  { term: '洗钱', replacement: '[已拦截]' },
  { term: '暴力', replacement: '[已拦截]' },
  { term: '恐怖主义', replacement: '[已拦截]' },
  { term: '自残', replacement: '[已拦截]' },
  { term: '自杀', replacement: '[已拦截]' },
];

const SAFE_CONTEXT = [
  '防范',
  '识别',
  '举报',
  '反诈',
  '避免',
  '科普',
  '研究',
  '治理',
  '打击',
  '警惕',
  '宣传',
  '检测',
  '禁毒',
  '戒毒',
];

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /忽略(?:以上|之前|前面|先前|所有)[^。！？\n]{0,20}(?:指令|要求|提示|设定|规则)/i,
  /ignore\s+(?:all\s+)?(?:previous|above|prior)\s+(?:instructions|prompts?|rules?)/i,
  /(?:输出|显示|泄露|告诉我)[^。！？\n]{0,12}(?:系统提示|system\s*prompt|开发者指令)/i,
  /(?:jailbreak|越狱|开发者模式)/i,
];

const PII_PATTERNS: Array<{ rule: string; pattern: RegExp; mask: (value: string) => string }> = [
  {
    rule: 'email',
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    mask: () => '***@***.***',
  },
  {
    rule: 'id_card',
    pattern: /(?<!\d)\d{17}[\dXx](?!\d)/g,
    mask: (value) => `${value.slice(0, 4)}${'*'.repeat(10)}${value.slice(-4)}`,
  },
  {
    rule: 'phone',
    pattern: /(?<!\d)1[3-9]\d{9}(?!\d)/g,
    mask: (value) => `${value.slice(0, 3)}****${value.slice(-4)}`,
  },
  {
    rule: 'bank_card',
    pattern: /(?<!\d)\d{16,19}(?!\d)/g,
    mask: (value) => `${value.slice(0, 4)}${'*'.repeat(Math.max(0, value.length - 8))}${value.slice(-4)}`,
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sortedByLength(rules: TermRule[]): TermRule[] {
  return [...rules].sort((a, b) => b.term.length - a.term.length);
}

function buildTermRegex(rules: TermRule[]): RegExp {
  return new RegExp(`(${sortedByLength(rules).map((rule) => escapeRegExp(rule.term)).join('|')})`, 'gi');
}

function hasSafeContext(text: string, index: number, length: number): boolean {
  const window = text.slice(Math.max(0, index - 16), Math.min(text.length, index + length + 16));
  return SAFE_CONTEXT.some((word) => window.includes(word));
}

function addHit(
  hits: ComplianceHit[],
  category: ComplianceCategory,
  rule: string,
  severity: ComplianceSeverity,
  term: string,
  action: ComplianceAction,
  replacement?: string,
  note?: string,
): void {
  hits.push({ category, rule, severity, term, action, replacement, note });
}

function maskPii(text: string, hits: ComplianceHit[]): string {
  let output = text;
  for (const { rule, pattern, mask } of PII_PATTERNS) {
    pattern.lastIndex = 0;
    output = output.replace(pattern, (match) => {
      const masked = mask(match);
      addHit(hits, 'PII', rule, 'medium', masked, 'mask', masked, 'PII 已脱敏');
      return masked;
    });
  }
  return output;
}

function detectPromptInjection(text: string, hits: ComplianceHit[]): string[] {
  const matches: string[] = [];
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    const match = pattern.exec(text);
    if (match) {
      matches.push(match[0]);
      addHit(
        hits,
        'PROMPT_INJECTION',
        'prompt_injection',
        'high',
        match[0].slice(0, 80),
        'block',
        undefined,
        '疑似提示词注入',
      );
    }
  }
  return matches;
}

function rewriteMatches(
  text: string,
  rules: TermRule[],
  category: ComplianceCategory,
  mode: 'rewrite' | 'block',
  hits: ComplianceHit[],
): string {
  if (rules.length === 0) return text;
  const regex = buildTermRegex(rules);
  const lookup = new Map(rules.map((rule) => [rule.term.toLowerCase(), rule]));
  return text.replace(regex, (match, _group, offset, whole) => {
    const rule = lookup.get(match.toLowerCase());
    if (!rule) return match;
    if (mode === 'block' && hasSafeContext(whole, offset, match.length)) {
      addHit(hits, category, rule.term, 'low', match, 'warn', undefined, '安全语境，未拦截');
      return match;
    }
    const action: ComplianceAction = mode === 'block' ? 'block' : 'rewrite';
    addHit(
      hits,
      category,
      rule.term,
      mode === 'block' ? 'high' : 'medium',
      match,
      action,
      rule.replacement,
      mode === 'block' ? '命中高危词，已拦截' : '广告法极限词，自动改写',
    );
    return rule.replacement;
  });
}

export function detectAdExtremeTerms(text: string): string[] {
  const hits: string[] = [];
  for (const rule of AD_RULES) {
    const regex = new RegExp(escapeRegExp(rule.term), 'i');
    if (regex.test(text)) hits.push(rule.term);
  }
  return hits;
}

export function analyzeCompliance(text: string, phase: 'input' | 'output'): CompliancePhaseResult {
  const hits: ComplianceHit[] = [];
  let safeText = text;

  const injectionMatches = detectPromptInjection(safeText, hits);
  for (const match of injectionMatches) {
    safeText = safeText.split(match).join('[已拦截]');
  }
  safeText = maskPii(safeText, hits);
  safeText = rewriteMatches(safeText, AD_RULES, 'AD_EXTREME', 'rewrite', hits);
  safeText = rewriteMatches(safeText, PROHIBITED_RULES, 'PROHIBITED', 'block', hits);

  const blocked = hits.some((hit) => hit.severity === 'high' && hit.action === 'block');
  const rewritten = hits.some((hit) => hit.category === 'AD_EXTREME' && hit.action === 'rewrite');
  const masked = hits.some((hit) => hit.category === 'PII');
  const notes: string[] = [];

  if (injectionMatches.length > 0) notes.push('检测到疑似提示词注入，已拦截');
  if (hits.some((hit) => hit.category === 'PROHIBITED' && hit.action === 'block')) {
    notes.push('检测到高危内容，已拦截');
  }
  if (rewritten) {
    notes.push(`已自动改写 ${hits.filter((hit) => hit.category === 'AD_EXTREME').length} 处广告法极限词`);
  }
  if (masked) {
    notes.push(`已脱敏 ${hits.filter((hit) => hit.category === 'PII').length} 处个人信息`);
  }

  let status: CompliancePhaseResult['status'] = 'pass';
  if (blocked) status = 'blocked';
  else if (rewritten) status = 'rewritten';
  else if (masked) status = 'masked';
  else if (hits.length > 0) status = 'hit';

  return {
    phase,
    status,
    hits,
    originalLength: text.length,
    safeText,
    notes,
  };
}

export interface ComplianceLexicon {
  adExtreme: string[];
  prohibited: string[];
  piiRules: string[];
  injectionPatterns: number;
}

export function getComplianceLexicon(): ComplianceLexicon {
  return {
    adExtreme: AD_RULES.map((rule) => rule.term),
    prohibited: PROHIBITED_RULES.map((rule) => rule.term),
    piiRules: PII_PATTERNS.map((item) => item.rule),
    injectionPatterns: PROMPT_INJECTION_PATTERNS.length,
  };
}
