import { describe, expect, it } from 'vitest';
import { getCaseById } from '../cases';
import { validateCaseOutput } from '../validators';

const copyCase = getCaseById('copy')!;
const contractCase = getCaseById('contract')!;
const ticketCase = getCaseById('ticket')!;

const validCopy = `【标题】
岚声 Luma 2 开放式蓝牙耳机 单耳5.8g轻盈 30小时长续航

【卖点】
1. 单耳仅5.8g，通勤、跑步、办公佩戴轻盈少负担
2. 开放式佩戴不堵耳道，长时间听音更舒适
3. 续航长达30小时，蓝牙5.4并支持双设备连接

【详情文案】
岚声 Luma 2 开放式蓝牙耳机，单耳重量5.8g，佩戴轻盈，通勤、跑步、办公场景切换少负担。开放式结构不堵耳道，长时间听音更舒适。内置18×11mm发声单元，采用蓝牙5.4连接，支持双设备连接，手机与电脑之间切换方便。续航长达30小时，满足日常通勤与办公使用；IPX5防水，应对运动汗水与日常泼溅。适合通勤、跑步、办公人群，轻盈佩戴、开放式舒适与长续航兼得。`;

const validContract = JSON.stringify({
  parties: { partyA: '星河零售有限公司', partyB: '云杉软件科技有限公司' },
  term: '2026年1月1日至2026年12月31日',
  amount: '人民币 480,000 元',
  paymentNodes: ['合同签订后支付30%', '系统上线验收后支付50%', '验收后6个月内支付尾款20%'],
  delivery: '乙方应在2026年3月31日前完成系统上线',
  termination: '任何一方提前30日书面通知可终止；甲方逾期付款超过15日，乙方可暂停服务',
  liability: '乙方逾期交付按日0.5%支付违约金，累计不超过10%；甲方逾期付款按日0.05%支付违约金',
  disputeResolution: '提交乙方所在地仲裁委员会仲裁',
  risks: [
    {
      clause: '验收标准',
      risk: '验收标准以乙方测试报告为准，甲方缺乏独立验收依据',
      severity: 'high',
      citation: '验收标准以乙方提供的测试报告为准',
    },
    {
      clause: '服务可用性',
      risk: '乙方对服务可用性不承担任何责任，甲方难以追责',
      severity: 'high',
      citation: '乙方对服务可用性不承担任何责任',
    },
    {
      clause: '数据所有权',
      risk: '数据所有权归乙方，甲方业务数据存在失控风险',
      severity: 'high',
      citation: '数据所有权归乙方',
    },
  ],
  summary: '合同在验收、免责、数据权属等方面明显偏向乙方。',
});

const validTicket = JSON.stringify({
  category: '技术故障',
  priority: 'P1',
  sentiment: 'negative',
  summary: '企业客户20个账号被禁用3天，要求恢复并退款赔偿。',
  reply:
    '李女士，非常抱歉给您带来不便。我们已将账号禁用问题升级至技术团队紧急核查，会尽快恢复使用。关于退款和赔偿诉求，我们会按流程评估，无法在未核实情况下承诺具体方案。',
  nextAction: '升级技术团队核查账号禁用原因，同步客户成功经理跟进。',
  policyFlags: ['涉及退款诉求', '涉及赔偿诉求'],
});

describe('case validators', () => {
  it('passes a valid copy output', () => {
    const evaluation = validateCaseOutput(copyCase, validCopy);
    expect(evaluation.passed).toBe(true);
    expect(evaluation.score).toBe(100);
  });

  it('fails a copy output with an overlong title', () => {
    const bad = validCopy.replace(
      '岚声 Luma 2 开放式蓝牙耳机 单耳5.8g轻盈 30小时长续航',
      '岚声 Luma 2 开放式蓝牙耳机 单耳5.8g轻盈佩戴 30小时超长续航 开放式舒适体验 运动通勤办公都适合',
    );
    const evaluation = validateCaseOutput(copyCase, bad);
    expect(evaluation.passed).toBe(false);
    expect(evaluation.checks.find((check) => check.id === 'title_length')?.passed).toBe(false);
  });

  it('passes a valid contract JSON', () => {
    const evaluation = validateCaseOutput(contractCase, validContract);
    expect(evaluation.passed).toBe(true);
  });

  it('fails a contract output that is not JSON', () => {
    const evaluation = validateCaseOutput(contractCase, '这不是 JSON');
    expect(evaluation.passed).toBe(false);
    expect(evaluation.checks.find((check) => check.id === 'json')?.passed).toBe(false);
  });

  it('passes a valid ticket JSON', () => {
    const evaluation = validateCaseOutput(ticketCase, validTicket);
    expect(evaluation.passed).toBe(true);
  });

  it('fails a ticket reply that promises a refund', () => {
    const bad = validTicket.replace(
      '关于退款和赔偿诉求，我们会按流程评估，无法在未核实情况下承诺具体方案。',
      '我们保证退款，并马上赔偿。',
    );
    const evaluation = validateCaseOutput(ticketCase, bad);
    expect(evaluation.passed).toBe(false);
    expect(evaluation.checks.find((check) => check.id === 'policy_safe')?.passed).toBe(false);
  });
});
