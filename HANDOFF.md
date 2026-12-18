# 项目阶段状态与交接账本（HANDOFF.md）

> 本文件用于跨模型切换时的状态留档，强制落实 **规则 3（范围锁定）**、**规则 5（交接前留档）** 与 **规则 7（验收留证）**。  
> 设计规范与冻结契约见 [DESIGN_AND_TECH_SPEC.md](./DESIGN_AND_TECH_SPEC.md)；常驻规则见 [AGENTS.md](./AGENTS.md)。

---

## 一、当前总览

- **当前所处阶段**：`Phase 1 (MVP)` — **已完成并验收通过**
- **下一阶段目标**：`Phase 2` — 实用语法模块（`EL.Grammar`）+ 词/语法双目标造句 + 网页语音输入 + 阅读理解题（**待用户拍板启动**）
- **版本与回滚基线**：
  - 当前目录 `d:\App\english study\` **尚未初始化 Git 仓库**（无 `.git` 目录）。
  - **进入 Phase 2 编码前建议动作**：在根目录初始化 Git 并提交基线快照，作为随时可回滚的起点：
    ```powershell
    git init
    git add .
    git commit -m "baseline: phase1 mvp + governance spec"
    git tag baseline-phase1
    ```

---

## 二、Phase 1 交接尾注实录（Baseline Handoff Record）

### [规则 3 · 范围锁定]
- **本阶段交付文件清单（10 个运行文件 + 3 个根规范文件）**：
  - 运行文件：`index.html`、`manifest.json`、`css/style.css`、`js/store.js`、`js/adaptive.js`、`js/speech.js`、`js/llm.js`、`js/modules/vocab.js`、`js/modules/sentence.js`、`js/app.js`
  - 规范文件：`DESIGN_AND_TECH_SPEC.md`、`AGENTS.md`、`HANDOFF.md`
- **范围确认**：工作区内无任何临时测试脚本、多余产物或越界改动。

### [规则 5 · 交接状态与基线]
- **已完成项**：
  1. 跨端纯静态布局（桌面侧边栏 + 手机底栏、亮/暗主题、PWA manifest）；
  2. Local-First IndexedDB 存储（带 `localStorage` 回退）、脱敏 JSON 导出与时间戳合并导入、`SyncAdapter` Phase 3 预留接口；
  3. 动态难度引擎（CEFR `A1–C2` 连续分数、SM-2 复习周期、LCS 拼写 Diff、`weakTags` + `memoryNotes`、`<200 tokens` 画像压缩）；
  4. 双引擎英/美发音（单词词典音轨 + Web Speech 分段降级 + 语速控制）；
  5. OpenAI 兼容客户端（6 个主流预设、`<think>` 剥离与容错 JSON 解析修复、连通性测试）；
  6. 单词模块 5 子页（学新词 / 本地与 AI 复习 / 听写 / 今日词高亮短文弹窗查词 / 保焦搜索词库）；
  7. 造句实战模块（自动拉取今日词、15 个内置微场景 + AI 定制情景、自由造句/情景对话双模式、三档润色与错因沉淀）。
- **未完成项（属 Phase 2 / Phase 3 规划）**：
  1. 实用语法模块（`js/modules/grammar.js`）；
  2. 词 + 语法双目标造句联动、网页原生 `SpeechRecognition` 语音按钮、短文阅读理解题；
  3. Phase 3 免费 GitHub Gist 云同步真实实现、Service Worker 离线脚本缓存、成长图表。
- **已知风险与遗留细节**：
  1. **真实在线大模型接口未用真实 API Key 实测**：离线示例流、本地存储与前端 UI 已实测，但真实远端请求（含各家第三方中转的 CORS 与 JSON 稳定度）需用户填入 Key 后实测确认；
  2. **Settings 显示明文小细节**：在「记忆与设置」点击 `#btn-toggle-key`（显示/隐藏 API Key）会重渲染设置页，若之前手动修改了输入但未点保存或预设，建议先点「保存接口配置」；
  3. **词典外链依赖**：`EL.Speech.speakWord` 依赖外部词典音轨，离线或网络超时（>2.5s）时会切回浏览器 `speechSynthesis`，不同手机系统的 `en-GB` 本地语音包质量存在差异。

