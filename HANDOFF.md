# 项目阶段状态与交接账本（HANDOFF.md）

> 本文件用于跨模型切换时的状态留档，强制落实 **规则 3（范围锁定）**、**规则 5（交接前留档）** 与 **规则 7（验收留证）**。  
> 设计规范与冻结契约见 [DESIGN_AND_TECH_SPEC.md](./DESIGN_AND_TECH_SPEC.md)；常驻规则见 [AGENTS.md](./AGENTS.md)。

---

## 一、当前总览

- **当前所处阶段**：`Phase 1 (MVP) + 审计阻断项 1–6 修复完成` — **待监督/审计窗口复审**
- **下一阶段目标**：`Phase 2` — 实用语法模块（`EL.Grammar`）+ 词/语法双目标造句 + 网页语音输入 + 阅读理解题（**待审计复审通过及用户拍板启动**）
- **版本与回滚基线**：
  - 已在根目录初始化 Git 仓库（分支 `main`），基线包含初始提交 `f4e9ed9`、边界加固提交 `8630216` 及本交接留档提交。
  - 可回滚基线标签：`baseline-phase1-audit-fix1`（指向最新已验证 `HEAD`）。
  - 随时可执行以下命令回滚或比对差异：
    ```powershell
    git log --oneline -n 5
    git diff f4e9ed9..HEAD --stat
    git checkout baseline-phase1-audit-fix1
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

---

## 五、阶段交接记录：Phase 1 审计阻断项 1–6 修复（2026-12-19 · 模型：Claude Sonnet 5.5 -> Gemini 4 Neon 接力收尾）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - `js/adaptive.js`
  - `js/llm.js`
  - `js/speech.js`
  - `js/modules/vocab.js`
  - `js/modules/sentence.js`
  - `js/app.js`
  - `HANDOFF.md`
- **实际修改/新增文件**：
  - 已按白名单修改：`js/adaptive.js`、`js/llm.js`、`js/speech.js`、`js/modules/vocab.js`、`js/modules/sentence.js`、`js/app.js`、`HANDOFF.md`。
  - 未触碰文件：`DESIGN_AND_TECH_SPEC.md`、`AGENTS.md`、`index.html`、`manifest.json`、`css/style.css`、`js/store.js`。
  - 工作区无任何临时测试脚本（单元测试脚本均存放于外部会话 scratch 目录）。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，前置基线提交 `f4e9ed9`、边界加固提交 `8630216`、交接留档提交（本 `HANDOFF.md` 提交）及标签 `baseline-phase1-audit-fix1`。
- **已完成项（审计阻断项 1–6）**：
  1. **阻断项 1（`js/adaptive.js`）**：`scoreToCEFR` 改用连续区间判断 `s < CEFR_BANDS[i + 1].min`（不再使用闭整数区间与 `|| CEFR_BANDS[0]`），确保 `36.5` 等小数分保持对应分段且不静默回退 `A1`。
  2. **阻断项 2（`js/adaptive.js`、`js/modules/sentence.js`）**：新增 `parseFiniteNumber` 与 `finiteOr`（拒绝将 `0` 误判为 falsy，同时防止 `null`/`""`/`boolean` 被强转为 `0`）；`recordSentenceResult` 对缺失/非有限 `score` 显式抛错；`sentence.js` 改用 `typeof fb.clarity === "number"` / `typeof fb.naturalness === "number"` 判断，确保 `0` 分准确显示。
  3. **阻断项 3（`js/llm.js`、`js/modules/vocab.js`、`js/app.js`）**：`generateContextQuiz` 强制校验 `sentenceWithBlank`、`options`（数组且长度 `>= 2` 且元素非空字符串）和 `answer` 并移除 `vocab.js` 静默兜底；`generateScenario` 校验 `title`/`promptZh`（`dialogue` 模式再校验 `partnerLine`）；`evaluateSentence` 校验 `tiers` 为非数组对象且 `score` 为有限数字；`app.js` 测试连通性增加 `if (!res || !res.ok)` 校验。
  4. **阻断项 4（`js/speech.js`）**：`utter.onerror` 开头增加 `if (sid !== sessionId) return;`，防止旧会话异步 `onerror` 污染新会话状态或误触发旧 `onEnd` 回调。
  5. **阻断项 5（`js/modules/vocab.js`）**：`openArticleWordPopup` 未收录词分支补充 `bindCommonWordActions(mrUnknown)` 并用 `addEventListener` 绑定关闭按钮（移除内联 `onclick`）；`bindWordbookListActions(withCommon)` 拆分首次渲染与 `#wb-search` 重绘绑定，避免对 `#wb-list` 重复绑定事件。
  6. **阻断项 6（Git 基线 & 本文件）**：已在根目录初始化 Git 仓库并建立可回滚提交与 `baseline-phase1-audit-fix1` 标签，补充覆盖全部阻断场景的回归测试并更新本交接尾注。
