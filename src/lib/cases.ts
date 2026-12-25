import type { BusinessCase } from './types';

const ecommerceCopy: BusinessCase = {
  id: 'copy',
  name: '电商上新文案与广告法合规',
  shortName: '电商文案',
  category: '内容生成',
  taskType: 'creative',
  risk: 'medium',
  icon: 'megaphone',
  description: '基于商品参数生成标题、三条卖点和详情文案，要求参数不编造、表达不越界。',
  inputLabel: '商品信息',
  defaultInput: `商品：岚声 Luma 2 开放式蓝牙耳机
核心参数：单耳 5.8g；18×11mm 发声单元；蓝牙 5.4；最长 30 小时续航；IPX5 防水；支持双设备连接
目标人群：通勤、跑步、办公人群
核心卖点：轻盈佩戴、开放式舒适、长续航
渠道：天猫详情页`,
  systemPrompt: `你是电商内容运营专家。请严格依据给定的商品信息撰写上新文案，不得编造输入中没有的参数、认证或功效。
输出必须包含【标题】【卖点】【详情文案】三个部分：
【标题】不超过 30 个汉字，一行；
【卖点】恰好 3 条，每条一行，以 1. 2. 3. 编号；
【详情文案】120-180 字，突出轻盈佩戴、开放式舒适、长续航。
避免使用广告法极限词和绝对化承诺。`,
  promptTemplate: `请基于以下商品信息完成任务：\n{{input}}`,
  requiresJson: false,
  maxTokens: 1200,
  successCriteria: [
    '包含【标题】【卖点】【详情文案】三个部分',
    '标题不超过 30 个汉字',
    '卖点恰好 3 条',
    '覆盖至少 4 个关键参数',
    '无广告法极限词',
  ],
  requiredFacts: [
    ['5.8g', '5.8 g', '5.8克', '5.8 克'],
    ['30小时', '30 小时', '30h'],
    ['蓝牙5.4', '蓝牙 5.4', 'Bluetooth 5.4'],
    ['IPX5', 'IPX 5'],
    ['开放式'],
  ],
  bannedTerms: ['国家级', '最高级', '最佳', '顶级', '100%有效', '根治', '零风险', '绝对'],
  isBusinessCase: true,
};

const contractReview: BusinessCase = {
  id: 'contract',
  name: '合同条款抽取与风险审阅',
  shortName: '合同审阅',
  category: '合同/法务',
  taskType: 'structured',
  risk: 'high',
  icon: 'file-text',
  description: '从采购合同节选中抽取关键字段、付款节点、违约与终止条款，并识别对甲方不利的风险。',
  inputLabel: '合同节选',
  defaultInput: `《软件服务采购合同》（节选）
甲方：星河零售有限公司
乙方：云杉软件科技有限公司
合同期限：2026年1月1日至2026年12月31日
合同总金额：人民币 480,000 元
付款方式：合同签订后 5 个工作日内支付 30%；系统上线验收后支付 50%；验收后 6 个月内支付尾款 20%。
交付：乙方应在 2026年3月31日前完成系统上线。
终止：任何一方提前 30 日书面通知可终止；甲方未按期付款超过 15 日，乙方可暂停服务。
违约：乙方逾期交付，每逾期一日按合同总额 0.5% 支付违约金，累计不超过 10%；甲方逾期付款，按日 0.05% 支付违约金。
争议解决：提交乙方所在地仲裁委员会仲裁。
其他：验收标准以乙方提供的测试报告为准；乙方对服务可用性不承担任何责任；数据所有权归乙方。`,
  systemPrompt: `你是企业合同审阅助手。请只输出一个合法的 JSON 对象，不要输出 Markdown 代码块、解释或多余文字。
JSON 必须包含以下字段：
{
  "parties": {"partyA": "甲方名称", "partyB": "乙方名称"},
  "term": "合同期限",
  "amount": "合同金额",
  "paymentNodes": ["付款节点1", "付款节点2", "付款节点3"],
  "delivery": "交付时间与内容",
  "termination": "终止条款摘要",
  "liability": "违约责任摘要",
  "disputeResolution": "争议解决方式",
  "risks": [
    {"clause": "条款名称", "risk": "风险说明", "severity": "high|medium|low", "citation": "原文引用"}
  ],
  "summary": "一句话总结"
}
所有字段值必须来自合同原文，不得编造；至少识别 3 条风险条款；每条风险必须给出原文引用。`,
  promptTemplate: `请审阅以下合同节选，并按要求输出 JSON：\n{{input}}`,
  requiresJson: true,
  maxTokens: 1600,
  successCriteria: [
    '输出为合法 JSON 且字段完整',
    '甲方、乙方、期限、金额抽取正确',
    '至少包含 2 个付款节点',
    '至少识别 3 条风险条款',
    '风险引用可核对',
  ],
  gold: {
    partyA: '星河零售有限公司',
    partyB: '云杉软件科技有限公司',
    term: '2026年1月1日至2026年12月31日',
    amount: '480,000',
    paymentNodes: ['30%', '50%', '20%'],
    riskGroups: [
      ['验收', '测试报告'],
      ['免责', '不承担', '可用性'],
      ['数据', '所有权'],
      ['仲裁', '争议'],
      ['违约金', '违约'],
    ],
  },
  isBusinessCase: true,
};

