# WorkBuddy × Codex × 豆包 三方协作链路

本文记录这套协作链路的设计、组件、操作手册、首次实战与排错经验。它是链路的**说明文档**；可执行契约见 `AGENTS.md` 与 `.collab/contract.md`。

---

## 1. 为什么这么设计

三个角色各有所长，但没有可靠的实时三方会话通道，也不该为了协作把单文件游戏改造成多服务工程。因此采用**异步流水线 + 文件总线**：

- 不让三方"同时改同一份代码"，避免竞态与互相覆盖
- 不让评审方直接改代码，保留独立第二意见
- 每次改动都有可复现的输入（工单）、输出（代码）与证据（快照、测试、评审记录）
- 所有角色读写同一组本地文件，任何一轮都可回溯、可打回重做

核心原则：**总控定标准，AI 各司其职，机器可验证的才接受。**

| 角色 | 定位 | 职责 | 不做 |
|---|---|---|---|
| WorkBuddy（我） | 总控 / 验收 | 拆需求、校准用例、写五段式工单、审计改动、跑回归、拍板合并或打回 | 不直接大段改实现代码 |
| Codex | 实现方 | 按工单白名单实现与自测，产出代码与执行日志 | 不改白名单外文件、不顺手加文档 |
| 豆包 | 独立评审方 | 需求挑刺、规则/棋型用例设计、改后复核 | 不修改任何项目文件 |

---

## 2. 架构与数据流

```
老登(需求)
   │
   ▼
WorkBuddy ── 评审请求 ──► 豆包桥(CDP 9333) ──► 豆包客户端 ──► .collab/reviews/R*.md
   │                                                                 │
   ├── 校准用例 + 写五段式工单 ──────────────────────────────────────┘
   ▼
.collab/tasks/TASK-*.md
   │
   ▼
dispatch_codex.py ──► codex exec ──► 代码改动 + .collab/runs/*.jsonl / *.after.json
   │
   ▼
verify.py（before/after 快照白名单 + node tests/core.test.js + 单文件红线）
   │
   ├── PASS ──► 豆包桥复核 ──► .collab/reviews/R*.md ──► 交付
   └── FAIL ──► codex exec resume <SESSION_ID> 打回重做
```

**文件总线 `.collab/`**

| 目录/文件 | 用途 |
|---|---|
| `contract.md` | 角色分工、状态机、五段式工单、六道验收门 |
| `tasks/TASK-xxx.md` | 派发给 Codex 的工单 |
| `reviews/` | 豆包的评审输入（`*.prompt.md`）与输出（`R*.md`） |
| `runs/` | `*.before.json` / `*.after.json` 快照、`*.jsonl` 原始日志、`*.summary.md`、`*.audit.md` |

状态机：`DRAFT → REVIEWED → DISPATCHED → AUDITED → RECHECKED → DONE | REJECTED`

---

## 3. 契约层

### 3.1 `AGENTS.md` 红线

- **产品红线**：`五子棋.html` 必须保持单文件 HTML/CSS/JS、无外部依赖、双击即玩；保留全部既有玩法（标准/禁手连珠/反五子棋/双人同屏）、四档 AI、6 关闯关、棋谱复盘、音效与移动端适配。
- **协作红线**：只改工单白名单内文件；禁止顺手新增 `.md`、过度抽象、宽泛 `catch` 静默吞错；不执行 git 操作；测试/脚本/协作记录不参与游戏运行时。

### 3.2 五段式工单（缺一不可）

1. **允许文件**：精确白名单，白名单外一律不动
2. **明确不做**：禁止文档、抽象、依赖、功能扩张
3. **指定测试**：2–5 个核心行为测试，禁止 mock 凑数
4. **实现风格与规模**：精简、Fail Fast、不静默回退、守住单文件约束
5. **Git / 卫生**：不提交、不产生无关文件、不回滚他人改动

### 3.3 六道验收门

1. 无多余文档与注释噪音
2. 无防御性冗余与静默兜底
3. 无过度抽象
4. 测试覆盖核心规则、边界与不变量
5. 未触碰 `AGENTS.md` 产品红线
6. 执行前后文件快照比对，改动严格落在白名单内