- **未完成 / 延后项**：
  1. Phase 2（实用语法模块等）与 Phase 3（GitHub Gist 云同步等）按路线图暂未开启。
  2. **审计附注 1–4（非阻断，延后至下一迭代评估）**：
     - 附注 1：`js/store.js` `persistState()` 双写同时失败时的显式提示/日志；
     - 附注 2：`clearAll()` 或删词后 `vocab.js` 内存队列残留重置；
     - 附注 3：`localhost/127.0.0.1` 判定正则补充边界锚点；
     - 附注 4：导入 JSON 数值字段在 `normalizeState()` 或渲染处强制数值规范化。
- **已知风险 / 阻断项**：
  - 当前无代码级阻断项。
  - **待人工/在线确认**：真实远端 OpenAI 兼容 API（含第三方代理 CORS 与真实 Key 下的生成/批改链路）仍需用户填入真实 Key 后实测；浏览器自动化工具处于隔离 Worker 无法直接向页面注入 `window.__n` 计数器，重复绑定与未收录词发音由桌面浏览器实测网络请求计数（每次点击 1 次请求）及 DOM 属性核查佐证。

### [规则 7 · 验收留证]
- **静态语法校验（覆盖全部 7 个 JS 文件）**：
  - 命令：`Get-ChildItem -Recurse -Filter *.js "d:\App\english study\js" | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }`
  - 结果：`SYNTAX_OK`（退出码 `0`）。
- **阻断项回归与核心契约单元测试（Node VM）**：
  - 命令 1：`node "C:\Users\Administrator\.gemini\antigravity\brain\aeb46e44-bd7b-4d63-af41-c5aff1793e5f\scratch\verify_blockers.js"` → `ALL_BLOCKER_REGRESSION_ASSERTIONS_PASSED`（覆盖小数分段、0 分与 `null`/`""`/`false`、`generateContextQuiz`/`generateScenario`/`evaluateSentence` 缺字段抛错、`testConnection` `ok:false`、`EL.Speech` 过期 `utter.onerror` 竞态隔离及源码守卫）。
  - 命令 2：`node "C:\Users\Administrator\.gemini\antigravity\brain\aeb46e44-bd7b-4d63-af41-c5aff1793e5f\scratch\verify_unit.js"` → `ALL_UNIT_ASSERTIONS_PASSED`。
  - 命令 3：`node "C:\Users\Administrator\.gemini\antigravity\brain\aeb46e44-bd7b-4d63-af41-c5aff1793e5f\scratch\verify_contracts.js"` → `CONTRACT_AND_SPEC_CROSSCHECK_PASSED`。
- **桌面浏览器实测（`1280×800`，`http://127.0.0.1:8765/index.html`）**：
  - **零 console error**；
  - 词库搜索前点击 `🔊 US` 与 `💬 造句练它`、搜索 `"cla"` 后点击 `🔊 US`：未缓存首次点击均仅触发 1 次词典音频请求且正常跳转；
  - 在词库删除 `grab` 后于「今日短文」点击高亮 `grab`：打开无内联 `onclick` 属性的未收录词弹窗，点击 `🔊 UK` 触发 1 次音频请求，点击 `关闭` 正常关闭；
  - 设置页空 API Key 点击 `🧪 测试连通性`：提示 `❌ 测试失败：尚未配置 API Key，请先在「记忆与设置」中填写。`，未伪装连接成功。

