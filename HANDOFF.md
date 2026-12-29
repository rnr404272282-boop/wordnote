# 项目阶段状态与交接账本（HANDOFF.md）

> 本文件用于跨模型切换时的状态留档，强制落实 **规则 3（范围锁定）**、**规则 5（交接前留档）** 与 **规则 7（验收留证）**。  
> 设计规范与冻结契约见 [DESIGN_AND_TECH_SPEC.md](./DESIGN_AND_TECH_SPEC.md)；常驻规则见 [AGENTS.md](./AGENTS.md)。

---

## 一、当前总览

- **当前所处阶段**：`v1.4.5 短文长度约束、5xx 自动重试与主导航唯一高亮修复完成` — **已通过全量 15 套自动化测试与真实浏览器复测（随时可进入 Batch B）**
- **下一阶段目标**：`v1.5.0`（Batch B — 学习水平模型：`schemaVersion: 1 → 2`、`answerLog`、`dailyStats`、`levelSnapshot`、`levelResetAt`、`masteryLevel 0–5`、三项独立掌握分、`#sb-*-cefr` 静态占位改 `"--"`，先更新 `DESIGN_AND_TECH_SPEC.md` §4.2/4.3/4.6 再写码）
- **版本与回滚基线**：
  - 远端仓库：`https://github.com/rnr404272282-boop/wordnote.git` · 外网 Pages：`https://rnr404272282-boop.github.io/wordnote/`（每次更新提交打标后须执行 `git push origin main --tags`，见 `AGENTS.md` 规则 8）。
  - 分支 `main`，最新可回滚基线标签：`v1.4.5`（历史里程碑：`baseline-phase1-audit-fix1`、`baseline-phase1-polish`、`baseline-phase1-copy`、`v1.0.3`、`v1.1.0`、`v1.2.0`、`v1.2.1`、`v1.3.0`、`v1.3.1`、`v1.3.2`、`v1.3.3`、`v1.3.4`、`v1.3.5`、`v1.4.0`、`v1.4.1`、`v1.4.2`、`v1.4.3`、`v1.4.4`）。
  - 随时可执行以下命令回滚或比对差异：
    ```powershell
    git log --oneline -n 20
    git diff v1.4.4..v1.4.5 --stat
    git checkout v1.4.5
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

---

## 六、阶段交接记录：Phase 1 v1.0.1 内部打磨（2026-12-19 · 模型：Gemini 4 Neon）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - `js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`js/modules/sentence.js`、`js/app.js`、`css/style.css`、`HANDOFF.md`
- **实际修改文件（均在白名单内）**：
  - 代码与样式提交 `4b48006`：`css/style.css`、`js/app.js`、`js/llm.js`、`js/modules/sentence.js`、`js/modules/vocab.js`、`js/store.js`
  - 留档提交：`HANDOFF.md`
- **未触碰文件**：`DESIGN_AND_TECH_SPEC.md`、`AGENTS.md`、`index.html`、`manifest.json`、`js/adaptive.js`、`js/speech.js`；零新增功能、零契约变更、工作区无任何临时脚本。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，打磨提交 `4b48006` + 本交接留档提交，标签 `baseline-phase1-polish`。
- **已完成项（12 项内部打磨，含清零审计附注 1–4）**：
  1. `js/modules/sentence.js`：修复目标词全部清空后被自动重填的问题，真正支持“自由发挥模式”；增加 `Ctrl/Cmd + Enter` 提交快捷键与音频 `.is-playing` 播放高亮。
  2. `js/modules/vocab.js`：
     - 升级 `highlightArticleContent` 支持去 `e` 加 `ing/ed`、辅音+`y` 变 `ies/ied`、重读闭音节双写辅音等规则词形变形并按词长降序匹配；
     - 取消复习/听写空队列静默偷换，无到期词/无易错词时诚实提示并提供一键切换全部单词；
     - 删词/清空后 `syncQueuesWithStore()` 自动清理失效内存队列并移除 `renderReview()` 递归调用；
     - 听写提交后焦点自动落到「下一词」按钮，支持 `R` 重播与 `Enter` 自动切词并播音；
     - 打通学新词下拉框与 `settings.dailyNewGoal` 的持久化双向绑定；
     - 音频播放按钮接入 `.is-playing` 状态；删除单词与缓存短文前增加确认提示。
  3. `js/app.js`：`#btn-toggle-key` 切换明文前先保存未提交输入；新增 `Esc` 关闭弹窗；导入文件后清空 `<input type="file">` 以便复选同一文件；渲染计数统一经过 `EL.escapeHtml`。
  4. `js/store.js`（清零审计附注 1 & 4）：`persistState()` 在 IndexedDB 与 `localStorage` 同时失败时显式 `console.warn` + 页面提示；`normalizeState()` 对 `speechRate`、`dailyNewGoal`、`vocabScore`、`outputScore`、`streakDays` 与 `weakTags[k].count` 做有界数值规范化。
  5. `js/llm.js` & 本地正则（清零审计附注 3）：收紧免 Key 本地端点正则为 `/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i`；`generateWords` 过滤并校验 `word`/`meaning` 非空；`generateArticle` 校验 `content` 非空白；`testConnection` 跳过二次 JSON 修复调用以省 Token。
  6. `css/style.css`：补齐长单词/URL 防撑破折行（`overflow-wrap: anywhere`）及键盘 `:focus-visible` 焦点轮廓。
- **未完成项**：Phase 2（实用语法模块等）与 Phase 3（GitHub Gist 云同步等）尚未开启。
- **已知风险 / 阻断项**：无代码阻断项；远端真实 OpenAI 兼容 API（含第三方代理 CORS）仍需用户填入真实 Key 后在线实测。

### [规则 7 · 验收留证]
- **静态语法校验**：`node --check` 覆盖 `js/` 全部 7 个文件 → `SYNTAX_OK`（退出码 `0`）。
- **回归与契约一致性校验（Node VM）**：
  - `verify_blockers.js` → `ALL_BLOCKER_REGRESSION_ASSERTIONS_PASSED`（含变形词高亮匹配与 XSS、严格 `localhost` 正则、恶意备份数值清洗、`persistState` 双写失败 `console.warn`、`generateWords`/`generateArticle` 缺字段拦截）；
  - `verify_unit.js` → `ALL_UNIT_ASSERTIONS_PASSED`；
  - `verify_contracts.js` → `CONTRACT_AND_SPEC_CROSSCHECK_PASSED`（证明与 `DESIGN_AND_TECH_SPEC.md` 契约 1:1 零漂移）。
- **双视口浏览器实测（`1280×800` 桌面端 + `390×844` 手机端，`http://127.0.0.1:8765/index.html`）**：
  - 全程 **0 console error / 0 page error**；
  - 实测通过：造句页清空所有目标词保持自由模式、设置页未保存 API Key 切明文不丢失、听写「易错词」空池诚实提示、短文弹窗按 `Escape` 关闭、学新词 `dailyNewGoal` 刷新持久化、手机 `390×844` 全模块横向滚动差值为 `0`。

---

## 七、阶段交接记录：Phase 1 v1.0.2 文案去 AI 化与极简图标升级（2026-12-19 · 模型：Gemini 4 Neon）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - `manifest.json`、`index.html`、`css/style.css`、`js/app.js`、`js/modules/vocab.js`、`js/modules/sentence.js`、`js/llm.js`、`HANDOFF.md`
- **实际修改文件（均在白名单内）**：
  - 实现提交 `41b9d29`：`manifest.json`、`index.html`、`css/style.css`、`js/app.js`、`js/llm.js`、`js/modules/sentence.js`、`js/modules/vocab.js`
  - 留档提交：`HANDOFF.md`
- **未触碰文件**：`DESIGN_AND_TECH_SPEC.md`、`AGENTS.md`、`js/store.js`、`js/adaptive.js`、`js/speech.js`；零功能变更、零公开 API / Schema / DOM ID 变更。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，提交 `41b9d29` + 本交接留档提交，标签 `baseline-phase1-copy`。
- **已完成项**：
  1. **品牌与导航轻量化**：`manifest.json`、`index.html` 与 `js/app.js` 更名为 `WordNote · 英语笔记`（图标 `WN`）；侧边栏与手机底栏替换为统一 1.8px 线框内联 SVG，移除所有 `🏠 📚 💬 ⚙️ 🌓` 等 Emoji。
  2. **全站文案去 AI 化**：全面清理 `js/app.js`、`js/modules/vocab.js`、`js/modules/sentence.js` 中的装饰 Emoji、研发黑话（`闭环` / `零 Token` / `易错画像` / `哑巴英语` / `Phase 3`）及感叹号说教语；全部音频播放按钮替换为统一内联扬声器 SVG（`ICON_SPEAKER`）。
  3. **Prompt 反套话优化**：精简 `js/llm.js` 预设说明，明确要求短文避开通用 AI 作文腔（`fast-paced world` 等），批改点评直白切重点、不客套不用翻译腔。
- **未完成项**：Phase 2 / Phase 3 功能按路线图暂未开启。
- **已知风险 / 阻断项**：无代码阻断项；远端真实大模型输出仍需填入真实 API Key 后在线实测。

### [规则 7 · 验收留证]
- **静态语法与残留扫描**：
  - `node --check` 全部 7 个 JS 文件 → `SYNTAX_OK`；
  - 文案/Emoji 扫描（`Select-String -CaseSensitive` 检查 `闭环|零 Token|哑巴英语|Phase 3|AI 私教|LexiFlow|Native Casual|Polished` 及全部界面 Emoji）→ `CLEAN_COPY_AND_NO_EMOJI`。
- **回归与契约一致性校验（Node VM）**：
  - `verify_blockers.js` → `ALL_BLOCKER_REGRESSION_ASSERTIONS_PASSED`
  - `verify_unit.js` → `ALL_UNIT_ASSERTIONS_PASSED`
  - `verify_contracts.js` → `CONTRACT_AND_SPEC_CROSSCHECK_PASSED`
- **双视口浏览器实测（`1280×800` 桌面端 + `390×844` 手机端，`http://127.0.0.1:8765/index.html`）**：
  - 全程 **0 console error / 0 page error**；
  - 确认 `WN / WordNote / 英语学习笔记` 与 4 个线框导航 SVG、音频图标 SVG 正常渲染，`🔊` 等装饰 Emoji 计数为 0；
  - 确认手机 `390×844` 下 7 个页面/子页视图横向滚动差值均为 `0`。

---

