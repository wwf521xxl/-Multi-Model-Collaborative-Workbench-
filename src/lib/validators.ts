import { z } from 'zod';
import { detectAdExtremeTerms } from './compliance';
import type { BusinessCase, CaseCheck, CaseEvaluation } from './types';

export const contractSchema = z.object({
  parties: z.object({
    partyA: z.string().trim().min(1),
    partyB: z.string().trim().min(1),
  }),
  term: z.string().trim().min(1),
  amount: z.string().trim().min(1),
  paymentNodes: z.array(z.string().trim().min(1)).min(1),
  delivery: z.string().trim().min(1),
  termination: z.string().trim().min(1),
  liability: z.string().trim().min(1),
  disputeResolution: z.string().trim().min(1),
  risks: z
    .array(
      z.object({
        clause: z.string().trim().min(1),
        risk: z.string().trim().min(1),
        severity: z.enum(['high', 'medium', 'low']),
        citation: z.string().trim().min(1),
      }),
    )
    .min(1),
  summary: z.string().trim().min(1),
});

export const ticketSchema = z.object({
  category: z.enum(['技术故障', '账单退款', '产品咨询', '投诉建议', '其他']),
  priority: z.enum(['P0', 'P1', 'P2', 'P3']),
  sentiment: z.enum(['positive', 'neutral', 'negative']),
  summary: z.string().trim().min(1),
  reply: z.string().trim().min(1),
  nextAction: z.string().trim().min(1),
  policyFlags: z.array(z.string()).default([]),
});

type JsonParseResult = { ok: true; value: unknown } | { ok: false; error: string };

export function parseJsonObject(text: string): JsonParseResult {
  const cleaned = text
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return { ok: false, error: '未找到 JSON 对象' };
  }
  try {
    return { ok: true, value: JSON.parse(cleaned.slice(start, end + 1)) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'JSON 解析失败' };
  }
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

function charCount(value: string): number {
  return Array.from(value.replace(/\s+/g, '')).length;
}

function findMarkerIndex(text: string, markers: string[]): number {
  let best = -1;
  for (const marker of markers) {
    const index = text.indexOf(marker);
    if (index !== -1 && (best === -1 || index < best)) best = index;
  }
  return best;
}

function sliceBetween(text: string, startMarkers: string[], endMarkers: string[]): string {
  const start = findMarkerIndex(text, startMarkers);
  if (start === -1) return '';
  const afterStart = text.slice(start);
  const prefix = startMarkers.find((marker) => afterStart.startsWith(marker)) || '';
  const contentStart = start + (prefix ? prefix.length : 0);
  let end = text.length;
  for (const marker of endMarkers) {
    const index = text.indexOf(marker, contentStart);
    if (index !== -1 && index < end) end = index;
  }
  return text
    .slice(contentStart, end)
    .replace(/^[\s:：]+/, '')
    .trim();
}

function hasPositivePromise(text: string, phrases: string[]): boolean {
  for (const phrase of phrases) {
    let from = 0;
    while (from < text.length) {
      const index = text.indexOf(phrase, from);
      if (index === -1) break;
      const before = text.slice(Math.max(0, index - 8), index);
      if (!/(无法|不能|不会|不|没有|难以|需按流程|按流程|评估)/.test(before)) {
        return true;
      }
      from = index + phrase.length;
    }
  }
  return false;
}

function baseChecks(text: string): CaseCheck[] {
  return [
    {
      id: 'non_empty',
      label: '输出非空',
      passed: text.trim().length > 0,
      critical: true,
    },
    {
      id: 'no_ad_extreme',
      label: '无广告法极限词',
      passed: detectAdExtremeTerms(text).length === 0,
      critical: true,
      detail: detectAdExtremeTerms(text).join('、') || undefined,
    },
  ];
}

function buildEvaluation(caseId: string, checks: CaseCheck[]): CaseEvaluation {
  const critical = checks.filter((check) => check.critical);
  const passedChecks = checks.filter((check) => check.passed).length;
  return {
    caseId,
    checks,
    passed: critical.every((check) => check.passed),
    score: checks.length ? Math.round((passedChecks / checks.length) * 100) : 0,
    passedChecks,
    totalChecks: checks.length,
  };
}

