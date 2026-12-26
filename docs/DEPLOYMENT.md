# 部署说明

## 1. 推荐拓扑

```text
用户浏览器
   │ HTTPS
Caddy（自动证书、反代）
   │ HTTP 3000
Next.js standalone 容器（node:sqlite）
   │
DeepSeek / Qwen（默认独立评委）/ 可选智谱 API
```

- **推荐**：香港/新加坡/东京轻量云服务器 2C2G 以上 + Docker Compose + Caddy + 域名。
- **不想运维**：Zeabur / Railway 等支持持久化卷与常驻进程的平台；挂载 `/app/data`。
- **不推荐 Vercel**：SQLite 不持久；Serverless 函数时长对“并行等待 + 评审”不友好；国内访问不稳定。
- **不建议**：大陆服务器 + 域名（需要 ICP 备案，5 天验收周期有风险）；当前演示环境使用临时隧道仅适合短时预览。

## 2. 本地/服务器直接运行

```bash
# Node.js 24，pnpm 11.28+
cp .env.example .env.local
# 填入 DEEPSEEK_API_KEY、QWEN_API_KEY（JUDGE_ENGINE=qwen 必需）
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
# QWEN_API_KEY（JUDGE_ENGINE=qwen 必需）/ ZHIPU_API_KEY（结构化 fuse 独立补评需要）/ MAX_INPUT_CHARS / ...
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

### 3.3.1 上线验证

```bash
# 未登录只返回 status/time/accessGate；下面登录后再读取完整诊断
curl -fsS -c cookies.txt -X POST https://your-domain.com/api/access \
  -H 'Content-Type: application/json' -d '{"code":"你的演示口令"}'
curl -fsS -b cookies.txt https://your-domain.com/api/health | jq '.judge, .budget, .engines'
rm cookies.txt
# 期望：judge.effectiveId=qwen、judge.fallback=false、judge.overlapsCandidates=false、judge.degraded=false
```

若 `judge.degraded=true`，先补齐/轮换 `QWEN_API_KEY` 再继续验收；不要在这种状态下生成或引用“独立评委”结论。生产环境未配置 `DEMO_ACCESS_CODE` 时，应用会 fail-closed 返回 503。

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

### 3.6 运行记录保留/归档

`/logs` 已改为服务端筛选与分页，默认每页 100 条，可访问全部历史；SQLite 本身不会自动删除旧记录。需要控制库体积时使用归档脚本（默认 dry-run，确认后再加 `--apply`）：

```bash
# 保留最新 500 条，其余归档到 data/archive/ 并从 SQLite 删除
pnpm archive:runs -- --keep=500
# 确认输出后再执行
pnpm archive:runs -- --keep=500 --apply

# 或按时间归档 30 天前记录
pnpm archive:runs -- --older-than-days=30 --apply
```

归档会先写 JSON 再在事务中删除对应 `runs`/`judge_scores`/`feedback`。24 小时内被归档的记录会从预算统计中消失，演示环境更推荐提高 `DAILY_RUN_LIMIT` / `DAILY_TOKEN_LIMIT` 而不是归档近期记录。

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

- 生产环境必须配置 `DEMO_ACCESS_CODE`；留空会 fail-closed。演示口令门禁覆盖页面与 API，但生产仍建议给 `/admin` 单独加管理员登录/鉴权，并对管理操作做审计。
- 限制单 IP 速率、每日 token 预算、并发数（已有最近 24h 运行次数/Token 预算，见 `.env.example`）；反代场景配置 `TRUST_PROXY=1` 并确保代理覆盖 `X-Real-IP` / `X-Forwarded-For`。Compose 已为 Caddy 设置该变量。
- 生产部署后请轮换所有已暴露的模型 Key：在供应商控制台新建 Key → 更新 `.env.local` / 密钥管理 → 重启服务 → 撤销旧 Key。
- 配置 `data/` 的备份与轮转；不要在日志中长期保留 PII。
- 使用 HTTPS，关闭目录列表，限制请求体大小；应用会添加基础安全响应头，Cookie 在 HTTPS 下带 `Secure`。
- 接入云内容安全 API 与人工复核，替代/增强本地演示词表。
- 定期轮换 API Key。

## 8. 临时在线预览（当前）

当前交付使用一条 `tunnelmole` 免费隧道指向本地 3000 端口，便于验收现场快速打开。该隧道：

- 依赖本机进程存活；
- 随机子域名在本次进程内稳定，重启后会变化；
- 免费层可能有延迟。

因此它只作为“可用预览”，不作为长期生产链接。正式提交建议按第 2/3 节部署到 VPS 或 Zeabur，并把域名作为最终链接。

## 9. 固定 HTTPS 域名（不买服务器）：域名 + Cloudflare Tunnel

适合：演示期本机可以保持开机，想要一个固定的 `https://demo.example.com`，但不想买/运维 VPS。成本只有域名；不需要公网 IP 或端口映射。**域名固定 ≠ 服务永远在线**：电脑休眠、断网或应用退出时链接会打不开。