---

## 4. 可编程桥

### 4.1 豆包桥 `scripts/doubao_bridge.py`

**原理**：以 `--remote-debugging-port=9333` 及抗节流参数重启豆包客户端，复用其已登录态；Playwright `connect_over_cdp` 接管 CEF 页面，向输入框写入 prompt、回车发送、轮询回复完成后提取正文并落盘。零 API 费用。

```bash
python scripts/doubao_bridge.py --ensure-cdp     # 重启客户端并开启 CDP（会短暂关闭当前窗口）
python scripts/doubao_bridge.py --health         # 检查 CDP 与聊天页
python scripts/doubao_bridge.py --inspect        # 列出页面、输入框、按钮结构
python scripts/doubao_bridge.py --probe          # 发测试消息并 dump 回复 DOM（校准用）
python scripts/doubao_bridge.py --ask-file .collab/reviews/R1.prompt.md --out .collab/reviews/R1.md
python scripts/doubao_bridge.py --serve --port 15733   # HTTP 服务：GET /health, POST /ask
```

**实测 DOM 锚点**（客户端改版时需用 `--inspect` / `--probe` 重新校准）：

| 元素 | 选择器 |
|---|---|
| 聊天页 | `chrome://doubao-chat/chat*`（或 `doubao.com/chat*`，排除 `agent-explore`） |
| 输入框 | `[data-testid="chat_input"] [contenteditable="true"]` / `.tiptap.ProseMirror` |
| 回复正文 | `[data-testid="message_text_content"]`（取最后一个） |

**双后端**：默认 `cdp`；`--backend ark` 走火山引擎 Ark OpenAI 兼容接口，需环境变量 `ARK_API_KEY`（可选 `ARK_MODEL_ID`、`ARK_BASE_URL`）。密钥只存环境变量，不落任何文件。

**关键实现点**：
- Windows 下启动客户端必须带 `DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP`，否则命令结束时客户端会被任务管理一并回收
- 客户端启动参数需带 `cwd=os.path.dirname(exe)`，路径候选含 `AppData\Local\Doubao\Application\app\Doubao.exe`
- 生成状态判定只认可见的「停止生成 / 正在生成 / 正在回复」，避免正文里出现「思考中」等词造成误判；长输入超阈值且已有稳定文本时返回文本并打印 WARN，不中断链路

### 4.2 Codex 派发器 `scripts/dispatch_codex.py`

两种模式共用同一套「白名单解析 → before/after 快照 → JSONL → summary」流程：

```bash
# 模式 A：headless 一次性执行（默认，适合无人值守批量跑）
python scripts/dispatch_codex.py .collab/tasks/TASK-001.md

# 模式 B：实时队列模式（推荐，工单与 Codex 过程实时滚动在 Codex 桌面 App 会话里）
python scripts/dispatch_codex.py --queue <APP_THREAD_ID> .collab/tasks/TASK-003.md
```

**模式 B 原理与前置条件**：先在 Codex 桌面 App 里开一个会话并发一条消息（空会话尚未落盘，需在 `~/.codex/state_5.sqlite` 的 `threads` 表出现 `source='vscode'` 记录），拿到它的 UUID 后 `codex queue --thread <ID> --message <工单>`。App 自己的 app-server 持有该会话的 writer 并自动消费队列，因此**无需 `--resume`、无需另起 daemon**，工单与 Codex 的每一步都会实时出现在 App 界面。派发器以 rollout 字节偏移增量读取新增事件，等到对应工单的 `task_complete` 后落盘 `*.jsonl` 与 `*.summary.md`（`mode: queue-live`）。

不通过时用同一会话打回：`codex exec resume "<SESSION_ID>"`，或继续 `codex queue --thread <ID> --message "<打回意见>"`。

限制：单条 `--message` 受 Windows 命令行长度限制，工单控制在 7000 字符内；`show_session.py` 已兼容 `exec` 与 `queue-live` 两种事件格式。

### 4.3 验收器 `scripts/verify.py`

```bash
python scripts/verify.py .collab/tasks/TASK-001.md
```

