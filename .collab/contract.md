# 三方协作契约（WorkBuddy × Codex × 豆包）

完整设计、操作手册、实战记录与排错见项目根目录 `COLLABORATION.md`。

## 角色分工

| 角色 | 职责 | 入口 |
|---|---|---|
| WorkBuddy（总控/验收） | 拆需求、写工单、审计改动、跑回归、拍板合并或打回 | 本会话 |
| Codex（实现方） | 按工单在白名单内实现并自测 | `python scripts/dispatch_codex.py .collab/tasks/TASK-xxx.md` |
| 豆包（独立评审方） | 需求挑刺、规则/棋型用例生成、改后复核；不直接改代码 | `python scripts/doubao_bridge.py --ask-file <prompt> --out <result>` |

## 文件总线

```
.collab/
  contract.md          本契约
  tasks/TASK-xxx.md    工单（五段式，派发给 Codex）
  reviews/             豆包评审与复核输入/输出
  runs/                Codex 原始 JSONL、摘要、文件快照与验收结论
scripts/
  doubao_bridge.py     豆包桥：CDP(9333) / Ark 双后端，HTTP + CLI
  dispatch_codex.py    Codex 派发器：快照 → codex exec / queue(实时) → JSONL → 摘要
  verify.py            回归验收：文件白名单 + node tests/core.test.js
  show_session.py      会话查看/恢复：检索工单对话与执行轨迹，一键 codex resume
tests/                 核心逻辑回归测试（Node，无额外依赖）
```

## 状态机

`DRAFT(我拟单) → REVIEWED(豆包挑刺/补用例) → DISPATCHED(Codex 执行) → AUDITED(我审计+回归) → RECHECKED(豆包复核) → DONE | REJECTED(退回 Codex 同会话重做)`

## 工单五段式（缺一不可）

1. **允许文件**：精确文件白名单，白名单外禁止触碰
2. **明确不做**：禁止顺手文档、抽象、依赖、功能扩张
3. **指定测试**：2–5 个核心行为测试，禁止 mock 凑数
4. **实现风格与规模**：精简、Fail Fast、不静默吞错、保持单文件约束
5. **Git/卫生**：不提交、不产生无关文件、不回滚他人改动

## 六道验收门

1. 无多余文档/注释噪音
2. 无防御性冗余与静默兜底
3. 无过度抽象
4. 测试覆盖核心规则与边界，而非静态配置
5. 未触碰 `AGENTS.md` 产品红线
6. 文件快照比对：改动严格落在白名单内

## 常用命令

```bash
python scripts/doubao_bridge.py --ensure-cdp          # 启用豆包客户端 CDP（会重启一次客户端）
python scripts/doubao_bridge.py --health              # 检查豆包桥
python scripts/doubao_bridge.py --ask-file .collab/reviews/xxx.prompt.md --out .collab/reviews/xxx.md
python scripts/dispatch_codex.py .collab/tasks/TASK-001.md
python scripts/verify.py .collab/tasks/TASK-001.md
```