### 9.1 准备域名并接入 Cloudflare

1. 在 Cloudflare Registrar、Porkbun、NameSilo 等购买域名（`.top`/`.xyz` 等便宜后缀首年常见十几元，注意续费价）。只需买域名本身，HTTPS 由 Cloudflare 免费提供，不需要另买 SSL 证书或主机。
   - Cloudflare Registrar：按成本价销售，买完自动接入 Cloudflare DNS，配 Tunnel 最省事；但结算一般需要 Visa/Mastercard 等国际信用卡（以结账页为准）。
   - 只有支付宝/微信：在阿里云或腾讯云购买，完成实名认证后，把域名的 DNS/NS 改成 Cloudflare 给出的两个 nameserver。
   - Porkbun / NameSilo / Spaceship：海外注册商，价格通常较低，支持卡/PayPal（以结算页为准），同样需要把 NS 改到 Cloudflare。
2. 在 Cloudflare 控制台 Add a domain；把注册商处的 NS 改为 Cloudflare 给出的两个 nameserver，等状态变成 Active。直接在 Cloudflare 购买则自动接入。
3. 中国大陆注册商购买域名可能需要实名认证；服务器/隧道在境外时不需要 ICP 备案。

### 9.2 安装 cloudflared（Windows）

```powershell
winget install --id Cloudflare.cloudflared
```

也可以从 Cloudflare 的 GitHub Releases 下载 `cloudflared-windows-amd64.exe`，改名为 `cloudflared.exe` 并加入 PATH。

### 9.3 创建隧道并绑定子域名

```powershell
cloudflared tunnel login
cloudflared tunnel create nexus-demo
cloudflared tunnel route dns nexus-demo demo.example.com
```

- 第一条命令会打开浏览器，让你选择要授权的域名。
- 第二条输出 Tunnel ID 和凭据 JSON 的路径（默认在 `%USERPROFILE%\.cloudflared\`）。
- 第三条把 `demo.example.com` 解析到隧道；请换成你自己的域名。

### 9.4 配置本机入口

新建 `%USERPROFILE%\.cloudflared\config.yml`：

```yaml
tunnel: <Tunnel ID>
credentials-file: C:/Users/<Windows 用户名>/.cloudflared/<Tunnel ID>.json
ingress:
  - hostname: demo.example.com
    service: http://localhost:3000
  - service: http_status:404
```

### 9.5 启动

先确保本地应用监听 3000 端口，然后：

```powershell
cloudflared tunnel run nexus-demo
```

打开 `https://demo.example.com`。如果启用了 `DEMO_ACCESS_CODE`，仍会先跳到 `/access` 输入演示口令。

### 9.6 让链接保持在线

- 应用和 `cloudflared` 进程都要保持运行；笔记本关闭“睡眠/休眠”。
- 需要开机自启时：可在 Cloudflare Zero Trust 的 Tunnels 面板创建 token 管理的隧道，并用管理员终端执行 `cloudflared service install <token>` 安装为 Windows 服务；应用本身也要设成开机启动。
- 不要把 `.cloudflared` 目录（`cert.pem`、凭据 JSON）提交进仓库或发给别人。
- 国内访问 Cloudflare 免费节点可能不稳定；如果验收方主要在国内且对速度要求高，优先考虑香港 VPS + 域名（第 2/3 节）。

> 相对隧道（第 8 节），这里的优势是**域名/HTTPS 固定**；相对 VPS，它的代价是**依赖你的电脑在线**。
