# 部署说明

## 1. 推荐拓扑

```text
用户浏览器
   │ HTTPS
Caddy（自动证书、反代）
   │ HTTP 3000
Next.js standalone 容器（node:sqlite）
   │
DeepSeek / 可选 Qwen / 智谱 API
```

- **推荐**：香港/新加坡/东京轻量云服务器 2C2G 以上 + Docker Compose + Caddy + 域名。
- **不想运维**：Zeabur / Railway 等支持持久化卷与常驻进程的平台；挂载 `/app/data`。
- **不推荐 Vercel**：SQLite 不持久；Serverless 函数时长对“并行等待 + 评审”不友好；国内访问不稳定。
- **不建议**：大陆服务器 + 域名（需要 ICP 备案，5 天验收周期有风险）；当前演示环境使用临时隧道仅适合短时预览。

## 2. 本地/服务器直接运行

```bash
# Node.js 24，pnpm 11.28+
cp .env.example .env.local
# 填入 DEEPSEEK_API_KEY
pnpm install
pnpm build
pnpm start            # 监听 3000
```

或 standalone：

```bash
pnpm build
pnpm start:standalone # node .next/standalone/server.js
```

生产环境建议前面放 Nginx/Caddy 做 HTTPS 与反向代理；SSE 需要关闭响应缓冲（`X-Accel-Buffering: no` 已在接口中设置，Nginx 侧建议 `proxy_buffering off;`）。

## 3. Docker Compose

### 3.1 准备

```bash
cp .env.example .env
# 编辑 .env：
# DEEPSEEK_API_KEY=sk-...
# DOMAIN=your-domain.com
# 其他可选：QWEN_API_KEY / ZHIPU_API_KEY / MAX_INPUT_CHARS / ...
```

把域名 A 记录指向服务器公网 IP；服务器安全组开放 80/443。

### 3.2 启动

```bash
docker compose up -d --build
docker compose logs -f app
```

- `app`：Next standalone 服务，内部端口 3000；`data/` 挂载为持久卷。
- `caddy`：自动申请 HTTPS 证书，反代到 `app:3000`；`DOMAIN` 来自 `.env`。
- 首次构建时，`data/experiments.json` 与 `data/workbench.sqlite` 会被复制到镜像；**Compose 的 `./data` 挂载会覆盖镜像里的 data**，因此请把需要保留的数据放到宿主机 `./data`。

### 3.3 发布实验数据 / 日志

推荐在宿主机 `./data` 放入：

- `experiments.json`：报告/对比页数据。
- `workbench.sqlite`：历史运行记录（推荐，`/logs` 才有演示数据）。

仓库的 `data/` 目录已经包含本次实验生成的 `experiments.json` 与 `workbench.sqlite` 种子；直接把该目录复制到服务器即可。生产环境如果不想带演示日志，可只保留 `experiments.json`，让日志从零开始。

如果从本地复制 SQLite，请先 checkpoint，避免 WAL 未合并：

```bash
node --input-type=module -e "import {DatabaseSync} from 'node:sqlite'; const db=new DatabaseSync('data/workbench.sqlite'); db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); db.close();"
```

生产上可以只放 `experiments.json`，让日志从零开始积累；或每次发布时带上已 checkpoint 的 DB。

### 3.4 更新

```bash
git pull
docker compose up -d --build
```

### 3.5 备份

```bash
# 简单备份（先 checkpoint）
node --input-type=module -e "import {DatabaseSync} from 'node:sqlite'; const db=new DatabaseSync('data/workbench.sqlite'); db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); db.close();"
tar czf backup-$(date +%F).tgz data/
```

## 4. Zeabur / Railway（无服务器方案）

1. 连接 GitHub 仓库。
2. 设置环境变量：`DEEPSEEK_API_KEY`、`QWEN_API_KEY`、`JUDGE_ENGINE=qwen`、`REASONING_EFFORT=low`、`DATABASE_PATH=/app/data/workbench.sqlite`。
3. 挂载持久化卷到 `/app/data`，放入 `experiments.json` 与可选 `workbench.sqlite`。
4. 启动命令使用 `node .next/standalone/server.js` 或 `pnpm start`（取决于平台构建方式）。
5. 绑定平台子域名（自带 HTTPS），或绑定自定义域名。

> 平台会不定时回收实例；SQLite 在持久卷上，日志与反馈不丢。SSE 需要平台支持长连接。

## 5. 环境变量

见 `.env.example`。最少需要：

```env
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_FLASH_MODEL=deepseek-flash
DEEPSEEK_PRO_MODEL=deepseek-v4-pro
JUDGE_ENGINE=qwen
REASONING_EFFORT=low
```

可选：

```env
QWEN_API_KEY=
QWEN_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
QWEN_MODEL=qwen-plus
ZHIPU_API_KEY=
ZHIPU_BASE_URL=https://open.bigmodel.cn/api/paas/v4
ZHIPU_MODEL=glm-4-flash
DATABASE_PATH=/app/data/workbench.sqlite
MAX_INPUT_CHARS=12000
CIRCUIT_FAILURE_THRESHOLD=3
CIRCUIT_OPEN_MS=30000
RUN_RATE_LIMIT=30
RUN_RATE_WINDOW_MS=60000
DEMO_ACCESS_CODE=change-me
DAILY_RUN_LIMIT=300
DAILY_TOKEN_LIMIT=1000000
```

## 6. 域名与 HTTPS

- Caddyfile 使用 `{$DOMAIN}` 环境变量；Compose 会从 `.env` 注入。
- 如果暂时没有域名：可先在本地/服务器用 `http://IP:3000` 做功能验收，但不建议把 3000 端口裸露在公网。也可以用 DuckDNS 等免费二级域名（如 `xxx.duckdns.org`）解析到服务器 IP，同样能被 Caddy 自动申请证书；这类免费域名稳定性一般，适合临时验收。
- 服务器在大陆境外时域名无需 ICP 备案；解析生效后把 `DOMAIN=xxx` 写进 `.env` 再启动 Compose 即可。
- 免费临时预览：本次交付使用 `tunnelmole` 临时隧道；免费隧道会限速、随机地址在会话到期后变化，仅用于演示，长期验收请按本文部署。
- 当前演示环境已通过 `DEMO_ACCESS_CODE` 启用 `/access` 口令门禁；部署到新环境时请设置自己的口令并重新生成授权 Cookie。

## 7. 安全清单（生产）

- 演示环境已启用统一演示口令门禁（`DEMO_ACCESS_CODE`，覆盖页面与 API）；生产仍建议给 `/admin` 单独加管理员登录/鉴权，并对管理操作做审计。
- 限制单 IP 速率、每日 token 预算、并发数（已有最近 24h 运行次数/Token 预算，见 `.env.example`）。
- 生产部署后请轮换所有已暴露的模型 Key：在供应商控制台新建 Key → 更新 `.env.local` / 密钥管理 → 重启服务 → 撤销旧 Key。
- 配置 `data/` 的备份与轮转；不要在日志中长期保留 PII。
- 使用 HTTPS，关闭目录列表，限制请求体大小。
- 接入云内容安全 API 与人工复核，替代/增强本地演示词表。
- 定期轮换 API Key。

## 8. 临时在线预览（当前）

当前交付使用一条 `tunnelmole` 免费隧道指向本地 3000 端口，便于验收现场快速打开。该隧道：

- 依赖本机进程存活；
- 随机子域名在本次进程内稳定，重启后会变化；
- 免费层可能有延迟。

因此它只作为“可用预览”，不作为长期生产链接。正式提交建议按第 2/3 节部署到 VPS 或 Zeabur，并把域名作为最终链接。