## 八、阶段交接记录：v1.0.3 设置页新增「关于」对齐版本号（2026-12-19 · 模型：Gemini 4 Neon）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改文件**：实现提交 `efc6ca4` 仅修改 `js/app.js`；留档提交仅修改 `CHANGELOG.md` 与 `HANDOFF.md`。未触碰任何其他代码或契约文件。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.0.3`。
- **已完成**：设置页新增「关于」卡片（展示 `APP_VERSION = "v1.0.3"`、`APP_RELEASE_DATE = "2026-12-19"`、`Schema v1` 与本地数据计数），同步对齐 `CHANGELOG.md`、`HANDOFF.md` 与 Git Tag。
- **未完成 / 风险**：无新增风险；Phase 2 / Phase 3 仍按路线图待启动。

### [规则 7 · 验收留证]
- **自动化校验**：`node --check` 全部 7 个 JS 文件 → `SYNTAX_OK`；`verify_blockers.js`、`verify_unit.js`、`verify_contracts.js` 全部通过。
- **双视口浏览器实测（`1280×800` + `390×844`）**：零 console/page 错误，设置页「关于」卡片准确显示 `v1.0.3 · 2026-12-19`、`Schema v1` 与本地统计，手机端 `390×844` 横向滚动差值 `0`。

---

## 九、阶段交接记录：v1.1.0 坚果云 WebDAV 云同步专项（2026-12-19 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改/新增的文件白名单**：
  - `DESIGN_AND_TECH_SPEC.md`、`sync-worker/worker.js`、`sync-worker/DEPLOY.md`、`js/store.js`、`js/adaptive.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改/新增文件（均在白名单内）**：
  - 实现提交 `ff00e42`：`sync-worker/worker.js`、`sync-worker/DEPLOY.md`、`js/store.js`、`js/adaptive.js`、`js/app.js`
  - 留档提交：`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`index.html`、`manifest.json`、`css/style.css`、`js/speech.js`、`js/llm.js`、`js/modules/vocab.js`、`js/modules/sentence.js`；`EL.Store` 顶层导出键名零变更。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.1.0`。
- **已完成项**：
  1. 先按规则 2 更新 `DESIGN_AND_TECH_SPEC.md` 至 `v1.1.0` 契约并获用户确认开工；
  2. 新增 `sync-worker/worker.js` Cloudflare Worker 代理与 `sync-worker/DEPLOY.md` 免费部署指南；
  3. 在 `js/store.js` 实现统一 `mergeStates(local, remote)`、30 天 `tombstones`、`settings.updatedAt`/`profile.scoresUpdatedAt`/`profile.streakUpdatedAt`、`exportJSON` 双重脱敏与完整 `SyncAdapter`（拉取合并推送、防抖 2.5s 自动同步、错误显式抛出）；
  4. 在 `js/adaptive.js` 接入分数时间戳及 `weakTags`/`memoryNotes` 软删除标记；
  5. 在 `js/app.js` 新增设置页「云同步」卡片、启动自动同步与事件监听，同步升级 `APP_VERSION = "v1.1.0"`。
- **未完成 / 待用户操作**：
  1. 坚果云目录建档 + Cloudflare Worker 在线部署与填入真实 `WEBDAV_PASS` / `SYNC_TOKEN` 后，进行真实双端（电脑 + 手机）联调；
  2. Phase 2（实用语法模块等）待用户后续拍板。
- **已知风险 / 阻断项**：无代码阻断项；远端 Cloudflare Worker ↔ 坚果云真实网络请求待用户按 `sync-worker/DEPLOY.md` 部署后在线实测（当前自动化单测已覆盖 Worker 全 HTTP 分支）。

### [规则 7 · 验收留证]
- **自动化校验**：
  - `node --check` 全部 7 个前端 JS 文件 → `SYNTAX_OK`；
  - `verify_sync.js` → `ALL_SYNC_ASSERTIONS_PASSED`（覆盖设置/成绩/连续天数 LWW、手动降级校准、`exportJSON` 脱敏、`tombstones` 软删除与复活/30 天过期清理、`SyncAdapter` 空远端初始化/拉取合并/401 报错）；
  - `verify_worker.mjs` → `ALL_WORKER_ASSERTIONS_PASSED`（覆盖 `OPTIONS` CORS、`500` 缺环境变量、`401` 鉴权、`404 REMOTE_EMPTY`、`200 GET`、`400` 坏 JSON、`409 WEBDAV_DIR_MISSING`、`200 PUT`）；
  - `verify_blockers.js` → `ALL_BLOCKER_REGRESSION_ASSERTIONS_PASSED`；
  - `verify_unit.js` → `ALL_UNIT_ASSERTIONS_PASSED`；
  - `verify_contracts.js` → `CONTRACT_AND_SPEC_CROSSCHECK_PASSED`。
- **双视口浏览器实测（`1280×800` + `390×844`，`http://127.0.0.1:8765/index.html`）**：
  - 全程 **0 console error / 0 page error**；
  - 设置页「云同步」卡片完整渲染，口令显隐切换保留未保存值，空配置点「测试连接」显式报错不伪装成功，「关于」卡片显示 `v1.1.0 · 2026-12-19`；
  - 手机端 `390×844` 在 Dashboard 与 Settings 横向滚动差值均为 `0`。

---

## 十、阶段交接记录：v1.2.0 统一闪卡式「学新词」与「复习」重设计（2026-12-19 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - `DESIGN_AND_TECH_SPEC.md`、`js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`css/style.css`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改文件（均在白名单内）**：
  - 实现提交 `3dbcc2e`：`js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`css/style.css`、`js/app.js`
  - 留档提交：`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`index.html`、`manifest.json`、`js/adaptive.js`、`js/speech.js`、`js/modules/sentence.js`、`sync-worker/*`；全部 `EL.*` 顶层导出键名与 `Schema v1` 兼容。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.2.0`（实现提交 `3dbcc2e`，另承接前序同步修复 `f94c713`）。
- **已完成项**：
  1. 先按规则 2 更新 `DESIGN_AND_TECH_SPEC.md` 至 `v1.2.0`（`dailyNewGoal` 默认 `30` / `[5,60]`、`generateWords` `extraExcludeWords`、独立本机恢复键 `wordnote_active_session_v1`）；
  2. 移除「学新词」全部主题 chip 与自定义话题输入，实现单一 **`今日学习`** 入口及 `15 / 20 / 30 / 50` 快捷词数与 `5–60` 自定义输入；
  3. 实现分批流水线生成（`30 → 10 + 10 + 10`，第 1 批返回即开背，后台防重拉取剩余批次，报错显式提示并支持重试）；
  4. 统一「学新词」与「复习」为同一闪卡引擎（看英文选 4 个不重复中文释义 / 释义不足时退为回忆卡、`不认识`、`1–4 / R / Enter` 快捷键、错词隔 `3–5` 词回炉且答对 1 次出池并保留易错记录）；
  5. 实现延迟统一结算与 **`提前结算`**（中途不改分不写库不触发云同步，`0` 词作答取消不改分，结算页支持 `再练易错词`、`用本批词读短文`、`去造句` 与 `返回`）；
  6. `css/style.css` 新增亮/暗主题兼容的极简闪卡样式；`js/app.js` 升级 `APP_VERSION = "v1.2.0"` 并更新看板 Step 1 文案；同步更新 `CHANGELOG.md` 与 `HANDOFF.md`。
- **未完成项**：无（`v1.2.0` 已全部落地）；Phase 2 实用语法模块待用户后续拍板。
- **已知风险 / 注意事项**：
  1. 因本次白名单严禁修改 `index.html`，`<script src="js/...">` 仍未带 `?v=1.2.0` 查询参数；浏览器/手机升级后首次打开如命中旧缓存，请强刷或清除站点缓存一次；
  2. 真实在线大模型多批次生成 `30` 词（`10 + 10 + 10`）的速度与 JSON 稳定性待用户填入 API Key 实测确认（目前分批与防重已通过模拟 `fetch` 单测验证）。

### [规则 7 · 验收留证]
- **静态语法与规范校验**：
  - `node --check` 全部 7 个前端 JS 文件 → `NODE_CHECK_ALL_7_PASSED`；
  - `js/modules/vocab.js` 与 `js/app.js` 装饰 Emoji 扫描 → `NO_EMOJI`。
- **自动化测试（6 套全通过，退出码 `0`）**：
  - `verify_flashcard.js` → `ALL_FLASHCARD_ASSERTIONS_PASSED`（覆盖 `dailyNewGoal` 默认 `30` 与 `[5,60]` 限幅、`generateWords(10)` + `extraExcludeWords` + `maxTokens`、无主题入口、`30 → 10+10+10` 分批与防重、恢复键不泄漏进 `exportJSON`、`0` 词提前结算安全取消、错词回炉隔 `3–5` 词且答对 1 次标记 `已巩固`、答题途中不改分/结束后一次性结算、部分作答提前结算、刷新恢复提示及禁用词/旧文案扫描）；
  - `verify_sync.js` → `ALL_SYNC_ASSERTIONS_PASSED`；
  - `verify_worker.mjs` → `ALL_WORKER_ASSERTIONS_PASSED`；
  - `verify_blockers.js` → `ALL_BLOCKER_REGRESSION_ASSERTIONS_PASSED`（已同步更新 `dailyNewGoal` 上限断言 `10 → 60`）；
  - `verify_unit.js` → `ALL_UNIT_ASSERTIONS_PASSED`；
  - `verify_contracts.js` → `CONTRACT_AND_SPEC_CROSSCHECK_PASSED`。
- **双视口浏览器实测（`1280×800` + `390×844`，`http://127.0.0.1:8765/index.html?v=1.2.0`）**：
  - 全程 **0 console error / 0 page error**；
  - 桌面端确认看板 Step 1 显示「一键按水平闪卡学新词」、`学新词` 无主题与自定义话题输入且默认 `30` 词与单按钮 `今日学习`；
  - 载入 6 个示例词后实测 `复习` 闪卡：第 1 词点 `不认识` 展开解析并标 `已标记易错 · 稍后再考`，第 2 词答对标绿，第 3 词点 `提前结算` 后结算页准确显示 `结算词数 2` / `首次正确率 50%` / `词汇分变化 -1` / `易错词（1 词）` 及 `再练易错词`、`用本批词读短文`、`去造句`、`返回`；
  - 设置页「关于」显示 `v1.2.0 · 2026-12-19`；
  - 手机端 `390×844` 下 `学新词` 入口与 `复习` 闪卡均无横向溢出（`overflowCount: 0`）。