对比 `before` 与 `after` 快照判定越界（不受后续维护脚本干扰），跑 `node tests/core.test.js`，检查 `五子棋.html` 不含 `<script src=` / `<link rel="stylesheet"`，输出 `*.audit.md`。

### 4.4 会话查看/恢复器 `scripts/show_session.py`

`dispatch_codex.py` 用 `codex exec` 无界面运行，所以 Codex 交互窗口里看不到对话；但每次执行都会落盘为原生 rollout（`~/.codex/sessions/YYYY/MM/DD/rollout-...-<session_id>.jsonl`），本脚本负责一键检索与恢复：

```bash
python scripts/show_session.py                       # 列出所有工单会话与 session_id
python scripts/show_session.py TASK-002              # 查看工单输入 + Codex 过程消息 + 执行轨迹
python scripts/show_session.py TASK-002 --only messages  # 只看工单与 Codex 回复
python scripts/show_session.py TASK-002 --full       # 展开命令输出与推理片段
python scripts/show_session.py --path TASK-002       # 打印原生 rollout 文件路径
python scripts/show_session.py --resume              # 恢复最近一轮工单会话（交互 TUI）
python scripts/show_session.py --resume TASK-001     # 恢复指定工单
python scripts/show_session.py --resume TASK-001 --command  # 只打印恢复命令，不启动
```

也接受任意 session UUID；恢复时自动检测 CLI 是否支持 `--include-non-interactive`（headless `exec` 会话在部分版本需要该参数才能被 `resume` 定位），并复用 `dispatch_codex.resolve_codex()` 避开 Windows `codex.cmd` 的 WinError 2。

---

## 5. 端到端操作手册

首次启用（只需一次）：

```bash
python -m pip install playwright              # 仅 Python 库，不装浏览器
python scripts/doubao_bridge.py --ensure-cdp  # 重启豆包客户端，开启 CDP
python scripts/doubao_bridge.py --health
```

跑一轮完整协作：

```bash
# 1. 豆包评审（prompt 中附 README、AGENTS.md 与核心代码片段）
python scripts/doubao_bridge.py --ask-file .collab/reviews/R1.prompt.md --out .collab/reviews/R1.md --timeout 300

# 2. 总控校准用例，写 .collab/tasks/TASK-xxx.md（五段式）

# 3. 派发 Codex
python scripts/dispatch_codex.py .collab/tasks/TASK-xxx.md

# 4. 审计与回归
python scripts/verify.py .collab/tasks/TASK-xxx.md

# 5. 豆包复核（把评审、工单、验收结论、测试源码拼成 R2.prompt.md）
python scripts/doubao_bridge.py --ask-file .collab/reviews/R2.prompt.md --out .collab/reviews/R2.md --timeout 300
```

---

## 6. 实战记录：TASK-001

**目标**：在不破坏单文件约束的前提下，建立核心规则可测试基座与 5 项回归用例，不改游戏规则与 AI 算法。

| 阶段 | 结果 |
|---|---|
| 豆包评审 `R1.md` | 给出 3 项优先级（禁手边界、可测试性、反五子棋 AI）与 5 个用例 |
| 总控校准 | 发现豆包「四三可胜」用例实际直接连五、「长连禁手」起始局面已五连，重构成合法棋盘后写入工单 |
| Codex 实现 | 122s，session `01a2abb5-c9ea-7de3-8234-2c687e360faa`；`五子棋.html` IIFE 末尾新增 1 行 `window.__GOMOKU_CORE__` 导出；新增 `tests/core.test.js`（约 70 行 DOM stub，Node 内置 assert/fs/vm） |
| 总控验收 | `5/5 core tests passed`，白名单仅 2 个文件，单文件红线 PASS |
| 豆包复核 `R2.md` | 确认用例匹配规则意图、风险可控；建议下一轮补复合棋型禁手判定 |

**校准后的 5 个核心用例**（`idx = r*15+c`，黑=1 / 白=2）：

