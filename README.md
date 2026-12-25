# 五子棋 · 对弈与闯关

一个无需构建、直接用浏览器打开即可游玩的单文件五子棋游戏。自由对弈支持多种规则，闯关挑战沿用标准五子棋规则，玩家执黑棋、AI 执白棋。

## 在线试玩

在仓库的 `Settings -> Pages` 中将 `main` 分支根目录设为发布源，启用后访问：

https://efanpp.github.io/gomoku/

## 功能

- 15×15 标准棋盘，完整胜负与平局判定
- 自由对弈支持标准五子棋、禁手连珠、反五子棋与双人同屏
- 禁手连珠对黑棋执行三三、四四、长连禁手判定，白棋不受限，四三可以胜
- 反五子棋中率先连成五子（含长连）的一方判负，AI 评估目标同步反转
- 入门、进阶、高手、大师四档 AI 难度
- 6 关闯关模式，包含星级评价、关卡解锁与本地进度保存
- 棋型评分、双威胁判断与 Alpha-Beta 搜索 AI
- 棋谱记录每步坐标与落子方，支持上一步、下一步与返回当前复盘
- Web Audio API 合成落子音效，可随时静音，无外部音频文件
- 落点提示、悔棋、重开与胜利连线高亮
- 获胜时展示连线描线、棋子依次弹跳光环与结果卡入场动效，并遵循减少动态效果设置
- 自动识别并用方向与起止坐标标注横向、纵向或斜向五子连线
- 本地累计记录对战总局数、玩家胜局与和棋，重启后保留
- 适配桌面和手机屏幕
- 单文件 HTML/CSS/JS，无外部依赖

## 操作

- 自由对弈：先选择规则玩法；AI 玩法再选择难度，双人同屏由本地玩家轮流落子
- 闯关挑战：依次击败关卡棋手，用更少手数获得更高星级
- 提示：高亮推荐落点
- 悔棋：AI 玩法撤回玩家与 AI 的上一轮落子，双人同屏撤回上一回合
- 重开：重新开始当前对局
- 复盘：点击「上一步 / 下一步」查看棋谱，点击「返回当前」恢复实时对局
- 音效：点击设置面板右上角按钮切换落子声开关

## 本地运行

直接用浏览器打开 `五子棋.html`，或通过仓库根目录的 `index.html` 进入。

## 文件

- `五子棋.html`：完整游戏页面
- `index.html`：GitHub Pages 入口

## 三方协作开发（WorkBuddy × Codex × 豆包）

完整说明见 `COLLABORATION.md`（设计、操作手册、实战记录与排错）；可执行契约见 `AGENTS.md` 与 `.collab/contract.md`，文件总线位于 `.collab/`。

```bash
python scripts/doubao_bridge.py --ensure-cdp   # 首次启用豆包客户端 CDP（会重启一次客户端）
python scripts/doubao_bridge.py --health        # 检查豆包通道
python scripts/doubao_bridge.py --ask-file .collab/reviews/R1.prompt.md --out .collab/reviews/R1.md
python scripts/dispatch_codex.py .collab/tasks/TASK-001.md   # 派发五段式工单给 Codex
python scripts/verify.py .collab/tasks/TASK-001.md           # 白名单审计 + 核心回归
python scripts/show_session.py --resume TASK-001             # 在 Codex 交互界面恢复该工单会话
python scripts/dispatch_codex.py --queue <APP_THREAD_ID> .collab/tasks/TASK-003.md  # 实时队列模式，Codex 桌面 App 同步显示
node tests/core.test.js                                      # 10 项规则/AI/功能核心回归
```

流程：豆包独立评审/出用例 → 总控拆工单 → Codex 实现 → 快照审计与回归 → 豆包复核。