---

## 十一、待实施提案与接手任务：`v1.2.1` 防虚高词汇评分调整（2026-12-19 · 仅文档修订）

> [!IMPORTANT]
> 本次仅修改 `DESIGN_AND_TECH_SPEC.md` 与 `HANDOFF.md`（**未修改任何业务代码**），工作区当前基于干净标签 `v1.2.0`（`d94ac0a`）。请下一开发模型先执行 `AGENTS.md` 规则 6 只读对齐，复述白名单与基线后再动工。

### 1. 问题复现与根因
- **实测现象**：用户在 `v1.2.0` 复习闪卡中仅完成 `总作答 9 次`，结算页即显示 `词汇等级 B2 → C1`。
- **根因（[js/adaptive.js](./js/adaptive.js)）**：
  1. 连对 `vocabStreak >= 3` 后每词直接 `+2.5` 分（9 次全对最多 `+20.5` 分）；
  2. 未参考单词 `cefr` 难度差值（`A2` 简单词与 `C1` 难词加分相同）；
  3. 无高段位阻尼、无自由复习/已掌握词降权、无单轮净变化封顶。
- **后果**：虚高 `C1` 经 `buildLearnerContext()` 传给 LLM 后，会错误拉高后续生词难度。

### 2. 已写入 SSOT 的目标规格
- 完整公式与边界见 [DESIGN_AND_TECH_SPEC.md](./DESIGN_AND_TECH_SPEC.md) 第 4.3 节「防虚高词汇评分规则（`v1.2.1-draft` 提案）」。
- 核心要点：
  1. 基础分收敛：`easy +0.7` / `good +0.5` / `hard +0.1` / `again -0.8`（连错 ≥3 次 `-1.1`），连对 ≥5 次仅额外 `+0.1`；
  2. 词级难度权重 `diffMult`（答对简单词 `0.1`，低一档 `0.35`，同档 `0.7`，`i+1` `1.0`，高两档+ `1.2`，缺失 `cefr` 保守 `0.5`；答错简单词 `1.2`，超纲词 `0.5`）；
  3. 高段位正向阻尼 `bandDamp`（`A1:1.0` → `C2:0.2`）；
  4. 自由复习（`opts.isFreePractice`）正向 `× 0.25`，已掌握词（`status === "mastered"`）正向 `× 0.2`；
  5. `vocab.js` `settleSession()` 传入 `{ isFreePractice: Boolean(session.isFreePractice) }`，并对单轮净变化封顶（学新词 / 到期复习 `[-3.0, +2.5]`，自由复习 `[-3.0, +0.5]`）；
  6. UI 口径明确为「估算等级 / 动态练习分」（非真实词汇量测评），设置页 `#set-cefr-seed` 选项补齐参考认知词量区间（如 `C1 ~8k–10k+`）；
  7. `js/app.js` 升级 `APP_VERSION = "v1.2.1"` 并同步 `CHANGELOG.md`、将 `DESIGN_AND_TECH_SPEC.md` 状态由 `v1.2.1-draft` 转为 `v1.2.1`、打标签 `v1.2.1`。

### 3. [规则 3 · 范围锁定] 下一模型允许修改的精确文件白名单
- **允许修改**：
  - `js/adaptive.js`（仅调整 `recordVocabResult()` 评分计算逻辑；SM-2 与 `recordSentenceResult()` 保持不变）
  - `js/modules/vocab.js`（仅调整 `settleSession()` 传入 `isFreePractice` + 单轮净变化封顶 + 结算页估算等级提示）
  - `js/app.js`（仅升级 `APP_VERSION = "v1.2.1"`、看板/设置页估算等级提示与 `#set-cefr-seed` 参考词量文案）
  - `DESIGN_AND_TECH_SPEC.md`（验收后将 `v1.2.1-draft` 状态改为已实现并验收）
  - `CHANGELOG.md`（追加 `v1.2.1` 记录）
  - `HANDOFF.md`（追加 `v1.2.1` 交接尾注）
- **严禁触碰**：`AGENTS.md`、`index.html`、`manifest.json`、`css/style.css`、`js/store.js`、`js/speech.js`、`js/llm.js`、`js/modules/sentence.js`、`sync-worker/*`。
- **契约冻结提醒**：`EL.*` 全部顶层导出名、`Schema v1` 字段名、`wordnote_active_session_v1`、`recordVocabResult(wordKey, outcome, opts)` 参数个数与返回对象结构均不得变更。

### 4. [规则 7 · 验收留证要求] 下一模型完成时必跑校验
1. `node --check` 覆盖 `js/` 下全部 7 个 JS 文件（退出码 `0`）。
2. 新增防虚高单测（外部 scratch 目录），至少断言以下 7 项：
   - `B2 (65)` 到期复习连对 9 个 `B2` 词：增量明显收敛（约 `+1.8`），结果仍在 `B2`，绝不跳升 `C1`；
   - `A2 (28)` 连续答对 30 个 `B1 (i+1)` 新词：单轮经 `settleSession()` 封顶后增量 `<= +2.5`；
   - `B2 (65)` 答对 `A2` 简单词：`delta` 为 `0.0`（或远小于同档/高档词）；
   - `B2 (65)` 自由复习（`isFreePractice: true`）：单轮净增 `<= +0.5`；
   - `status === "mastered"` 词再次答对：正向增量明显低于 `learning` 同级词；
   - `word.cefr` 缺失/非法时走中性保守系数 `0.5`，不抛异常也不误按高难词加分；
   - `vocabScore = 0` 答错仍夹紧为 `0`（零值不触发 falsy 默认值），`A2 (28)` 答错 `B2` 超纲词扣分轻于答错 `A1` 简单词。
3. **已知需同步更新的旧测试断言**：
   - `verify_blockers.js` 中 `st.profile.vocabScore = null; recordVocabResult("zed", "good")` 旧断言为 `newScore >= 29`，新规则下 `zed` 缺 `cefr`（`28 + 0.5 * 0.5 * 0.85 = 28.2`），须同步改为 `newScore > 28 && newScore < 29` 并说明原因；
   - `verify_unit.js` / `verify_flashcard.js` 中若断言旧 `+1.5` / `+2.5` 幅度，需同步按新规则更新；
   - `verify_contracts.js`、`verify_sync.js`、`verify_worker.mjs` 须继续原样全过。
4. 双视口浏览器复测（`1280×800` + `390×844`）：0 console error、0 横向溢出，确认「设置 → 关于」显示 `v1.2.1`、`#set-cefr-seed` 显示参考词量区间、载入示例词完成复习结算后等级不会畸变飙升。

---