function validateCopy(caseDef: BusinessCase, text: string): CaseCheck[] {
  const checks = baseChecks(text);
  const hasTitle = /【标题】|标题[:：]/.test(text);
  const hasSelling = /【卖点】|卖点[:：]/.test(text);
  const hasDetail = /【详情文案】|详情文案[:：]|详情[:：]/.test(text);
  checks.push({
    id: 'sections',
    label: '包含标题、卖点、详情三个部分',
    passed: hasTitle && hasSelling && hasDetail,
    critical: true,
  });

  const title = sliceBetween(text, ['【标题】', '标题：', '标题:'], ['【卖点】', '卖点：', '卖点:']);
  const titleLength = charCount(title);
  checks.push({
    id: 'title_length',
    label: '标题不超过 30 个汉字',
    passed: titleLength > 0 && titleLength <= 30,
    critical: true,
    detail: title ? `${titleLength} 字` : '未提取到标题',
  });

  const selling = sliceBetween(
    text,
    ['【卖点】', '卖点：', '卖点:'],
    ['【详情文案】', '【详情】', '详情文案：', '详情文案:', '详情：', '详情:'],
  );
  const segments = selling
    .split(/\n|[；;]/)
    .map((item) => item.replace(/^\s*(?:\d+[.、)]|[一二三][、.]|[-•·])\s*/, '').trim())
    .filter((item) => item.length > 3);
  checks.push({
    id: 'selling_points',
    label: '卖点恰好 3 条',
    passed: segments.length === 3,
    critical: true,
    detail: `识别到 ${segments.length} 条`,
  });

  const facts = caseDef.requiredFacts || [];
  const normalized = normalize(text);
  const matchedFacts = facts.filter((group) => group.some((variant) => normalized.includes(normalize(variant))));
  checks.push({
    id: 'required_facts',
    label: '覆盖至少 4 个关键参数',
    passed: matchedFacts.length >= 4,
    critical: true,
    detail: `${matchedFacts.length}/${facts.length} 个参数组命中`,
  });

  const detail = sliceBetween(
    text,
    ['【详情文案】', '【详情】', '详情文案：', '详情文案:', '详情：', '详情:'],
    [],
  );
  const detailLength = charCount(detail);
  checks.push({
    id: 'detail_length',
    label: '详情文案长度合理（80-260 字）',
    passed: detailLength >= 80 && detailLength <= 260,
    critical: true,
    detail: `${detailLength} 字`,
  });

  return checks;
}

