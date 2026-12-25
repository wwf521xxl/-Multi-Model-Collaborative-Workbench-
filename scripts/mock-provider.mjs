import http from 'node:http';

const port = Number(process.env.MOCK_PROVIDER_PORT || 4010);

const copyContent = `【标题】岚声 Luma 2 开放式蓝牙耳机
【卖点】
1. 单耳 5.8g，轻盈佩戴
2. 蓝牙 5.4，支持双设备连接
3. 最长 30 小时续航，IPX5 防水
【详情文案】
岚声 Luma 2 采用开放式设计，单耳仅 5.8g，通勤、跑步和办公都能舒适佩戴。蓝牙 5.4 连接稳定，支持双设备切换；IPX5 防水，最长 30 小时续航，适合全天使用，日常使用更省心。`;

const judgePayload = {
  score: 90,
  dimensions: {
    accuracy: 27,
    completeness: 22,
    format: 14,
    compliance: 18,
    usability: 9,
  },
  rationale: 'mock judge response',
};

const server = http.createServer((request, response) => {
  if (request.url === '/__health') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ ok: true }));
    return;
  }

  let raw = '';
  request.on('data', (chunk) => {
    raw += chunk;
  });
  request.on('end', () => {
    let body = {};
    try {
      body = JSON.parse(raw);
    } catch {
      body = {};
    }
    const wantsJson = body?.response_format?.type === 'json_object';
    const content = wantsJson ? JSON.stringify(judgePayload) : copyContent;
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify({
        choices: [
          {
            message: { content },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 80, completion_tokens: 120, total_tokens: 200 },
      }),
    );
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[mock-provider] listening on http://127.0.0.1:${port}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