## 十二、阶段交接记录：v1.2.1 防虚高词汇评分与估算口径对齐（2026-12-19 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - `js/adaptive.js`、`js/modules/vocab.js`、`js/app.js`、`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改文件（均在白名单内）**：
  - 实现提交 `cd86ad3`：`js/adaptive.js`、`js/modules/vocab.js`、`js/app.js`
  - 留档提交：`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`index.html`、`manifest.json`、`css/style.css`、`js/store.js`、`js/speech.js`、`js/llm.js`、`js/modules/sentence.js`、`sync-worker/*`；全部 `EL.*` 顶层导出、`Schema v1`、`wordnote_active_session_v1`、`recordVocabResult(wordKey, outcome, opts)` 参数个数与返回对象结构零变更。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.2.1`（实现提交 `cd86ad3`）。
- **已完成项**：
  1. 按 `AGENTS.md` 规则 6 完成只读对齐并复述基线、白名单与阻断项后开工；
  2. 在 `js/adaptive.js` 实现收敛基础分、词级难度权重 `diffMult`（缺失/非法 `cefr` 保守 `0.5`，原型键用 `hasOwnProperty` 防护）、高段阻尼 `bandDamp`、自由复习 `× 0.25` 与结算前 `mastered` 词 `× 0.2`（SM-2 与 `recordSentenceResult()` 未改动）；
  3. 在 `js/modules/vocab.js` 的 `settleSession()` 传入 `{ isFreePractice: Boolean(session.isFreePractice) }` 并对单轮净变化封顶（学新词 / 到期复习 `[-3.0, +2.5]`，自由复习 `[-3.0, +0.5]`），结算页明确标注「估算等级 / 动态练习分，非真实词汇量测评」；
  4. 在 `js/app.js` 升级 `APP_VERSION = "v1.2.1"`，看板改为「估算词汇等级 / 估算表达等级 · 动态练习分」，设置页 `#set-cefr-seed` 补齐 `A1–C2` 参考认知词量区间；
  5. 同步将 `DESIGN_AND_TECH_SPEC.md` 由 `v1.2.1-draft` 转为 `v1.2.1`（已实现并验收），更新 `CHANGELOG.md` 与 `HANDOFF.md` 并打标签 `v1.2.1`。
- **未完成项**：无（`v1.2.1` 已全部落地）；Phase 2 待用户拍板。
- **已知观察 / 非阻断事项**：
  1. `js/store.js:507`（本轮白名单外，未修改）在 `upsertWord()` 时会把缺省 `cefr` 默认写入 `"B1"`；因此通过 `upsertWord` 写入的 `zed` 在 `A2 (28)` 答对时为 `28 + round1(0.5*1.0*0.85) = 28.4`（若存量记录 `cefr` 真为空/非法，`adaptive.js` 仍严格按保守系数 `0.5` 计算为 `28.2`）；
  2. 本轮未改 `index.html`，`<script>` 仍未带 `?v=1.2.1`，客户端首次打开若命中旧缓存请强刷一次。

### [规则 7 · 验收留证]
- **静态语法与规范校验**：
  - `node --check` 全部 7 个前端 JS 文件 → `NODE_CHECK_ALL_7_PASSED`；
  - `js/adaptive.js`、`js/modules/vocab.js`、`js/app.js` 表情符号扫描 → `NO_EMOJI`。
- **自动化测试（7 套全通过，退出码 `0`）**：
  - `verify_anti_inflation.js` → `ALL_ANTI_INFLATION_ASSERTIONS_PASSED`（覆盖 `B2 (65)` 连对 9 个 `B2` 词 `+1.8` 稳居 `B2`、`A2 (28)` 30 个 `B1` 新词单轮封顶 `+2.5 → 30.5`、`B2` 答对 `A2` 增量 `0.0`、自由复习单轮 `<= +0.5`、`mastered` 词 `0.1 < learning 0.6`、空/非法 `cefr` 保守 `0.5` 增量 `+0.2`、`vocabScore=0` 答错夹紧 `0` 且超纲词 `-0.4` 轻于简单词 `-1.0`、连错第 3 次 `-1.1` 及 `app.js` 文案/版本检查）；
  - `verify_flashcard.js` → `ALL_FLASHCARD_ASSERTIONS_PASSED`（同步 `APP_VERSION` 断言为 `v1.2.1`）；
  - `verify_sync.js` → `ALL_SYNC_ASSERTIONS_PASSED`；
  - `verify_worker.mjs` → `ALL_WORKER_ASSERTIONS_PASSED`；
  - `verify_blockers.js` → `ALL_BLOCKER_REGRESSION_ASSERTIONS_PASSED`（同步 `rNull` 断言为 `newScore > 28 && newScore < 29`，注释如实说明 `store.js:507` 默认 `"B1"` → `28.4`）；
  - `verify_unit.js` → `ALL_UNIT_ASSERTIONS_PASSED`；
  - `verify_contracts.js` → `CONTRACT_AND_SPEC_CROSSCHECK_PASSED`。
- **双视口浏览器实测（`1280×800` + `390×844`，`http://127.0.0.1:8765/index.html?v=1.2.1`）**：
  - 全程 **0 console error / 0 page error**；
  - 设置页「关于」显示 `v1.2.1 · 2026-12-19`，`#set-cefr-seed` 显示 `A1–C2` 参考词量区间；校准为 `B2 (65)` 后看板显示「估算词汇等级 · B2 中高级 · 动态练习分 65/100」；
  - 载入 6 个示例词（5 个 `B1` + 1 个 `A2`）完成 `复习` 闪卡全对结算：显示 `估算等级 B2 · 总作答 6 次（动态练习分，非真实词汇量测评）`、`结算词数 6`、`首次正确率 100%`、`词汇分变化 +0.5`（看板更新为 `65.5/100`，未跳升 `C1`）；
  - 手机端 `390×844` 在结算页、看板与设置页均 `overflowCount: 0`（无横向溢出）。

---

## 十三、阶段交接记录：v1.3.0 拍照识词与 2–3 篇全覆盖短文重构（2026-12-22 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改文件（均在白名单内）**：
  - 实现提交 `2203277`：`index.html`、`css/style.css`、`js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`
  - 留档提交：`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`js/adaptive.js`、`js/speech.js`、`js/modules/sentence.js`、`sync-worker/*`；`EL.Store`、`EL.Adaptive`、`EL.Speech`、`EL.Vocab`、`EL.Sentence`、`EL.App` 顶层导出键名 1:1 冻结（`EL.LLM` 按契约登记新增 `VISION_PRESETS`、`extractWordsFromImage`、`enrichWords`）。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.3.0`（实现提交 `2203277`）。
- **已完成项**：
  1. 按规则 2 先更新 `DESIGN_AND_TECH_SPEC.md` 至 `v1.3.0`（向后兼容新增 `settings.visionBaseUrl/visionApiKey/visionModel`、`words[].source/batchId`、缺省 `cefr: ""`、`articles[].sourceBatchId/partIndex/partTotal/missingWords/grammarPoints` 及错误码 `VISION_UNSUPPORTED`）；
  2. 移除旧「AI 按水平生成新词」UI 主入口（决策 `1B`），实现「拍照识词 / 相册选图 / 拖拽 / 粘贴截图 / 贴词录入」+ 客户端 Canvas 压缩（原图仅存内存、不落盘不上云）；
  3. 实现识别确认清单（勾选、改拼写/释义、删除、重复词标注、手动补词、实时计算拆篇数量）；
  4. 实现 `1–6 → 1 篇`、`7–12 → 2 篇`、`13–36 → 3 篇` 均衡全覆盖短文流水线生成（`buildInflectionBranches` 实检漏词并显式提示重试），同步后台按 `<=10` 词调用 `enrichWords` 补全音标/搭配/例句/助记/`cefr`，读完一键进入 **`去闪卡背本批词`**（复用 `v1.2.0` 回炉、`v1.2.1` 防虚高结算及 `wordnote_active_session_v1` 恢复键）；
  5. 在设置页新增可选「识图模型」区块与 4 个预设（`智谱 GLM-4V-Flash 免费`、`OpenRouter Free 免费`、`Gemini Flash 免费层`、`DeepSeek Flash 现有 Key`），跨域留空 `visionApiKey` 严禁泄露主 Key；`exportJSON(false)` 同步脱敏 `apiKey` 与 `visionApiKey`；
  6. `index.html` 静态资源统一加 `?v=1.3.0` 破除手机缓存；`APP_VERSION` 升至 `v1.3.0`。
- **未完成项 / 下阶段**：`v1.4.0 / Phase 2`（从短文抽取实用语法、`EL.Grammar`、底栏 5 项、语法联动造句）待用户决定模型后启动。
- **已知风险 / 待人工确认**：
  1. 真实拍照识图效果（智谱 `glm-4v-flash` / `openrouter/free` / `gemini` / `deepseek-flash` 手写体与书页识别准确度、CORS 与并发限速）待用户选定并填入视觉模型 Key 后用真机手机实拍联调；
  2. 顺手修复了 `verify_sync.js` 原硬编码日期 `"2026-12-19"` 跨日后失效的问题（改用 `EL.todayStr()`）以及 `parsePastedWordText` 不支持带数字词条（如 `term2 释义2`）的正则细节。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：
  - `node --check` 全部 7 个前端 JS 文件 → `NODE_CHECK_ALL_7_PASSED`；
  - `js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js` 表情符号扫描 → 全部 `NO_EMOJI`。
- **自动化测试（8 套全通过，退出码 `0`）**：
  - `verify_photo_vocab.js` → `ALL_PHOTO_VOCAB_ASSERTIONS_PASSED`（覆盖缺省 `cefr: ""`、识图配置复用与防跨域漏 Key、`image_url` 请求体、`VISION_UNSUPPORTED`、空结果显式报错、`>40` 词截断、`exportJSON(false)` 双 Key 脱敏、`overwrite` 保留双 Key、`mergeStates` LWW、14 词均衡拆 3 篇 `5+5+4` 全覆盖 + `missingWords` 实检 + 后台 `enrichWords` + 无原图落盘/上会话）；
  - `verify_flashcard.js` → `ALL_FLASHCARD_ASSERTIONS_PASSED`（已对齐贴词批次闪卡路径与 `APP_VERSION = "v1.3.0"`）；
  - `verify_anti_inflation.js` → `ALL_ANTI_INFLATION_ASSERTIONS_PASSED`（第 2 项改由 `review` 30 个 `B1` 到期词测试单轮封顶 `+2.5 → 30.5`）；
  - `verify_sync.js` → `ALL_SYNC_ASSERTIONS_PASSED`（改用 `EL.todayStr()`）；
  - `verify_worker.mjs` → `ALL_WORKER_ASSERTIONS_PASSED`；
  - `verify_blockers.js` → `ALL_BLOCKER_REGRESSION_ASSERTIONS_PASSED`（`zed` 现保留 `cefr: ""`，严格断言 `newScore === 28.2`）；
  - `verify_unit.js` → `ALL_UNIT_ASSERTIONS_PASSED`；
  - `verify_contracts.js` → `CONTRACT_AND_SPEC_CROSSCHECK_PASSED`（同步登记 `EL.LLM` 新增 3 导出）。
- **双视口浏览器实测（`1280×800` + `390×844`，`http://127.0.0.1:8765/index.html`）**：
  - 全程 **0 console error / 0 page error**；
  - 看板 Step 1 显示 `拍照识词，拆篇读短文再闪卡`；设置页「关于」显示 `v1.3.0 · 2026-12-22`，4 个识图预设、显隐保留未保存值及「清空并复用主接口」全部正常；
  - `学新词` 确认旧 AI 出词入口已彻底移除，新入口按钮齐备；贴入 14 词解析后显示 `14 / 14 · 拆成 3 篇` → 取消 2 项变 `12 / 14 · 拆成 2 篇` → 手动补 1 词变 `13 / 15 · 拆成 3 篇`；
  - 手机端 `390×844` 在确认清单、`学新词` 入口与设置页均 `0` 溢出。

---

## 十四、阶段交接记录：v1.3.1 AI 语义自动分篇与精简短文长度（2026-12-22 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改文件（均在白名单内）**：
  - 实现提交 `c669779`：`index.html`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`
  - 留档提交：`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`css/style.css`、`js/store.js`、`js/adaptive.js`、`js/speech.js`、`js/modules/sentence.js`、`sync-worker/*`；仅按规则 2 在 `EL.LLM` 登记新增 `planArticleGroups`。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.3.1`（实现提交 `c669779`）。
- **已完成项**：
  1. 先按规则 2 更新 `DESIGN_AND_TECH_SPEC.md` 至 `v1.3.1`；
  2. 在 `js/llm.js` 新增 `EL.LLM.planArticleGroups({ words })`（支持 1–3 组语义聚类，过滤幻觉词、超 3 组收口、漏归词补入最少组并返回 `uncoveredAttached`，空/失败显式抛错），并移除 `generateArticle()` 的 `130–220` 词硬下限（改为无下限越短越自然，透传 `themeZh`）；
  3. 在 `js/modules/vocab.js` 将确认按钮改为「确认并由 AI 分篇成文」，先调用 `planArticleGroups` 再按主题并发启动分篇短文与后台 `enrichWords`；分篇失败时显式展示错误并提供 **`重试 AI 分篇`** 与 **`改按词数均分`** 手动按钮（零静默降级）；
  4. `js/app.js` 升级 `APP_VERSION = "v1.3.1"`，`index.html` 资源参数升至 `?v=1.3.1`。
- **未完成项 / 下阶段**：`v1.4.0 / Phase 2`（从短文抽取语法）。
- **已知风险**：真实线上模型对「20 词合 1 篇」的语义判断质量与简洁度待用户配置 API Key 后实测微调 Prompt。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：`node --check` 全部 7 个 JS 文件 → `NODE_CHECK_ALL_7_PASSED`；`js/llm.js`、`js/modules/vocab.js`、`js/app.js` → 全部 `NO_EMOJI`。
- **自动化测试（8 套全通过，退出码 `0`）**：
  - `verify_photo_vocab.js` → `ALL_PHOTO_VOCAB_ASSERTIONS_PASSED`（含 20 词可合 1 篇、幻觉词过滤、漏归词补齐、超 3 组收口、空分组抛错、14 词按 `6+5+3` 变长分篇且透传 `themeZh`、Prompt 无 `130-220` 硬下限、分篇 `500` 失败不静默降级且手动点均分按钮成功拆 2 篇）；
  - `verify_flashcard.js`、`verify_anti_inflation.js`、`verify_sync.js`、`verify_worker.mjs`、`verify_blockers.js`、`verify_unit.js`、`verify_contracts.js` 全部通过。
- **双视口浏览器实测（`1280×800` + `390×844`，`http://127.0.0.1:8765/index.html`）**：
  - 全程 **0 console error / 0 page error**；
  - 设置页「关于」显示 `v1.3.1 · 2026-12-22`；确认页 10 词显示 `确认并由 AI 分篇成文`（无硬编码 `拆 2 篇`）；无 Key 点击后诚实展示 `AI 分篇失败：尚未配置 API Key...` 与 **`重试 AI 分篇`** / **`改按词数均分`**；
  - 手机端 `390×844` 下 `overflowCount: 0`（`0 / 104` 可见元素溢出）。

---

## 十五、阶段交接记录：v1.3.2 短文默认不保存与收藏管理（2026-12-22 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改文件（均在白名单内）**：
  - 实现提交 `c961865`：`index.html`、`js/modules/vocab.js`、`js/app.js`
  - 留档提交：`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`css/style.css`、`js/store.js`、`js/adaptive.js`、`js/speech.js`、`js/llm.js`、`js/modules/sentence.js`、`sync-worker/*`；`EL.*` 全部导出名与 `Schema v1` 零变更。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.3.2`（实现提交 `c961865`）。
- **已完成项**：
  1. 先更新 `DESIGN_AND_TECH_SPEC.md` 至 `v1.3.2`（保留 `v1.3.0` 说明，新增 `v1.3.2` 短文收藏说明）；
  2. 在 `js/modules/vocab.js` 将新生成短文（分批与单篇）改为仅存入内存 `tempArticles`，不自动调用 `EL.Store.addArticle()`；
  3. 短文卡片操作区新增 **`收藏 / 已收藏`** 切换钮，朗读与造句均兼容未收藏内存短文；取消收藏保留当前视图防误触丢失；
  4. 历史列表更名为 **`已收藏短文（N）`** 并新增 **`清空全部`**（逐篇 `deleteArticle` 记录 `tombstones` 防云端复活）；
  5. `js/app.js` 升级 `APP_VERSION = "v1.3.2"`，`index.html` 资源参数升至 `?v=1.3.2`。
- **未完成项 / 下阶段**：`v1.4.0 / Phase 2`（从短文抽取语法）。
- **已知风险**：无（存量已保存文章保留在「已收藏短文」中，用户可一键清空）。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：`node --check` 全部 7 个 JS 文件 → `NODE_CHECK_ALL_7_PASSED`；`js/modules/vocab.js`、`js/app.js` → `NO_EMOJI`。
- **自动化测试（8 套全通过，退出码 `0`）**：
  - `verify_photo_vocab.js` → `ALL_PHOTO_VOCAB_ASSERTIONS_PASSED`（含生成 3 篇后 `articles.length === 0`、点击收藏仅持久化该篇、切至第 2 篇不自动保存、清空全部写 `tombstones`、取消收藏后内存仍可读）；
  - `verify_flashcard.js`、`verify_anti_inflation.js`、`verify_sync.js`、`verify_worker.mjs`、`verify_blockers.js`、`verify_unit.js`、`verify_contracts.js` 全部通过。
- **双视口浏览器实测（`1280×800` + `390×844`，`http://127.0.0.1:8765/index.html`）**：
  - 全程 **0 console error / 0 page error**；
  - 设置页「关于」显示 `v1.3.2 · 2026-12-22`；验证 `已收藏 → 收藏 → 已收藏 → 清空全部` 全流程及底部提示准确切换；
  - 手机端 `390×844` 下 `overflowCount: 0`（`0 / 106` 可见元素溢出）。

---

## 十六、阶段交接记录：v1.3.3 词库紧凑列表与分页优化（2026-12-22 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次修改文件清单（白名单内）**：
  - 实现提交 `81d7a39`：`index.html`、`css/style.css`、`js/modules/vocab.js`、`js/app.js`
  - 留档提交：`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`DESIGN_AND_TECH_SPEC.md`（纯展示与分页修复，零契约/Schema 变更）、`AGENTS.md`、`manifest.json`、`js/store.js`、`js/adaptive.js`、`js/speech.js`、`js/llm.js`、`js/modules/sentence.js`、`sync-worker/*`。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.3.3`（实现提交 `81d7a39`）。
- **已完成项**：词库改为单卡紧凑分隔行（桌面单行 `48.8px`、缺省 `cefr` 不再误显 `B1`）+ 每页 30 词分页（`#wb-pager`、搜索/筛选回第 1 页且保焦）；`APP_VERSION = "v1.3.3"`，`index.html` 升至 `?v=1.3.3`。
- **未完成项 / 下阶段**：`v1.4.0 / Phase 2`（从短文抽取语法）。
- **已知风险**：无。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：`node --check` 全部 7 个 JS 文件 → `NODE_CHECK_ALL_7_PASSED`；`vocab.js`、`app.js` → `NO_EMOJI`。
- **自动化测试（8 套全通过，退出码 `0`）**：`verify_photo_vocab.js`（新增 30 词首屏切片与 `getWordbookPageSlice` 分页边界断言）、`verify_flashcard.js`、`verify_anti_inflation.js`、`verify_sync.js`、`verify_worker.mjs`、`verify_blockers.js`、`verify_unit.js`、`verify_contracts.js`。
- **双视口浏览器实测（`1280×800` + `390×844`，`86` 词）**：
  - 全程 **0 console error / 0 page error**；
  - 桌面端单卡 `30` 行 `.wb-row`（行高 **`48.8px`**），翻页 `1–30 → 31–60`、`#wb-search` 实时输入 `w6` 保焦筛选出 `11` 词并隐藏分页、清空恢复完整分页均通过；
  - 手机端 `390×844` 下 `0 / 513` 可见元素溢出。

---

## 十七、GitHub 远端托管与自动同步规则登记（2026-12-22 · 模型：Gemini 4 Helium）

- **远端仓库**：`https://github.com/rnr404272282-boop/wordnote`（`public`，无任何真实密钥）
- **GitHub Pages**：`https://rnr404272282-boop.github.io/wordnote/`（`main` 分支根目录 `/`）
- **新增规范**：`AGENTS.md` 新增**规则 8 · 发布同步推送（GitHub）**，以后每次完成版本提交与 Git Tag 后同步执行 `git push origin main --tags`；新增 `.gitignore` 防止误提交临时文件与本地密钥。

---

## 十八、阶段交接记录：v1.3.4 识词/贴词纠错与防漏词（2026-12-22 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单（用户确认方案：A 高亮+手动采纳 / 不再扫一遍 / A 仅限采集确认入口）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`js/store.js`、`js/adaptive.js`、`js/speech.js`、`js/modules/sentence.js`、`sync-worker/*`。`Schema v1` 零变更。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.3.4`（上一基线 `v1.3.3` / `24fc872`）。
- **已完成项**：
  1. 按规则 2 先更新 `DESIGN_AND_TECH_SPEC.md`（登记 `EL.LLM.auditWords` 与 `extractWordsFromImage` 可选输出字段 `totalVisible` / `unreadable` / `certainty` / `locationHint`）；
  2. `js/llm.js`：升级 `extractWordsFromImage` 逐行原文抄录（`maxTokens: 2400`、`totalVisible`、`unreadable`、仅 `unreadable` 非空时不抛错），新增 `EL.LLM.auditWords({ words })`（按 `index` 映射、英美变体判 `ok`、未覆盖/非法状态显式标 `uncertain`、结构异常抛错）；
  3. `js/modules/vocab.js` & `css/style.css`：图片压缩升至 `1920px / 0.85`（超 `1.6MB` 回退 `1600px / 0.75`）；进入确认页自动触发 `auditWords`；核对失败显式报错并提供「重试核对」；疑似错词/释义不符行高亮并支持单条采纳/忽略与一键采纳全部；漏词提醒与模糊占位行（默认未勾选）；原图点击放大弹窗（`1.8x` 切换，确认即释放内存）；`补拍追加 / 选图追加`（去重追加且失败保留原清单）；修改输入不丢焦且提交前拦截未处理疑似错词；
  4. `js/app.js` 升级 `APP_VERSION = "v1.3.4"`，`index.html` 静态资源升至 `?v=1.3.4`。
- **未完成项 / 下阶段**：
  - 词库存量错词体检（本版按用户选择暂不包含）；
  - `v1.4.0 / Phase 2`（从短文抽取实用语法、`EL.Grammar`、底栏 5 项、语法联动造句）；
  - 手机直连 `*.workers.dev` 同步失败的真机排查（待用户反馈直接访问 `/state` 的结果）。
- **已知风险 / 待人工确认**：
  - 真实线上视觉模型（`glm-4v-flash` / `openrouter/free` / `gemini`）输出 `totalVisible` 与 `unreadable` 的遵循度及 `auditWords` 实际耗时待真机实拍观察。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：
  - `node --check` 全部 7 个前端 JS 文件 → `NODE_CHECK_ALL_7_PASSED`；
  - `js/llm.js`、`js/modules/vocab.js`、`js/app.js` 表情符号扫描 → 全部 `NO_EMOJI`。
- **自动化测试（9 套全通过，退出码 `0`）**：
  - `verify_word_audit.js` → `ALL_WORD_AUDIT_ASSERTIONS_PASSED`（覆盖 `extractWordsFromImage` 原文 prompt、`maxTokens: 2400`、`totalVisible`、`unreadable`、仅 `unreadable` 不抛错；`auditWords` 的 `index` 匹配、错词/释义不符/英美变体/非法状态与漏项标 `uncertain`/异常抛错；UI 自动检错、单条采纳、一键采纳、忽略、提交拦截、核对失败不伪装 `ok` 与重试恢复；`1920px` 压缩、模糊占位未勾选不入库、原图放大弹窗、追加去重与追加失败保清单、无原图/核对字段入库）；
  - `verify_photo_vocab.js`（已补充 `auditWords` mock）、`verify_flashcard.js`、`verify_anti_inflation.js`、`verify_sync.js`、`verify_blockers.js`、`verify_unit.js`、`verify_contracts.js`（已登记 `EL.LLM.auditWords`）、`verify_worker.mjs` 全部通过。
- **双视口真实浏览器验证（Chrome CDP `1280×800` + `390×844`，`http://127.0.0.1:8766/index.html`）**：
  - 全程 **`0` console error / `0` page exception**；
  - 设置页「关于」显示 `v1.3.4 · 2026-12-22`；真实鼠标点击验证 `贴词录入 → 返回 → 贴词录入 → 解析词表` 均正常；
  - 无 Key 时诚实显示 `自动拼写核对失败` / `尚未检错` / `重试核对`；模拟核对返回后验证 2 处问题高亮、单条采纳变 `receive`、忽略后显示 `未发现明显异常`、拍照流程 `疑似漏词提醒` / `偏模糊` / `补填单词（原图似 h...e）` / 放大弹窗 `role="dialog"` 与 `is-zoomed` 全部通过；
  - 桌面 `scrollWidth: 1265 / innerWidth: 1280`；手机 `390×844` 下 `scrollWidth: 390 / innerWidth: 390`，`offenderCount: 0`。
  - *(注：内置 `webview_browser` 子代理在 `贴词录入` 视图上点击 `#btn-paste-parse`/`#btn-scan-back-entry` 未响应且不支持 `fetch` mock，已改用本机真实 Chrome + CDP 真实鼠标事件完整复核并截图确认无任何前端缺陷。)*

---

## 十九、阶段交接记录：v1.3.5 短文选词修复、全文点词查义与短语双通道查询（2026-12-22 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单（用户已批准 `article_reader_lookup_plan.md`，按 3 项推荐 A 执行）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`js/store.js`、`js/adaptive.js`、`js/speech.js`、`js/modules/sentence.js`、`sync-worker/*`。`Schema v1` 零变更。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.3.5`（上一基线 `v1.3.4` / `cb8112d`）。
- **已完成项**：
  1. 先更新 `DESIGN_AND_TECH_SPEC.md`（§3.3.1 改用可选中内联 `<span>`，§4.3/§4.4 登记 `EL.LLM.lookupTermInContext`）；
  2. `js/llm.js` 新增 `lookupTermInContext({ term, contextSentence })`（严格校验非空 `meaning`、`cefr` 白名单校验、失败抛错）；
  3. `js/modules/vocab.js` & `css/style.css`：重写 `highlightArticleContent` 为全词可选中 `<span>` + `.art-word-wrap` 词尾标点不换行（含 `."` 组合与多词目标短语 `gold medal` 优先匹配）+ `.article-body` 事件委托；升级 `openArticleWordPopup` 支持词库/变形原形 0ms 秒开、`lookupCache` 内存缓存、语境 `本句中` 释义、失败重试、左右一键扩词与「加入词库 / 去造句」；新增 `selectionchange` 底部 `#article-sel-bar` 及 `onLeave` 清理；
  4. `js/app.js` 升级 `APP_VERSION = "v1.3.5"`，`index.html` 升至 `?v=1.3.5`。
- **未完成项 / 下阶段**：
  - `v1.4.0 / Phase 2`（从短文抽取实用语法、`EL.Grammar`、底栏 5 项、语法联动造句）；
  - 手机直连 `*.workers.dev` 同步排查（待用户反馈直接访问 `/state` 的结果）。
- **已知风险 / 待人工确认**：真机 iPhone Safari 长按划词触发 `selectionchange` 时的手感及 `Copy | Search` 菜单间距待用户刷新线上页实测。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：`node --check` 全部 7 个 JS 文件通过；`js/llm.js`、`js/modules/vocab.js`、`js/app.js` 均为 `NO_EMOJI`。
- **自动化测试（10 套全通过，退出码 `0`）**：
  - 新增 `verify_article_lookup.js` → `ALL_ARTICLE_LOOKUP_ASSERTIONS_PASSED`（零 `<button>`、`gold medal` 多词目标短语整体匹配、普通词与 `Maya's`/`well-known`、`.` 与 `."` 紧贴不换行、XSS 转义、`lookupTermInContext` 校验、词库/变形 0 token 秒开、缓存命中、左右扩词查短语、加入词库、失败重试）；
  - `verify_word_audit.js`、`verify_photo_vocab.js`、`verify_flashcard.js`、`verify_anti_inflation.js`、`verify_sync.js`、`verify_blockers.js`（已对齐统一 `showModalHtml` 与新 `span` 高亮结构）、`verify_unit.js`、`verify_contracts.js`（已登记 `lookupTermInContext`）、`verify_worker.mjs` 全部通过。
- **双视口真实 Chrome CDP 验证（`1280×800` + `390×844`）**：
  - `errorCount: 0`；设置页「关于」显示 `v1.3.5 · 2026-12-22`；`.article-body` 内 `<button>` 数量 `0`；
  - 桌面 `1280/1280`、手机 `390/390` 零溢出；`made porridge` 选区自然连续、`relief.` 标点同行不掉行；`#article-sel-bar` 精确停靠在底栏上方（`barBottom: 770 <= navTop: 780`）；`短语详情` 弹窗、`本句中`、`+ for / + to` 扩词与 `加入词库` 全部通过。

---

## 二十、阶段交接记录：v1.4.0 Phase 2 实用语法模块与双目标造句（2026-12-24 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单（用户已确认「全按推荐」）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/store.js`、`js/adaptive.js`、`js/llm.js`、`js/modules/vocab.js`、`js/modules/grammar.js`（新增）、`js/modules/sentence.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`js/speech.js`、`sync-worker/*`。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.4.0`（上一基线 `v1.3.5` / `009456e`）。
- **已完成项**：
  1. 先按规则 2 更新 `DESIGN_AND_TECH_SPEC.md` 至 `v1.4.0`（登记 `grammarProgress`、`tombstones.grammarProgress`、`"grammar"` 路由、`grammar.js` 加载顺序、`EL.Grammar` / `EL.Adaptive.recordGrammarResult` / `EL.LLM` 3 导出 / `EL.Sentence.launchWithGrammar`）；
  2. `js/store.js` & `js/adaptive.js`：向后兼容补齐 `grammarProgress` 初始化与 `mergeStates` LWW/软删除；启用 `recordGrammarResult`（阻尼加分/答错扣 `0.9` 并写 `weakTags`/达标标 `mastered`）及 `Grammar CEFR` 画像注入；
  3. `js/llm.js`：新增 `extractGrammarFromArticle`（强校验 `sourceSentence` 存在原文并过滤幻觉项）、`generateGrammarLesson`、`generateGrammarQuiz`（答案必在选项中）；`evaluateSentence` 透传可选 `targetGrammar`；
  4. 新增 `js/modules/grammar.js`（`EL.Grammar`：短文抽语法缓存、18 项常用语法清单、讲义缓存与微测验、一键带入造句），并在 `vocab.js` / `sentence.js` / `app.js` / `index.html` / `css/style.css` 完成串联与 5 项底栏适配（`?v=1.4.0`）。
- **未完成项 / 下阶段（`v1.4.1`）**：
  - `SpeechRecognition` 网页语音输入与短文阅读理解题；
  - 手机直连 `*.workers.dev` 同步排查（待用户反馈 `/state` 测试结果）。
- **已知风险**：真实线上模型抽取 `sourceSentence` 的逐字遵循度与讲义精简度待用户实测观察。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：`node --check` 全部 8 个 JS 文件通过（`NODE_CHECK_ALL_8_PASSED`）；全部 7 个核心/业务 JS 均为 `NO_EMOJI`。
- **自动化测试（11 套全通过，退出码 `0`）**：
  - 新增 `verify_grammar.js` → `ALL_GRAMMAR_ASSERTIONS_PASSED`（旧备份兼容、`sourceSentence` 硬校验拦截幻觉与全错抛错、讲义/测验 Schema 校验、`recordGrammarResult` 记分与 `mastered`、`mergeStates` LWW/tombstones、18 项语法清单、文章缓存、讲义缓存、微测验、`launchWithGrammar` 与 `evaluateSentence` 提示词联动）；
  - `verify_article_lookup.js`、`verify_word_audit.js`、`verify_photo_vocab.js`、`verify_flashcard.js`、`verify_anti_inflation.js`、`verify_sync.js`、`verify_blockers.js`、`verify_unit.js`、`verify_contracts.js`（已更新 8 脚本加载顺序与全部新增公开导出）、`verify_worker.mjs` 全部通过。
- **双视口真实 Chrome CDP 验证（`1280×800` + `390×844`）**：
  - `errorCount: 0`；设置页「关于」显示 `v1.4.0 · 2026-12-24`；
  - 侧栏与手机底栏均为 5 项（`今日 / 单词 / 语法 / 造句 / 设置`），`wrappedNav: 0`，桌面 `1280/1280` 与手机 `390/390` 零溢出；
  - `抽取语法 → 过滤 1 条幻觉句 → 缓存 1 项 → 详讲义 → 答对微测验（grammarScore 28→29）→ 带入造句显示目标语法` 全链路通过。

---

## 二十一、阶段交接记录：v1.4.1 审计阻断项 1–7 与非阻断项 1–5 精准修复（2026-12-24 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次修改白名单文件**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`（升至 `?v=1.4.1`）、`css/style.css`、`js/store.js`、`js/llm.js`、`js/modules/grammar.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`js/adaptive.js`、`js/speech.js`、`js/modules/vocab.js`、`js/modules/sentence.js`、`sync-worker/*`。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.4.1`（上一基线 `v1.4.0` / `a00b91b`）。
- **逐项收口状态**：
  - 阻断 1（T1/T2）：`EL.Grammar.onLeave()` + `isActiveView` + `app.js navigate()` 离开守卫（已先登记 spec §4.3 与 `verify_contracts.js`）；
  - 阻断 2（T3）：`openFromArticle()` 与 `#gram-article-select` change 递增 `extractRunId` 并清状态；
  - 阻断 3（T4）：`store.js clearAll()` 派发 `wordnote:cleared` 彻底重置 `EL.Grammar` 缓存，`currentArticleFromStore` 区分已保存与未收藏临时短文；
  - 阻断 4（T5）：`extractGrammarFromArticle` 词数/长度门禁 + 首尾词边界匹配；
  - 阻断 5（T6）：`generateGrammarLesson` 强制校验 `breakdown / chinglish / templates` 均为数组且各自至少 1 条有效项；
  - 阻断 6（T8）：`store.js` `isSafeKey()` 拦截 `__proto__ / constructor / prototype`；
  - 阻断 7：`.grid-2/.grid-3 > .card + .card { margin-top: 0; }`，`.grid-3` 断点延后至 `1024px`；
  - 非阻断 1–5（T7/T9/T10/T11/T12）：全部收口（`generateGrammarQuiz` 严禁静默丢题与重复选项、看板恢复 `复习与听写` 与 `读短文`、`#btn-apply-cefr` 校准 `grammarScore`、稳定 ID `"artg_" + slug`、同步 `DESIGN_AND_TECH_SPEC.md` 六个集合/目录树/登记表）。
- **待复审项**：交回审计窗口复核 `v1.4.1`。
- **已知风险 / 待人工确认**：无新增阻断；`v1.4.2` 可安排 `SpeechRecognition` 与短文阅读理解题。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：`node --check` 全部 8 个 JS 文件通过（`NODE_CHECK_ALL_8_PASSED`）；全部 7 个核心/业务 JS 均为 `NO_EMOJI`。
- **自动化测试（11 套全通过，退出码 `0`）**：
  - `verify_grammar.js`（已覆盖 **T1–T8 & T11**）→ `ALL_GRAMMAR_ASSERTIONS_PASSED`；
  - `verify_contracts.js`（已登记 `EL.Grammar.onLeave`）、`verify_flashcard.js`、`verify_anti_inflation.js`、`verify_article_lookup.js`、`verify_word_audit.js`、`verify_photo_vocab.js`、`verify_sync.js`、`verify_blockers.js`、`verify_unit.js`、`verify_worker.mjs` 全部通过。
- **三视口真实 Chrome CDP 验证（`1280×800` / `768×800` / `390×844`）**：
  - `errorCount: 0`；设置页「关于」显示 `v1.4.1 · 2026-12-24`；
  - `1280×800`：3 张等级卡 `y: 186.08 / h: 124.44 / mt: "0px"`（`allSameTop: true`, `allSameHeight: true`），恢复 `复习与听写` 与 `读短文`，`sw: 1280 / iw: 1280`；
  - `768×800`：3 张等级卡单列舒适堆叠（`w: 445`, `mt: "0px"`, `stackedCleanly: true`），`sw: 753 / iw: 768`；
  - `390×844`：`wrappedNav: 0`，`sw: 390 / iw: 390`；
  - 实测 `#btn-apply-cefr`（`B2`）将 `vocabScore / grammarScore / outputScore` 全校准为 `65`；浏览器端实测 **T1**（切到设置页不被覆盖）与 **T4**（`clearAll` 后清空 `SECRET_OLD_ARTICLE`）均通过。

---

## 二十二、阶段交接记录：v1.4.2 教师实测 Batch 1 高收益速修（2026-12-28 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单（用户确认先做 Batch 1 共 9 项）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/speech.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改文件（均在白名单内，零越界改动）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/speech.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`js/store.js`、`js/adaptive.js`、`js/llm.js`、`js/modules/grammar.js`、`js/modules/sentence.js`、`sync-worker/*`。`Schema v1` 与全部 `EL.*` 导出签名零变更。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.4.2`（上一基线 `v1.4.1` / `b134e8e`）。
- **已完成项（全部 9 项 Batch 1 条目）**：
  1. **FB-01（`js/modules/vocab.js`）**：重构 `parsePastedWordText` 支持行首序号/项目符号剥离、可选音标（`/.../` / `[...]`）、单一与复合词性（`v.`/`n.`/`adj.`/`phr.`/`v.&n.` 等）、完整中文标点保留（`，；（）、……`），单行 2–6 词短语默认不按空格拆碎，并将 `pos` 与 `ipa` 写入 `scanItem`；
  2. **FB-02（`js/modules/vocab.js`、`css/style.css`）**：确认词单每行新增词性输入与实时发音试听；词库行可点击打开 `role="dialog"` 详情与编辑弹窗（可改 `word/pos/meaning/cefr/status/collocations/example/exampleZh/tip`，改拼写时迁移记录、删旧键并写 `tombstones`）；
  3. **FB-04（`js/modules/vocab.js`）**：自包含升级 `buildInflectionBranches` 内置 ~160 组高频不规则动词/名词/比较级变形，支持多词短语首词变形（`take pride in → took pride in`、`be used to → was used to`）、可分动词短语插代词（`give up → gave it up`）与名词短语复数（`gold medal → gold medals`）；
  4. **FB-05（`js/modules/vocab.js`）**：修复听写 `pos` 为空露前导点 ` · `，修复 `renderWordCard` 对空 `cefr`/`pos` 假标 `B1` 与占位 `词`；
  5. **FB-06（`js/modules/vocab.js`、`css/style.css`）**：听写新增「听音拼写 / 看义默写（静音）」切换、多词短语 `短语 · 共 N 词` 提示、拼错后自动末尾回炉 +「立即再拼一遍」+ 隐藏「已认识（跳过）」、整组听写结算卡（词数/首次正确率/错词清单/`再听错词`）及进入听音模式自动播第 1 词；
  6. **FB-08（`js/modules/vocab.js`）**：确认页底部新增「直接入库并去闪卡」与「直接入库并去听写」分流，无 API Key 时零 LLM 请求、无红框报错直接开练，有 Key 时后台静默补全词卡；
  7. **FB-12（`DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/app.js`）**：先登记 §4.5 `#sb-grammar-cefr`，桌面侧栏补「语法」等级徽章并接入 `updateChrome()`；
  8. **FB-13（`js/speech.js`）**：2 词及以上短语直走 TTS 消除有道单字接口等待，单字超时收紧至 `1500ms`；
  9. **FB-17（`js/modules/vocab.js`）**：词库 `#wb-search` 占位符精简为 `搜索单词或释义`；同步升级 `APP_VERSION = "v1.4.2"` 与 `index.html` `?v=1.4.2`。
- **未完成 / 下一批次（Batch 2 · `v1.5.0`）**：
  - `FB-03`（`settings.learnerStage` 默认 `"adult"` + 初中校园造句场景/Prompt 适配）、`FB-07`、`FB-09`、`FB-10`、`FB-11`、`FB-14`、`FB-15`、`FB-16`；
  - Batch 3 规划：`FB-18`（打印默写纸/错词本）、`FB-19`（语音输入与短文阅读理解题）。
- **已知风险 / 阻断项**：无代码阻断项；真机手机端听写静音/听音切换手感待线上更新后实测体验。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：
  - `node --check` 全部 8 个 JS 文件 → `NODE_CHECK_ALL_8_PASSED`（退出码 `0`）；
  - 全量 8 个 JS 文件装饰 Emoji 扫描 → `ALL_8_JS_NO_EMOJI_OK`。
- **自动化测试（12 套全通过，退出码 `0`）**：
  - 新增 `verify_teacher_batch1.js` → `ALL_TEACHER_BATCH1_ASSERTIONS_PASSED`（覆盖全部 9 项：`FB-01` 样本 A + 音标 + 复合词性、`FB-02` 确认页词性/试听 + 词库详情/编辑/改键迁移与 tombstone、`FB-04` 不规则与短语动词高亮/覆盖、`FB-05` 无前导点与无假 `B1`、`FB-06` 静音/短语词数/回炉/结算/隐藏跳过/自动播音、`FB-08` 无 Key 直接进闪卡与听写零请求、`FB-12` `#sb-grammar-cefr` 同步、`FB-13` 短语直走 TTS、`FB-17` 占位符）；
  - `verify_contracts.js`（已增加 `#sb-grammar-cefr` 跨文档校验）、`verify_unit.js`、`verify_blockers.js`、`verify_sync.js`、`verify_flashcard.js`、`verify_anti_inflation.js`、`verify_photo_vocab.js`、`verify_word_audit.js`、`verify_article_lookup.js`、`verify_grammar.js`、`verify_worker.mjs` 全部通过。
- **三视口真实 Chrome CDP 验证（`1280×800` / `768×800` / `390×844`）**：
  - `errorCount: 0`；设置页「关于」显示 `v1.4.2 · 2026-12-28`；桌面侧栏 `#sb-vocab-cefr` / `#sb-grammar-cefr` / `#sb-output-cefr` 均随校准同步为 `B1`；
  - 实测粘贴样本 A 6 行解析出全部 6 词（含 `v.`/`n.` 与完整中文逗号括号及 4 词短语 `get on well with`）、直接入库去听写切换静音模式无前导点且显示 `短语 · 共 3 词`、拼错后隐藏「已认识（跳过）」、词库点行弹窗无假 `B1` 且编辑保存生效；
  - 桌面 `1265/1280`、平板 `753/768`、手机 `390/390`（词库、听写、确认页）均零横向溢出，已截图人工复核。

---

## 二十三、阶段交接记录：v1.4.3 例句与短文朗读外语误选及卡死修复（2026-12-28 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次修改文件清单（精准热修，零契约/Schema 变更）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/speech.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件**：`AGENTS.md`、`manifest.json`、`css/style.css`、`js/store.js`、`js/adaptive.js`、`js/llm.js`、`js/modules/grammar.js`、`js/modules/sentence.js`、`sync-worker/*`。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.4.3`（上一基线 `v1.4.2` / `ff30f1a`）。
- **根因与完成项**：
  1. `js/speech.js` `scoreEnglishVoice` 增加 `/^en(?:-|$)/` 硬性过滤，彻底拦截 `es-US`、`ru-RU`（`Russian` 含 `us`）、`uk-UA`（`Ukrainian` 含 `uk`）、`de-AT`（`Austrian`）、`eu-ES`（`Euskara`）等非英语语音误匹配，并屏蔽 Apple `Albert/Bad News/Bahh/Bubbles/Zarvox` 等特效语音；本地英语语音优先于远端在线语音；
  2. `js/speech.js` `speakTTSChunks` 增加 `activeUtterance` 模块级防 GC 引用、消除双重 `cancel()`、打断播报时等待 `60ms` 再 `speak()`（防 Chromium/WebKit 吞音）、自动 `resume()` 解冻 `paused`、`<=120` 字断句防 15s 截断、3.2s 启动看门狗与最多 2 次备用英文语音重试及显式失败提示；
  3. `js/modules/vocab.js` 修复 `#btn-read-article` 状态同步（校验 `isReadingArticle && EL.Speech.isSpeaking()` 并原地切换按钮文案，被点词/例句打断时即时复位）；
  4. `js/app.js` 设置页新增 `#btn-test-sentence`「试听例句」按钮并展示语音「本地/在线」标签；`APP_VERSION = "v1.4.3"`，`index.html` 升至 `?v=1.4.3`。
- **下一批次**：教师实测 Batch 2（`v1.5.0`）。
- **已知风险**：若用户操作系统本身完全未安装任何英文 TTS 语音包且浏览器离线，页面会显式提示「未检测到系统英文语音包，建议在系统设置添加英语语音或使用 Edge 浏览器」（不再默默用俄语/乌克兰语/搞怪音乱读或卡死）。

### [规则 7 · 验收留证]
- **静态语法与表情扫描**：`node --check` 全部 8 个 JS 文件通过；全量 8 个 JS 均为 `ALL_8_JS_NO_EMOJI_OK`。
- **自动化回归测试（13 套全通过，退出码 `0`）**：
  - 新增 `verify_speech_fix.js` → `ALL_SPEECH_FIX_ASSERTIONS_PASSED`（覆盖外语误匹配拦截、Apple 特效音屏蔽、本地优先/Edge 英文优先、中断防吞音与 `paused` 恢复、失败备用语音重试与显式 Toast、`<=120` 字符安全分块）；
  - 其余 12 套（`verify_teacher_batch1.js`、`verify_contracts.js`、`verify_unit.js`、`verify_blockers.js`、`verify_sync.js`、`verify_flashcard.js`、`verify_anti_inflation.js`、`verify_photo_vocab.js`、`verify_word_audit.js`、`verify_article_lookup.js`、`verify_grammar.js`、`verify_worker.mjs`）全部通过。
- **双视口真实 Chrome CDP 验收（`1280×800` / `390×844`）**：`errorCount: 0`，设置页 `v1.4.3` 与 `#btn-test-sentence` 正常，短文 `朗读全文 ↔ 停止朗读` 原地切换与外部打断后再次点击立即播报均通过，桌面与手机均零溢出。

---

## 二十四、阶段交接记录：v1.4.4 Batch A 低风险速修（2026-12-29 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **本次允许修改的文件白名单（Batch A 6 项，零 Schema 与 `EL.*` 公开契约变更）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **实际修改文件（全部在白名单内，零越界、零未授权重构）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **未触碰文件（明确保留）**：`js/speech.js`（完整保留 `v1.4.3` 朗读热修）、`parsePastedWordText`（完整保留 `v1.4.2` 课本格式解析）、`js/store.js`、`js/adaptive.js`、`js/llm.js`、`js/modules/grammar.js`、`js/modules/sentence.js`、`AGENTS.md`、`manifest.json`、`sync-worker/*`。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.4.4`（上一基线 `v1.4.3` / `9003aa6`）。
- **已完成项（Batch A 全部 6 项 + 全部对齐提醒）**：
  1. **听写模式切换重置**（`js/modules/vocab.js`）：切换「听音拼写 / 看义默写（静音）」时清零 `dictSubmitted`、`dictHintVisible`、撤销未消费的末尾回炉重复项、恢复可编辑空输入框；
  2. **词卡空字段折叠**（`js/modules/vocab.js`）：`renderIpaLineHtml` 覆盖 `renderWordCard`、`renderFlashcardView`、`renderLookupCardBody`——双侧音标为空隐藏整行，单侧有值仅显有值侧；搭配、例句、翻译、助记为空一律折叠；
  3. **全模块 1:1 Hash 路由**（`js/app.js`、`js/modules/vocab.js`）：`#/today`（今日）、`#/learn`（学新词）、`#/words`（词库）、`#/review`（复习）、`#/dictation`（听写）、`#/article`（短文）、`#/grammar`（语法）、`#/sentence`（造句）、`#/settings`（设置）；支持刷新保持当前页、前进/后退与直接访问不空白，未知 hash 安全回退 `#/today`；
  4. **提前结算自定义确认弹窗**（`js/modules/vocab.js`、`css/style.css`）：作为模块内 `openConfirmModal` 复用 `EL.App.openModal`（`role="dialog"`）替换提前结算原生 `window.confirm()`，保持 `EL.App` 5 个公开导出完全冻结；
  5. **设置页说人话与 `<details>` 折叠**（`js/app.js`、`css/style.css`）：识图独立模型、Cloudflare Worker 中转、`SYNC_TOKEN`、Schema 说明均收入 `<details>` 折叠区并附通俗解释；
  6. **首次三步新手引导**（`js/app.js`、`css/style.css`）：首次空词库打开今日页显示 3 步引导（录入单词 → 闪卡学习 → 每日复习），可跳过、可从「设置 → 关于」重看；完成标记存于独立本机键 `wordnote_onboarding_done_v1`，不污染 Schema 或 JSON 导出。
- **待复审与下一批次**：
  - 本批次 `v1.4.4` 已推送 `origin main --tags`，交回审计窗口复审；
  - 审计通过后启动 **Batch B（`v1.5.0` · 学习水平模型）**，届时先更新 `DESIGN_AND_TECH_SPEC.md` §4.2/4.3/4.6（含 `schemaVersion: 1 → 2`、`answerLog`、`dailyStats`、`levelSnapshot`、`levelResetAt`、`masteryLevel` 及 `index.html` `#sb-*-cefr` 占位改 `"--"`）再写代码。
- **已知风险 / 阻断项**：无。

### [规则 7 · 验收留证]
- **静态语法与规范**：`node --check` 全部 8 个 JS 文件通过（`NODE_CHECK_ALL_8_PASSED`）；全量 8 个 JS 均为 `ALL_8_JS_NO_EMOJI_OK`。
- **自动化回归测试（14 套全通过，退出码 `0`）**：
  - 新增 `verify_batch_a.js` → `ALL_BATCH_A_ASSERTIONS_PASSED`（覆盖听写切模式重置、双空/单侧音标折叠、全部 9 条 Hash 路由与 `hashchange`/未知回退、提前结算自定义弹窗零 `window.confirm`、设置页 `<details>` 与通俗说明、新手引导 3 步与独立键隔离）；
  - `verify_contracts.js`（证明 `EL.App` 导出 1:1 冻结未漂移）、`verify_flashcard.js`（已同步适配提前结算自定义弹窗与 `v1.4.4`）、`verify_speech_fix.js`、`verify_teacher_batch1.js`、`verify_unit.js`、`verify_blockers.js`、`verify_sync.js`、`verify_anti_inflation.js`、`verify_photo_vocab.js`、`verify_word_audit.js`、`verify_article_lookup.js`、`verify_grammar.js`、`verify_worker.mjs` 全部通过。
- **三视口真实 Chrome CDP 验收（`1280×800` / `390×844` / `360×800`）**：
  - `errorCount: 0`；设置页 `v1.4.4`、3 处 `<details>` 默认全折叠；
  - 实测 `#/words` 整页刷新停留在词库页、`#/sentence` 点浏览器后退回到 `#/grammar`；
  - 实测单侧 `UK /ɪnˈkʌrɪdʒ/` 仅显英音、双空音标隐藏整行、听写答错切模式清空反馈与输入框、提前结算弹出 `role="dialog"` 确认框；
  - 桌面 `1265/1280`、手机 `390/390` 与窄屏 `360/360`（新手引导、确认弹窗、设置页）均零横向溢出，已逐张截图人工视觉复核。

---

## 二十五、阶段交接记录：v1.4.5 短文长度硬约束、5xx 自动重试与主导航唯一高亮（2026-12-29 · 模型：Gemini 4 Helium）

### [规则 3 · 范围锁定]
- **实际改动文件（7 个，零 Schema 与 `EL.*` 导出签名变更）**：
  - `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`
- **严格保留项确认**：`js/speech.js` 与 `parsePastedWordText`（待用户手动粘贴复核）均**未改动**；`js/store.js`、`js/adaptive.js`、`js/modules/grammar.js`、`js/modules/sentence.js`、`css/style.css` 未触碰。

### [规则 5 · 交接状态与基线]
- **可回滚基线**：分支 `main`，标签 `v1.4.5`（上一基线 `v1.4.4` / `7202a2b`）。
- **已完成项（全部 3 项补充修复）**：
  1. **短文分档长度与每句 ≤2 目标词硬约束**（`js/llm.js`、`js/modules/vocab.js`）：`getArticleLengthSpec` 按词数分档（6 词 ≥60 词/6–8 句、10 词 ≥90 词/6–9 句、15 词 ≥120 词/8–12 句、20 词 ≥150 词/10–15 句、30 词 ≥200 词/12–18 句），硬约束每句至多 2 个目标词且分篇模式禁止单句敷衍；`maxTokens` 上限放宽至 `2400`；界面文案移除「每篇越短越自然」。
  2. **AI 5xx / 网络瞬态错误自动重试一次**（`js/llm.js`）：`rawChatCompletion` 遇到 HTTP `5xx` 或瞬态网络/超时异常时自动等待 `450ms` 重试一次，仍败如实抛错；4xx/缺 Key/不支持识图不重试。
  3. **主导航唯一高亮**（`js/app.js`）：新增 `syncNavHighlight()`，在 `updateChrome()`、`navigate()` 与 `hashchange` 时先清除全部 `[data-nav]` 高亮与非当前按钮焦点，再按当前路由设置唯一高亮。
- **待人工/线上确认**：6/10/15/20 词四档在真实 DeepSeek `deepseek-chat` 下的实测字数与 100% 覆盖率，以及贴词录入手动粘贴复核。

### [规则 7 · 验收留证]
- **静态校验**：`node --check` 全部 8 个 JS 文件通过；全量 8 个 JS 均为 `ALL_8_JS_NO_EMOJI_OK`。
- **自动化回归测试（15 套全通过，退出码 `0`）**：
  - 新增 `verify_v145.js` → `ALL_V145_ASSERTIONS_PASSED`（覆盖 2/6/10/15/20/30 词六档 prompt 约束、500/网络错误自动重试成功、持续 503 重试 1 次后如实报错、401 不重试、污染双高亮被清空并唯一恢复）；
  - 其余 14 套全部通过（`verify_photo_vocab.js`、`verify_word_audit.js`、`verify_article_lookup.js`、`verify_flashcard.js`、`verify_anti_inflation.js` 已对齐新篇幅约束、5xx 重试等待与 `v1.4.5`）。
- **真实 Chrome CDP 验收**：8 条 hash 连续切换 + `launchWithWords` 跨模块跳转后侧栏与底栏始终严格仅 1 项 `.is-active`，设置页显示 `v1.4.5`，`errorCount: 0`。