1. 禁手连珠·四三可胜：黑 `(7,5)(7,6)(7,7)(6,8)(8,8)`、白 `(7,4)`，黑落 `(7,8)` → 合法且无禁手
2. 禁手连珠·长连禁手：黑 `(7,6)(7,7)(7,8)(7,9)(7,11)`、白 `(7,5)(7,12)`，黑落 `(7,10)` → `overline`
3. 反五子棋·连五判负：白 `(7,5)..(7,8)`、黑 `(7,4)`，白落 `(7,9)` → `loss`，黑胜
4. 标准连五获胜：黑 `(7,5)..(7,8)`、白 `(7,4)`，黑落 `(7,9)` → `win`
5. 大师 AI 必防点：同上局面轮白搜索 → 返回 `(7,9)`

### TASK-002：获胜动效、连线方向标注、对战次数统计

| 阶段 | 结果 |
|---|---|
| 豆包评审 `R3.md` | 指出复盘残留、反五连线、统计误触发与旧存档兼容风险 |
| 总控拆单 | 校准统计口径：所有模式终局计 1 局，双人同屏不计玩家胜负，闯关计玩家胜/负，独立 key `gomoku_match_stats_v1` |
| Codex 实现 | 805s，session `01a2abcf-b4eb-7f80-9f12-256e803e698a`；新增内联 SVG 连线覆盖层、描线/棋子弹跳动效（含 `prefers-reduced-motion`）、`describeWinningLine` / `classifyMatchOutcome` / `parseMatchStats` 三个纯函数、header「累计对战」指标 |
| 总控验收 | `10/10 core tests passed`，白名单 3 文件（含 README 3 条功能说明），单文件红线 PASS；人工审计通过 |
| 豆包复核 `R4.md` | 误报「闯关胜利不走 `finishGame` 导致漏统计」；总控核实调用链后驳回，无需打回 |

---

## 7. 排错速查

| 现象 | 原因 | 处理 |
|---|---|---|
| `codex` 在 Python 中 `WinError 2` | Windows 上 PATH 命中的是 `codex.CMD`，`CreateProcess` 不能直接执行 | `resolve_codex()` 优先取 vendor 目录下的 `codex.exe` |
| `Not inside a trusted directory` | 项目本地非 git 仓库 | 命令加 `--skip-git-repo-check` |
| CDP 端口起不来 / 几秒后消失 | 子进程随父任务被回收，或缺少 `cwd` | 用 `DETACHED_PROCESS` 启动并设 `cwd` |
| `PAGES: 0` 但 `/json/list` 有空 URL 页 | 客户端刚启动，页面尚未导航 | 重跑 `--inspect`（内置 30s 等待） |
| 豆包问答超时但已回复 | 长 prompt 思考久，或生成标志误判 | 检查 `[data-testid="message_text_content"]` 最后一条；提高 `--timeout` |
| 验收误报总控脚本越界 | 用当前目录做白名单比对 | 固化为执行后即刻快照 `*.after.json` |
| 客户端改版后找不到输入框/回复 | DOM 锚点变化 | `--inspect` + `--probe` 重新校准选择器 |
| 长 prompt 偶发未提交，轮询直到超时 | 富文本输入框未确认写入即回车 | `ask_cdp` 已加入「清空→写入→校验前 12 字→回车→校验已清空」最多 3 次重试 |
| 验收误报工单白名单文件越界 | 清单行尾括号说明被解析器当成文件名一部分 | 白名单行只写反引号路径，说明另起一行；`parse_allowed` 只取首个反引号内容 |
| 评审方基于代码片段误报缺陷 | 缺少完整调用链上下文 | 总控核实调用关系（如 `finishCampaignWin` 仅由 `finishGame` 调用）后驳回并写批注 |

---

## 8. 已知边界与后续扩展

- 豆包通道依赖本地客户端登录态；重启电脑后需重跑 `--ensure-cdp`。若需要无人值守的云端流水线，切 `--backend ark` 并配置 `ARK_API_KEY`。
- 单文件 HTML 的测试依赖 `tests/core.test.js` 中的轻量 DOM stub；未来若新增 UI 初始化路径，可能需同步补 stub。
- 下一轮建议：复合棋型（重叠活三、重叠四三、带长连干扰的三三）禁手判定与用例补齐；或按需求点单做棋谱导入导出、开局库、残局闯关等功能升级。