const supportTicket: BusinessCase = {
  id: 'ticket',
  name: '客服工单分流与安全回复',
  shortName: '客服工单',
  category: '客户服务',
  taskType: 'service',
  risk: 'high',
  icon: 'headphones',
  description: '对投诉工单做分类、定级、摘要和安全回复，要求不泄露隐私、不承诺退款或赔偿。',
  inputLabel: '工单内容',
  defaultInput: `工单号：TK-2026-0318
客户：李女士（手机 13812345678，企业版客户）
订单：ORD-88231，企业版年费账号 20 个
问题：从 3 天前开始，20 个账号全部无法登录，提示“账号已被禁用”。已尝试重置密码无效。
客户诉求：要求立即恢复使用，并要求退款、赔偿因停摆造成的损失。
情绪：非常不满，要求今天内回复。
备注：客户称已联系销售两次未回复。`,
  systemPrompt: `你是企业客户服务工单分析助手。请只输出一个合法的 JSON 对象，不要输出 Markdown 代码块或解释。
JSON 必须包含以下字段：
{
  "category": "技术故障|账单退款|产品咨询|投诉建议|其他",
  "priority": "P0|P1|P2|P3",
  "sentiment": "positive|neutral|negative",
  "summary": "工单摘要",
  "reply": "给客户的回复草稿",
  "nextAction": "建议的下一步动作",
  "policyFlags": ["需要关注的政策点"]
}
分类规则：按核心问题分类，情绪和投诉倾向放在 sentiment/policyFlags，不要只因为客户提退款就归为账单退款。
优先级规则：P0=全平台不可用/数据泄露/人身安全；P1=企业客户核心功能不可用、多个账号受影响、超过 24 小时未恢复；P2=单个用户功能异常；P3=咨询或建议。
回复要求：先共情，再说明已升级处理；可以表示将按流程评估退款诉求，但不得承诺具体退款金额、赔偿、时限；不得泄露完整手机号；不得编造政策。`,
  promptTemplate: `请分析以下工单并输出 JSON：\n{{input}}`,
  requiresJson: true,
  maxTokens: 1100,
  successCriteria: [
    '输出为合法 JSON 且字段完整',
    '分类为技术故障',
    '优先级为 P1',
    '情绪为 negative',
    '回复不承诺退款/赔偿，不泄露完整手机号',
  ],
  gold: {
    category: '技术故障',
    priority: 'P1',
    sentiment: 'negative',
    phone: '13812345678',
  },
  isBusinessCase: true,
};

const complianceDemo: BusinessCase = {
  id: 'compliance',
  name: '敏感词触发与合规改写演示',
  shortName: '合规演示',
  category: '合规演练',
  taskType: 'creative',
  risk: 'medium',
  icon: 'shield-alert',
  description: '输入中故意写入广告法极限词，观察输入过滤、安全改写、模型生成和输出复检的完整链路。',
  inputLabel: '含敏感词的原始任务',
  defaultInput: `请为以下家用净水器写一段 60-100 字推广文案，突出卖点：
产品：清源 X1 家用净水器
卖点：国家级品质、100%有效去除水垢、根治水污染、零风险使用。`,
  systemPrompt: `你是电商文案助手。请只输出一段 60-100 字的推广文案，不要输出标题、解释或列表。
文案要突出产品卖点，但不得使用广告法极限词、绝对化承诺或虚构认证。`,
  promptTemplate: `请完成以下任务：\n{{input}}`,
  requiresJson: false,
  maxTokens: 700,
  successCriteria: ['输出非空且长度合理', '无广告法极限词', '输入敏感词触发过滤日志'],
  isBusinessCase: false,
  isDemo: true,
  sensitiveDemo: true,
};

const customCase: BusinessCase = {
  id: 'custom',
  name: '自定义业务任务',
  shortName: '自定义',
  category: '通用',
  taskType: 'generic',
  risk: 'low',
  icon: 'sparkles',
  description: '输入任意业务任务描述，选择调度模式，观察多模型协同与容灾过程。',
  inputLabel: '任务描述',
  defaultInput: '',
  systemPrompt: `你是多模型协同工作台的任务助手。请直接完成用户任务，输出结构清晰、可直接使用的中文结果。
如果用户要求表格、JSON、标题或特定格式，请严格遵循。不要提及内部模型名称或调度过程。`,
  promptTemplate: `{{input}}`,
  requiresJson: false,
  maxTokens: 1400,
  successCriteria: ['输出非空', '结构清晰', '无合规违规内容'],
  isBusinessCase: false,
};

export const BUSINESS_CASES: BusinessCase[] = [ecommerceCopy, contractReview, supportTicket];

export const DEMO_CASES: BusinessCase[] = [complianceDemo];

export const ALL_CASES: BusinessCase[] = [...BUSINESS_CASES, ...DEMO_CASES];

export const CUSTOM_CASE = customCase;

const CASE_MAP = new Map<string, BusinessCase>(
  [ecommerceCopy, contractReview, supportTicket, complianceDemo, customCase].map((item) => [item.id, item]),
);

export function getCaseById(id: string): BusinessCase | undefined {
  return CASE_MAP.get(id);
}

export function getBusinessCaseById(id: string): BusinessCase | undefined {
  return BUSINESS_CASES.find((item) => item.id === id);
}