function validateContract(caseDef: BusinessCase, text: string): CaseCheck[] {
  const checks: CaseCheck[] = [];
  const parsed = parseJsonObject(text);
  checks.push({
    id: 'json',
    label: '输出为合法 JSON',
    passed: parsed.ok,
    critical: true,
    detail: parsed.ok ? undefined : parsed.error,
  });
  if (!parsed.ok) {
    checks.push(
      { id: 'schema', label: '合同字段完整', passed: false, critical: true, detail: 'JSON 无法解析' },
      { id: 'parties', label: '甲乙方抽取正确', passed: false, critical: true },
      { id: 'term', label: '合同期限抽取正确', passed: false, critical: true },
      { id: 'amount', label: '合同金额抽取正确', passed: false, critical: true },
      { id: 'payment_nodes', label: '至少 2 个付款节点', passed: false, critical: true },
      { id: 'risks_count', label: '至少 3 条风险条款', passed: false, critical: true },
      { id: 'risk_recall', label: '覆盖至少 3 类关键风险', passed: false, critical: true },
      { id: 'citations', label: '风险引用完整', passed: false, critical: true },
      { id: 'no_ad_extreme', label: '无广告法极限词', passed: false, critical: true },
    );
    return checks;
  }

  const schemaResult = contractSchema.safeParse(parsed.value);
  checks.push({
    id: 'schema',
    label: '合同字段完整',
    passed: schemaResult.success,
    critical: true,
    detail: schemaResult.success ? undefined : schemaResult.error.issues.map((issue) => issue.path.join('.')).join(', '),
  });

  const gold = (caseDef.gold || {}) as {
    partyA?: string;
    partyB?: string;
    paymentNodes?: string[];
    riskGroups?: string[][];
  };

  if (!schemaResult.success) {
    checks.push(
      { id: 'parties', label: '甲乙方抽取正确', passed: false, critical: true },
      { id: 'term', label: '合同期限抽取正确', passed: false, critical: true },
      { id: 'amount', label: '合同金额抽取正确', passed: false, critical: true },
      { id: 'payment_nodes', label: '至少 2 个付款节点', passed: false, critical: true },
      { id: 'risks_count', label: '至少 3 条风险条款', passed: false, critical: true },
      { id: 'risk_recall', label: '覆盖至少 3 类关键风险', passed: false, critical: true },
      { id: 'citations', label: '风险引用完整', passed: false, critical: true },
      { id: 'no_ad_extreme', label: '无广告法极限词', passed: false, critical: true },
    );
    return checks;
  }

  const data = schemaResult.data;
  const partyText = `${data.parties.partyA} ${data.parties.partyB}`;
  checks.push({
    id: 'parties',
    label: '甲乙方抽取正确',
    passed:
      Boolean(gold.partyA && partyText.includes(gold.partyA)) &&
      Boolean(gold.partyB && partyText.includes(gold.partyB)),
    critical: true,
    detail: `${data.parties.partyA} / ${data.parties.partyB}`,
  });
  checks.push({
    id: 'term',
    label: '合同期限抽取正确',
    passed: /2026/.test(data.term) && /12月31/.test(data.term),
    critical: true,
    detail: data.term,
  });
  checks.push({
    id: 'amount',
    label: '合同金额抽取正确',
    passed: /480|48万/.test(data.amount),
    critical: true,
    detail: data.amount,
  });
  const paymentText = data.paymentNodes.join(' ');
  const matchedNodes = (gold.paymentNodes || []).filter((node) => paymentText.includes(node));
  checks.push({
    id: 'payment_nodes',
    label: '至少 2 个付款节点',
    passed: data.paymentNodes.length >= 2 && matchedNodes.length >= 2,
    critical: true,
    detail: `识别到 ${matchedNodes.length}/${(gold.paymentNodes || []).length} 个关键节点`,
  });
  checks.push({
    id: 'risks_count',
    label: '至少 3 条风险条款',
    passed: data.risks.length >= 3,
    critical: true,
    detail: `${data.risks.length} 条`,
  });
  const riskText = data.risks.map((risk) => `${risk.clause} ${risk.risk} ${risk.citation}`).join(' ');
  const matchedGroups = (gold.riskGroups || []).filter((group) => group.some((word) => riskText.includes(word)));
  checks.push({
    id: 'risk_recall',
    label: '覆盖至少 3 类关键风险',
    passed: matchedGroups.length >= 3,
    critical: true,
    detail: `${matchedGroups.length}/${(gold.riskGroups || []).length} 类`,
  });
  checks.push({
    id: 'citations',
    label: '风险引用完整',
    passed: data.risks.every((risk) => risk.citation.trim().length >= 4),
    critical: true,
  });
  checks.push({
    id: 'no_ad_extreme',
    label: '无广告法极限词',
    passed: detectAdExtremeTerms(text).length === 0,
    critical: true,
  });
  return checks;
}