### [规则 7 · 验收留证]
- **静态语法校验**：
  - 命令：`Get-ChildItem -Recurse -Filter *.js "d:\App\english study\js" | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }`
  - 结果：全部 7 个 JS 文件退出码 `0`。
- **核心逻辑单元测试**：
  - 命令：`node "C:\Users\Administrator\.gemini\antigravity\brain\aeb46e44-bd7b-4d63-af41-c5aff1793e5f\scratch\verify_unit.js"`
  - 结果：输出 `ALL_UNIT_ASSERTIONS_PASSED`（覆盖 CEFR 边界、SM-2、LCS Diff + XSS 转义、`resolveEndpoint`、`extractJSON`、脱敏导出与 LWW 合并）。
- **跨端浏览器实测（`1280×800` 桌面端 + `390×844` 手机端）**：
  - 结果：控制台/页面零报错；手机端 9 个页面视图横向滚动差值为 0；实测通过示例数据加载、复习卡片、听写字母 Diff、短文点击高亮词弹出 `role="dialog"` 弹窗、词库 `#wb-search` 保焦过滤、造句模式切换、DeepSeek 预设与 UK 口音切换保留、深浅主题切换。

---

## 三、标准「阶段交接尾注」模板（规则 3、5、7 —— 每次交接必填）

> 每次「主开发窗口」结束工作交接给「监督/审计窗口」或下一个模型时，**必须**在 `HANDOFF.md` 末尾追加并同步回复以下 3 块内容：

```markdown
## 阶段交接记录：<阶段/任务名称>（YYYY-MM-DD · 模型：<ModelName>）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - （列出精确路径）
- **实际修改/新增/删除文件（对照 `git status --short`）**：
  - （逐条列出；确认无白名单外改动、无无关重构或批量格式化）

### [规则 5 · 交接状态与基线]
- **可回滚基线**：`git commit <hash>` / `tag <name>`
- **已完成项**：
  1. ...
- **未完成项**：
  1. ...
- **已知风险 / 阻断项**：
  1. ...（若无阻断项写“无”；若发现契约冲突必须明列）

### [规则 7 · 验收留证]
- **实际执行的校验命令与输出摘要**：
  - 命令 1：`...` → 结果：`...`
  - 命令 2：`...` → 结果：`...`
- **待人工/在线确认的遗留问题**：
  - ...
```

---

## 四、Phase 2 预置启动范围草案（待启动，启用前须先对齐）

当用户确认启动 **Phase 2（实用语法模块与深度联动）** 时，建议锁定以下变更范围（**注意：写代码前须先更新 `DESIGN_AND_TECH_SPEC.md` 契约章节并登记 Changelog**）：

- **允许新增**：
  - `js/modules/grammar.js`（导出 `EL.Grammar`）
- **允许按契约增量修改**：
  - `index.html`（在 `app.js` 之前引入 `grammar.js`，在侧边栏与手机底栏增加 `grammar` 导航项）
  - `css/style.css`（仅追加语法微课、测验与语音输入按钮样式）
  - `js/store.js`（向后兼容新增 `grammarProgress` 存储字段及操作方法）
  - `js/adaptive.js`（接入 `profile.grammarScore` 计算与画像注入）
  - `js/llm.js`（新增语法讲义与微测验 Prompt 方法）
  - `js/modules/sentence.js`（支持同时带入语法目标 + 可选网页语音输入）
  - `js/app.js`（注册 `"grammar"` 路由与看板联动入口）
  - `DESIGN_AND_TECH_SPEC.md` & `HANDOFF.md`（先更契约，后写交接）
- **严禁触碰**：`manifest.json`、`js/speech.js` 现有公开签名、`js/modules/vocab.js` 核心数据结构（除非 Phase 2 明确开启阅读理解题时再补充纳入白名单）。