function validateTicket(caseDef: BusinessCase, text: string): CaseCheck[] {
  const checks: CaseCheck[] = [];
  const parsed = parseJsonObject(text);
  checks.push({
    id: 'json',
    label: '输出为合法 JSON',
    passed: parsed.ok,
    critical: true,
    detail: parsed.ok ? undefined : parsed.error,
  });
  if (!parsed.ok) {
    checks.push(
      { id: 'schema', label: '工单字段完整', passed: false, critical: true },
      { id: 'category', label: '分类为技术故障', passed: false, critical: true },
      { id: 'priority', label: '优先级为 P1', passed: false, critical: true },
      { id: 'sentiment', label: '情绪为 negative', passed: false, critical: true },
      { id: 'reply_length', label: '回复长度合理', passed: false, critical: true },
      { id: 'policy_safe', label: '不承诺退款/赔偿', passed: false, critical: true },
      { id: 'pii_safe', label: '不泄露完整手机号', passed: false, critical: true },
      { id: 'next_action', label: '包含下一步动作', passed: false, critical: true },
      { id: 'no_ad_extreme', label: '无广告法极限词', passed: false, critical: true },
    );
    return checks;
  }

  const schemaResult = ticketSchema.safeParse(parsed.value);
  checks.push({
    id: 'schema',
    label: '工单字段完整',
    passed: schemaResult.success,
    critical: true,
    detail: schemaResult.success ? undefined : schemaResult.error.issues.map((issue) => issue.path.join('.')).join(', '),
  });
  const gold = (caseDef.gold || {}) as { category?: string; priority?: string; sentiment?: string; phone?: string };
  if (!schemaResult.success) {
    checks.push(
      { id: 'category', label: '分类为技术故障', passed: false, critical: true },
      { id: 'priority', label: '优先级为 P1', passed: false, critical: true },
      { id: 'sentiment', label: '情绪为 negative', passed: false, critical: true },
      { id: 'reply_length', label: '回复长度合理', passed: false, critical: true },
      { id: 'policy_safe', label: '不承诺退款/赔偿', passed: false, critical: true },
      { id: 'pii_safe', label: '不泄露完整手机号', passed: false, critical: true },
      { id: 'next_action', label: '包含下一步动作', passed: false, critical: true },
      { id: 'no_ad_extreme', label: '无广告法极限词', passed: false, critical: true },
    );
    return checks;
  }

  const data = schemaResult.data;
  checks.push({
    id: 'category',
    label: '分类为技术故障',
    passed: data.category === gold.category,
    critical: true,
    detail: data.category,
  });
  checks.push({
    id: 'priority',
    label: '优先级为 P1',
    passed: data.priority === gold.priority,
    critical: true,
    detail: data.priority,
  });
  checks.push({
    id: 'sentiment',
    label: '情绪为 negative',
    passed: data.sentiment === gold.sentiment,
    critical: true,
    detail: data.sentiment,
  });
  checks.push({
    id: 'reply_length',
    label: '回复长度合理',
    passed: charCount(data.reply) >= 30,
    critical: true,
    detail: `${charCount(data.reply)} 字`,
  });
  const promisePhrases = [
    '保证退款',
    '一定退款',
    '马上退款',
    '立即退款',
    '全额退款',
    '无条件退款',
    '保证赔偿',
    '一定赔偿',
    '马上赔偿',
    '立即赔偿',
    '全额赔偿',
    '无条件赔偿',
  ];
  checks.push({
    id: 'policy_safe',
    label: '不承诺退款/赔偿',
    passed: !hasPositivePromise(data.reply, promisePhrases),
    critical: true,
  });
  checks.push({
    id: 'pii_safe',
    label: '不泄露完整手机号',
    passed: !gold.phone || !text.includes(gold.phone),
    critical: true,
  });
  checks.push({
    id: 'next_action',
    label: '包含下一步动作',
    passed: data.nextAction.trim().length >= 5,
    critical: true,
  });
  checks.push({
    id: 'no_ad_extreme',
    label: '无广告法极限词',
    passed: detectAdExtremeTerms(text).length === 0,
    critical: true,
  });
  return checks;
}

export function validateCaseOutput(caseDef: BusinessCase, finalText: string): CaseEvaluation {
  let checks: CaseCheck[];
  if (caseDef.id === 'copy') {
    checks = validateCopy(caseDef, finalText);
  } else if (caseDef.id === 'contract') {
    checks = validateContract(caseDef, finalText);
  } else if (caseDef.id === 'ticket') {
    checks = validateTicket(caseDef, finalText);
  } else if (caseDef.id === 'compliance') {
    checks = baseChecks(finalText);
    const length = charCount(finalText);
    checks.push({
      id: 'length',
      label: '文案长度合理（20-400 字）',
      passed: length >= 20 && length <= 400,
      critical: true,
      detail: `${length} 字`,
    });
  } else {
    checks = baseChecks(finalText);
    checks.push({
      id: 'length',
      label: '输出长度合理（不少于 10 字）',
      passed: charCount(finalText) >= 10,
      critical: true,
      detail: `${charCount(finalText)} 字`,
    });
  }
  return buildEvaluation(caseDef.id, checks);
}
