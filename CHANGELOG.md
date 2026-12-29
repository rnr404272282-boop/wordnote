# 版本更新记录（CHANGELOG）

> 记录 **WordNote · 英语笔记** 各版本的改动内容、对应 Git 标签与可回滚提交，便于日常查阅与跨模型交接对照。  
> 配套文档：[DESIGN_AND_TECH_SPEC.md](./DESIGN_AND_TECH_SPEC.md)（契约与规范） · [AGENTS.md](./AGENTS.md)（协作规则） · [HANDOFF.md](./HANDOFF.md)（交接账本）

---

## 版本索引总览

| 版本 | 日期 | Git 标签 | 关联提交 | Schema | 核心主题 |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **v1.4.5** | 2026-12-29 | `v1.4.5` | 本次提交 | `v1` | `v1.4.4` 实测补充修复（短文分档长度/每句 ≤2 词硬约束、AI 5xx/网络错误自动重试一次、主导航唯一高亮防双高亮） |
| **v1.4.4** | 2026-12-29 | `v1.4.4` | `7202a2b` | `v1` | Batch A 低风险速修（听写切模式清反馈、词卡空字段与单侧音标折叠、1:1 Hash 路由、提前结算自定义弹窗、设置页 `<details>` 说人话、首次三步新手引导） |
| **v1.4.3** | 2026-12-28 | `v1.4.3` | `9003aa6` | `v1` | 修复例句与短文朗读误选外语/搞怪语音及二次点击卡死无响应（严格英语过滤、屏蔽特效音、防 GC 丢回调、消除同步 cancel+speak 吞音与看门狗自动恢复） |
| **v1.4.2** | 2026-12-28 | `v1.4.2` | `ff30f1a` | `v1` | 教师实测 Batch 1 高收益速修（9 项 `FB-01/02/04/05/06/08/12/13/17`：课本贴词格式解析、确认页词性/试听、词库详情与编辑、不规则/短语动词高亮、听写静音/回炉/结算、直接入库去闪卡/听写、侧栏语法等级、短语发音与手机搜索框优化） |
| **v1.4.1** | 2026-12-24 | `v1.4.1` | `b134e8e` | `v1` | 修复 `v1.4.0` 审计阻断项 1–7 与非阻断项 1–5（异步切页守卫、并发切文、清库残留、原句词边界校验、防原型污染、卡片对齐与文档同步） |
| **v1.4.0** | 2026-12-24 | `v1.4.0` | `a00b91b` | `v1` | Phase 2 实用语法模块（`EL.Grammar`、文中抽真句+原句硬校验、18 项常用语法地图、讲义/中式对比/3 题微测验、双目标造句、5 项底栏与 `grammarProgress` 同步） |
| **v1.3.5** | 2026-12-22 | `v1.3.5` | `009456e` | `v1` | 修复短文 iOS 选词与标点孤行（纯内联可选中 `span` + 标点不换行），支持全文任意词点查与短语双通道查询（`lookupTermInContext`） |
| **v1.3.4** | 2026-12-22 | `v1.3.4` | `cb8112d` | `v1` | 识词/贴词双阶段纠错（`auditWords`）与防漏词（原文抄录、`totalVisible`、模糊占位、1920px 压缩、点图放大与补拍追加） |
| **v1.3.3** | 2026-12-22 | `v1.3.3` | `81d7a39`, `0e05868` | `v1` | 词库改为紧凑列表行（单卡分隔线）+ 每页 30 词分页，搜索/筛选自动回第 1 页并保焦 |
| **v1.3.2** | 2026-12-22 | `v1.3.2` | `c961865`, `f654b3c` | `v1` | 短文默认不保存（仅驻留会话内存），新增「收藏 / 已收藏」切换与「已收藏短文」清空全部 |
| **v1.3.1** | 2026-12-22 | `v1.3.1` | `c669779`, `1764c15` | `v1` | AI 语义自动分篇（`planArticleGroups` 判断合 1 篇或拆 2–3 篇、失败显式报错可重试/手动均分）与精简短文无字数下限 |
| **v1.3.0** | 2026-12-22 | `v1.3.0` | `2203277`, `a374764` | `v1` | 拍照识词重构（Canvas 压缩不存原图、4 个免费/现成视觉预设、确认清单、自动拆 1–3 篇全覆盖短文 + 漏词校验、本批闪卡与 `?v=1.3.0` 破缓存） |
| **v1.2.1** | 2026-12-19 | `v1.2.1` | `cd86ad3`, `9892f60` | `v1` | 防虚高词汇评分规则（收敛连对、词级难度加权、高段阻尼、单轮封顶）与估算等级口径对齐 |
| **v1.2.0** | 2026-12-19 | `v1.2.0` | `f94c713`, `3dbcc2e`, `d94ac0a` | `v1` | 统一闪卡式「学新词」与「复习」重设计（一键 30 词分批生成、错词回炉、提前结算与本机进度恢复） |
| **v1.1.0** | 2026-12-19 | `v1.1.0` | `ff00e42`, `9342049` | `v1` | 坚果云 WebDAV 跨端全量同步（Cloudflare Worker 代理 + `mergeStates` + 30 天软删除） |
| **v1.0.3** | 2026-12-19 | `v1.0.3` | `efc6ca4`, `4f6a76e` | `v1` | 设置页新增「关于」卡片，对齐应用版本、Schema 与本地数据统计 |
| **v1.0.2** | 2026-12-19 | `baseline-phase1-copy` | `41b9d29`, `9f9e658` | `v1` | 文案去 AI 化、更名 WordNote、极简 SVG 图标与 Prompt 反套话 |
| **v1.0.1** | 2026-12-19 | `baseline-phase1-polish` | `4b48006`, `fe9a97f` | `v1` | Phase 1 12 项内部打磨与审计附注 1–4 清零 |
| **v1.0.0** | 2026-12-19 | `baseline-phase1-audit-fix1` | `f4e9ed9`, `8630216`, `2db2ccc` | `v1` | Phase 1 MVP 正式基线（含治理规范与首轮审计 6 项阻断修复） |

**常用版本比对与回滚命令**：
```powershell
# 查看各里程碑差异摘要
git diff baseline-phase1-audit-fix1..v1.4.5 --stat

# 切换到指定历史基线查看或回滚
git checkout v1.4.5
```

---

## [Unreleased] · 规划待启动

- **Phase 2**：实用语法模块（`EL.Grammar`）、词+语法双目标造句联动、网页原生 `SpeechRecognition` 语音输入、短文阅读理解题。
- **Phase 3**：基于 GitHub Gist 的免费跨端云同步（替换 `EL.Store.SyncAdapter` 占位）、Service Worker 离线缓存完善、成长趋势可视化。

---

## [v1.4.5] - 2026-12-29 · `v1.4.5`

> **定位**：`v1.4.4` 实测补充修复（3 项小问题）；零 `Schema v1` 与 `EL.*` 导出签名变更，完整保留 `v1.4.3` `speech.js` 朗读热修与 `parsePastedWordText`。

### 修复与改进
- **短文分档长度与密度硬约束**（`js/llm.js`、`js/modules/vocab.js`）：`generateArticle` 新增按目标词数分档的最低字数与句数要求（1–6 词 ≥60 词/6–8 句、7–10 词 ≥90 词/6–9 句、11–15 词 ≥120 词/8–12 句、16–20 词 ≥150 词/10–15 句、21+ 词 ≥200 词/12–18 句），硬性限制每句至多 2 个目标词、要求自然连贯短故事，分篇模式同样禁止单句敷衍；同步放宽 `maxTokens` 上限至 `2400` 防止长短文截断；同步调整确认页文案（不再引导「每篇越短越自然」）。
- **AI 5xx / 瞬态网络错误自动重试一次**（`js/llm.js`）：`rawChatCompletion` 遇到 HTTP `5xx` 或瞬态网络/超时错误时自动等待 `450ms` 重试一次，仍失败则如实向用户报错；4xx（401/403/404/429 等）、缺 Key 与不支持识图不重试。
- **主导航唯一高亮防双高亮**（`js/app.js`）：新增 `syncNavHighlight()`，每次路由切换与 `hashchange` 均先清空全部 `[data-nav]` 的 `.is-active` / `aria-current` 并释放非当前导航按钮焦点，再按当前路由设置唯一高亮。
- **版本与缓存对齐**：`APP_VERSION = "v1.4.5"`，`index.html` 升至 `?v=1.4.5`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.4.4] - 2026-12-29 · `v1.4.4`

> **定位**：Batch A 低风险体验速修（6 项），保留 `v1.4.3` `speech.js` 朗读热修与 `parsePastedWordText`；零 `Schema v1` 与 `EL.*` 公开导出签名变更。

### 修复与新增
- **听写模式切换状态重置**（`js/modules/vocab.js`）：切换「听音拼写 / 看义默写（静音）」时立即退出反馈态（重置 `dictSubmitted`、`dictHintVisible`、撤销未消费的末尾回炉重复项、清空并恢复可编辑输入框）。
- **词卡空字段与单侧音标折叠**（`js/modules/vocab.js`）：`renderWordCard`、`renderFlashcardView` 与 `renderLookupCardBody` 统一使用 `renderIpaLineHtml`——双侧音标为空时隐藏整行，单侧有值时仅显示有值侧（不再出现 `US - · UK -`）；搭配、例句、翻译、助记等空字段一律折叠。
- **全模块 1:1 Hash 路由**（`js/app.js`、`js/modules/vocab.js`）：明确映射 `#/today`（今日）、`#/learn`（学新词）、`#/words`（词库）、`#/review`（复习）、`#/dictation`（听写）、`#/article`（短文）、`#/grammar`（语法）、`#/sentence`（造句）、`#/settings`（设置）；支持刷新停留在当前模块、浏览器前进/后退与直接访问任意路由不空白。
- **提前结算自定义确认弹窗**（`js/modules/vocab.js`、`css/style.css`）：作为模块内部 `openConfirmModal` 复用 `EL.App.openModal`（`role="dialog"`）替换原生 `window.confirm()`，保持 `EL.App` 导出冻结。
- **设置页说人话与折叠**（`js/app.js`、`css/style.css`）：将识图独立模型、Cloudflare Worker 代理、`SYNC_TOKEN` 与 `Schema` 说明收进 `<details>` 折叠区并各配一句通俗解释。
- **首次三步新手引导**（`js/app.js`、`css/style.css`）：首次空词库打开今日页展示 3 步引导（录入单词 → 闪卡学习 → 每日复习），支持随时跳过并在「设置 → 关于」重看；完成标记存于本机独立键 `wordnote_onboarding_done_v1`，不污染 Schema 或导出备份。
- **版本与缓存对齐**：`APP_VERSION = "v1.4.4"`，`index.html` 升至 `?v=1.4.4`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.4.3] - 2026-12-28 · `v1.4.3`

> **定位**：紧急修复例句与短文朗读「乱读不知名外语/怪声英文」及「再次点击毫无反应」问题；零 `Schema v1` 与 `EL.*` 公开导出签名变更。

### 根因与修复
- **严防外语与特效语音误匹配**（`js/speech.js`）：修复原 `scoreVoice()` 未先校验 `lang` 即按子串匹配 `"us"` / `"uk"` 导致俄语（`R**us**sian`）、西班牙语美国版（`es-US`）、乌克兰语（`**Uk**rainian`）、奥地利德语（`A**us**trian`）等非英语语音拿到高分盖过英文语音的缺陷；新增 `/^en(?:-|$)/` 硬性过滤并屏蔽 Apple 系统 `Albert / Bad News / Bahh / Bubbles / Zarvox / Wobble` 等搞怪特效语音；优先选用稳定的本地系统英文语音（其次 Edge Microsoft Natural 英文语音，避免国内网络下 Chrome 远端 Google TTS 假死）。
- **彻底解决二次点击无响应与朗读假死**（`js/speech.js`、`js/modules/vocab.js`）：
  1. 模块级变量 `activeUtterance` 持久引用当前 `SpeechSynthesisUtterance`，避免被浏览器 GC 回收导致 `onend/onerror` 丢失与界面卡死；
  2. 移除双重 `speechSynthesis.cancel()`，仅在打断正在播报的会话时等待 `60ms` 再 `speak()`（空闲首次点击仍同步触发，兼容 iOS Safari 手势限制），并在播报前自动 `resume()` 解冻 `paused` 状态；
  3. 缩短分段上限至 `<=120` 字符（支持逗号/分号断句）规避 Chrome 15 秒在线语音截断；新增 3.2 秒启动看门狗与单段超时恢复、失败自动切换备用英文语音（最多 2 次）及显式 Toast 提示；
  4. `vocab.js` 短文「朗读全文 / 停止朗读」改为检查 `isReadingArticle && EL.Speech.isSpeaking()` 并原地更新按钮文案（不重建 DOM、不丢滚动位置，切词/读例句打断时同步复位）。
- **设置页与缓存破除**（`js/app.js`、`index.html`）：设置页「发音设置」新增 **`试听例句`** 按钮并标明语音是「本地」还是「在线」；`APP_VERSION` 升至 `v1.4.3`，全量资源升至 `?v=1.4.3`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/speech.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.4.2] - 2026-12-28 · `v1.4.2`

> **定位**：落地英语教师一线实测报告 **Batch 1（9 项高收益速修：`FB-01/02/04/05/06/08/12/13/17`）**；`Schema v1` 与全部 `EL.*` 公开导出签名零变更，仅在 `DESIGN_AND_TECH_SPEC.md` §4.5 新增 `#sb-grammar-cefr`。

### 修复与新增
- **FB-01 · 课本/笔记贴词解析升级**（`js/modules/vocab.js`）：`parsePastedWordText` 自动剥离行首序号与项目符号（`1.`/`1、`/`(1)`/`①`/`-`/`•` 等），解析可选音标（`/.../`、`[...]`）、单一及复合词性（`v.`/`n.`/`adj.`/`phr.`/`v.&n.` 等），完整保留中文逗号、分号、括号与省略号，不再把 2–6 词短语（如 `get on well with`）按空格拆碎。
- **FB-02 · 确认词单增词性/试听，词库支持详情与编辑**（`js/modules/vocab.js`、`css/style.css`）：确认页每行新增紧凑词性输入框与实时发音试听按钮；词库点击行主体或「编辑」弹出 `role="dialog"` 完整词卡（含答题统计），支持编辑 `word`、`pos`、`meaning`、`cefr`、`status`、`collocations`、`example`、`exampleZh`、`tip`，改拼写时自动迁移记录、删除旧键并写 `tombstones`。
- **FB-04 · 不规则动词与短语动词短文高亮/覆盖检测**（`js/modules/vocab.js`）：`buildInflectionBranches` 内置约 160 个高频不规则动词/名词/比较级变形，支持多词短语首词变形（`take pride in → took pride in`、`be used to → was used to`）、可分动词短语插代词（`give up → gave it up`）与名词短语复数（`gold medal → gold medals`）。
- **FB-05 · 消除听写前导点与词卡假 `B1`**（`js/modules/vocab.js`）：`pos` 为空时不渲染前导 `·`；`renderWordCard` 仅在 `cefr` / `pos` 非空时显示对应徽章与标签。
- **FB-06 · 听写教学体验升级**（`js/modules/vocab.js`、`css/style.css`）：新增「听音拼写 / 看义默写（静音）」模式切换；多词短语提示 `短语 · 共 N 词`；拼错后自动加入本轮末尾回炉并提供「立即再拼一遍」，结果词卡隐藏「已认识（跳过）」仅留「去造句」；整组完成展示听写结算卡（词数、首次正确率、错词清单与「再听错词」）；进入听音模式自动播报第 1 词。
- **FB-08 · 确认词单轻量分流**（`js/modules/vocab.js`）：在「确认并由 AI 分篇成文」下方新增「直接入库并去闪卡」与「直接入库并去听写」，无 API Key 时干净跳过 AI 请求直接进入练习，有 Key 时静默后台补全词卡详情。
- **FB-12 · 桌面左侧边栏补「语法」等级**（`DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/app.js`）：新增 `#sb-grammar-cefr` 并在 `updateChrome()` 同步更新。
- **FB-13 · 短语发音策略优化**（`js/speech.js`）：2 词及以上短语直走 TTS 避免有道单字接口卡顿，单字超时阈值由 `2500ms` 降至 `1500ms`。
- **FB-17 · 移动端词库搜索占位符精简**（`js/modules/vocab.js`）：`#wb-search` 占位符改为 `搜索单词或释义`，`390px` 屏幕零截断。
- **版本与缓存对齐**：`APP_VERSION = "v1.4.2"`、`index.html` 全量资源升至 `?v=1.4.2`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/speech.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.4.1] - 2026-12-24 · `v1.4.1`

> **定位**：精准收口 `v1.4.0`（`a00b91b`）审计窗口出具的全部 **7 项阻断项 + 5 项非阻断警告**；`Schema v1` 零变更，`EL.Grammar` 按契约规范新增 `onLeave()`。

### 修复清单
- **阻断 1（T1/T2 异步切页覆写 `#view-root`）**：`EL.Grammar` 新增 `onLeave()` 与 `isActiveView` 守卫，`app.js navigate()` 离开 `grammar` 时主动取消在途抽取/讲义/测验渲染。
- **阻断 2（T3 切换文章并发串扰）**：`openFromArticle()` 与 `#gram-article-select` 切换时递增 `extractRunId` 并重置 `isExtracting / extractError / extractDroppedCount`。
- **阻断 3（T4 `clearAll()` 内存残留）**：`store.js clearAll()` 派发 `wordnote:cleared` 触发 `EL.Grammar` 全量清空私有缓存（同时保留未收藏临时文章能力）；`app.js #btn-clear-data` 同步兜底调用 `EL.Grammar.onLeave()`。
- **阻断 4（T5 原句校验过弱）**：`extractGrammarFromArticle` 增加最短句长/词数门禁（`词数 >= 3 && (词数 >= 4 || 长度 >= 16)`）与首尾词边界匹配，彻底拦截 `"a"`、`"he called"` 等伪句。
- **阻断 5（T6 讲义静默空数组）**：`generateGrammarLesson` 严格校验 `breakdown / chinglish / templates` 均为数组且各自至少含 1 条有效项，否则显式抛错。
- **阻断 6（T8 `__proto__` 原型链污染）**：`store.js` 新增 `isSafeKey` 过滤 `__proto__ / constructor / prototype`，覆盖 `normalizeState`、`normalizeTombstones` 与 `mergeStates`。
- **阻断 7（看板 3 卡错位 14px）**：`css/style.css` 新增 `.grid-2 > .card + .card, .grid-3 > .card + .card { margin-top: 0; }`，并将 `.grid-3` 三列断点延后至 `@media (min-width: 1024px)`。
- **非阻断项 1–5（T7/T9/T10/T11/T12）**：`generateGrammarQuiz` 严禁静默丢坏题并拒绝大小写重复选项；看板恢复 `02 复习与听写` 并保留 `读短文` 入口；`#btn-apply-cefr` 同步校准 `grammarScore`；语法 ID 去掉位置序号改为稳定 `"artg_" + slug`；同步 `DESIGN_AND_TECH_SPEC.md` §3.1/§3.2/§4.3/§4.4/§4.6/§6 及 `?v=1.4.1`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/store.js`、`js/llm.js`、`js/modules/grammar.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.4.0] - 2026-12-24 · `v1.4.0`

> **定位**：Phase 2 核心交付——从短文真实句子学语法，练完直接与目标词联动造句；向后兼容扩展 `Schema v1`（`grammarProgress`），旧备份无损导入。

### 新增与改进
- **实用语法模块 `EL.Grammar`**（`js/modules/grammar.js`、`css/style.css`）：
  - **文中抽语法 + 原句硬校验**（`EL.LLM.extractGrammarFromArticle`）：短文卡片新增手动「抽取语法」按钮；强制校验每条 `sourceSentence` 必须真实存在于原文（自动过滤幻觉句并诚实提示，全未匹配则抛错）；抽取结果缓存至 `article.grammarPoints`（已收藏短文持久化同步，未收藏短文留内存）。
  - **实用语法清单（18 项）**：覆盖时态与语态、介词与冠词、非谓语动词、常用从句、口语高频结构五大类，没读短文也能按需学习。
  - **讲义与微测验**（`generateGrammarLesson`、`generateGrammarQuiz`）：结构拆解、中式误区 vs 地道表达、可直接套用句型（含 `跟读`）、3 题微测验；结果通过 `EL.Adaptive.recordGrammarResult` 更新 `grammarScore`、`grammarProgress` 与 `weakTags`，并注入 `buildLearnerContext()`。
- **双目标造句联动**（`js/modules/sentence.js`）：新增 `EL.Sentence.launchWithGrammar(grammarPoint, wordKeys)`（保留既有 `launchWithWords` 签名），造句页展示「目标语法」公式/模板并传入 `evaluateSentence`。
- **5 项导航与看板对齐**（`index.html`、`js/app.js`）：侧栏与手机底栏扩展为 `今日 / 单词 / 语法 / 造句 / 设置`（`390px` 零换行零溢出），看板新增「估算语法等级」卡片；`APP_VERSION = "v1.4.0"`，`index.html` 资源升至 `?v=1.4.0`。
- **向后兼容存储与云同步**（`js/store.js`）：新增 `grammarProgress` 与 `tombstones.grammarProgress`，纳入 `mergeStates` LWW 与 30 天软删除合并。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/store.js`、`js/adaptive.js`、`js/llm.js`、`js/modules/vocab.js`、`js/modules/grammar.js`（新增）、`js/modules/sentence.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.3.5] - 2026-12-22 · `v1.3.5`

> **定位**：修复 iPhone Safari 短文选词割裂与标点孤行问题，并将单词详情卡推广到短文每个单词及短语；零 `Schema v1` 变更。

### 修复与新增
- **选词与标点排版修复**（`js/modules/vocab.js`、`css/style.css`）：短文高亮由 `<button>` 改为纯可选中内联 `<span>`（保持 `role="button"` 与 XSS 转义）；收敛 `.target-word-hl` 水平边距并添加 `box-decoration-break: clone`；将词尾紧贴标点（如 `relief.`、`apology."`）绑定进 `.art-word-wrap`（`white-space: nowrap`），消除标点孤行；兼容多词目标短语（如 `gold medal`）整体匹配。
- **全文点词查义**（`js/llm.js`、`js/modules/vocab.js`）：新增 `EL.LLM.lookupTermInContext({ term, contextSentence })` 语境查词与会话内存缓存 `lookupCache`（上限 100 条 FIFO）；词库已有词（含变形原形）`0ms` 零 token 秒开，未收录词秒开弹窗并突出显示 `本句中` 释义，失败显式报错并提供「重试查词」；提供「加入词库」（`source: "manual"`、`topic: "短文查词"`）与「去造句」。
- **短语双通道查询**（`js/modules/vocab.js`、`css/style.css`）：
  1. 原生划词 / 长按选短语：监听 `selectionchange`（`120ms` 防抖），在底栏上方弹出 `#article-sel-bar`（`查短语` / `朗读` / `×`），不遮挡 iOS 原生 `Copy | Search` 菜单；
  2. 弹窗内一键扩词：提供 `← + 前一词` / `+ 后一词 →` / `重置`，单手即可把单词扩为短语重查。
- **版本与缓存对齐**：`DESIGN_AND_TECH_SPEC.md` 升至 `v1.3.5`，`APP_VERSION = "v1.3.5"`，`index.html` 升至 `?v=1.3.5`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.3.4] - 2026-12-22 · `v1.3.4`

> **定位**：解决拍照识词与贴词录入中「抄错/拼错词直接入库」和「模糊/未识别单词静默漏掉」两类高风险问题；向后兼容扩展 `EL.LLM`，零 `Schema v1` 变更。

### 新增与改进
- **双阶段核对（`js/llm.js`、`js/modules/vocab.js`）**：
  - **阶段 1（`extractWordsFromImage`）**：提示词改为逐行/逐栏原文抄录（禁止静默替用户改错），`maxTokens` 提至 `2400`，新增可选输出 `totalVisible`、`unreadable`（含 `rawGuess` / `locationHint` / `reason`）及单词级 `certainty` / `locationHint`；仅有 `unreadable` 时仍返回线索而不整张丢弃。
  - **阶段 2（新增 `EL.LLM.auditWords`）**：进入确认页后自动调用**主文本模型**做「拼写 + 中文释义一致性核对」（`ok` / `typo` / `meaning_mismatch` / `uncertain`，保留英美合法变体，未覆盖/非法状态标 `uncertain`，请求失败显式报错并提供「重试核对」，严禁静默标 `ok`）。
- **防漏词与人工确认闭环（`js/modules/vocab.js`、`css/style.css`）**：
  - 图片内存 Canvas 压缩清晰度提升至 `1920px / 0.85`（超 `1.6MB` 回退 `1600px / 0.75`）；
  - 确认页新增可点击放大对照弹窗（支持 `1.8x` 缩放滑动查看，确认后立即释放原图）、`补拍追加 / 选图追加`（去重追加，失败保留原清单）；
  - 疑似拼错/释义不符行高亮显示原词、建议与原因，支持单条「采纳 / 忽略」及顶部「一键采纳全部建议」；模糊项作为默认未勾选占位行供补填，未处理疑似错词提交前弹窗确认；输入词形不丢手机焦点并支持「重新核对修改项」。
- **规范与缓存对齐**：更新 `DESIGN_AND_TECH_SPEC.md` 至 `v1.3.4`，`APP_VERSION = "v1.3.4"`，`index.html` 静态资源升至 `?v=1.3.4`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.3.3] - 2026-12-22 · `v1.3.3`

> **定位**：修复词库词数较多时每词一张大卡片导致页面无限拉长的问题；纯展示与分页优化，零 `Schema v1` 与公开契约变更。  
> **关联提交**：`81d7a39`（样式、分页与 `?v=1.3.3` 缓存破除）、本版本文档留档提交

### 修复与改进
- **紧凑列表行**（`css/style.css`、`js/modules/vocab.js`）：词库由每词独立阴影卡片改为单张 `.wb-list-card` 内细分隔线 `.wb-row`（桌面端单行 `48.8px`，较旧版缩短 60% 以上；手机端紧凑两行零溢出）；缺省 `cefr` 时不再误显示占位 `B1`。
- **分页浏览（每页 30 词）**（`js/modules/vocab.js`）：新增 `#wb-pager`（`显示第 X–Y / N 词` + `上一页 / 第 P / T 页 / 下一页`）；输入 `#wb-search` 或切换筛选自动重置回第 1 页并原地更新列表与分页（保持搜索框焦点不丢）；`169` 词页面高度缩短约 10 倍。
- **版本与缓存对齐**（`js/app.js`、`index.html`）：`APP_VERSION = "v1.3.3"`，静态资源升至 `?v=1.3.3`。

### 涉及文件
- `index.html`、`css/style.css`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.3.2] - 2026-12-22 · `v1.3.2`

> **定位**：解决自动保存导致短文列表堆积与同步冗余，改为默认仅在当前会话内存保留，点击「收藏」才持久化保存与云同步；零 `Schema v1` 变更。  
> **关联提交**：`c961865`（实现与 `?v=1.3.2` 缓存破除）、本版本文档留档提交

### 改进与新增
- **默认不自动保存**（`js/modules/vocab.js`）：分批与单篇新生成的短文仅存于内存 `tempArticles`（切子页/闪卡/造句再切回仍保留，刷新浏览器即清空未收藏篇），不再写入 `EL.Store.articles` 与坚果云。
- **收藏 / 取消收藏按钮**：短文卡片操作区（`朗读全文` / `查看译文` 旁）新增 **`收藏 / 已收藏`** 切换按钮；取消收藏时保留当前阅读视图以免误点丢失。
- **「已收藏短文」与「清空全部」**：底部列表更名为 **`已收藏短文（N）`**（存量已保存文章自动归入此处无数据丢失），并新增 **`清空全部`** 按钮（逐篇调用 `deleteArticle` 写入 `tombstones`，防止云端复活且不影响词库单词）。
- **版本与缓存对齐**（`js/app.js`、`index.html`）：`APP_VERSION = "v1.3.2"`，静态资源升至 `?v=1.3.2`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.3.1] - 2026-12-22 · `v1.3.1`

> **定位**：将拍词/贴词后的固定词数拆篇改为 AI 按词义自动判断（1–3 篇），并取消短文 `130–220` 词字数下限，改为尽量简短自然；保持 `schemaVersion: 1` 兼容。  
> **关联提交**：`c669779`（实现与 `?v=1.3.1` 缓存破除）、本版本文档留档提交

### 改进与新增
- **AI 语义自动分篇**（`js/llm.js`、`js/modules/vocab.js`）：新增 `EL.LLM.planArticleGroups({ words })`，同主题词（哪怕 20 词）可合为 1 篇，主题分散则自动拆成 2–3 篇并附带 `themeZh` 标签（过滤幻觉词、超 3 组收口至第 3 组、漏归词补入最少组并计数提示）；调用失败**严禁静默降级**，显式展示错误并提供 **`重试 AI 分篇`** 与 **`改按词数均分`** 手动按钮。
- **精简短文长度**（`js/llm.js`）：移除 `generateArticle()` 的 `130–220` 词硬要求，明确指示无最低字数限制、以最少自然句数覆盖全部目标词；`maxTokens` 按词数自适应（`700–1500`），并透传 `themeZh`。
- **版本与缓存对齐**（`js/app.js`、`index.html`）：`APP_VERSION = "v1.3.1"`，全量静态资源升至 `?v=1.3.1`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.3.0] - 2026-12-22 · `v1.3.0`

> **定位**：按用户确认方案重构背单词主流程为「拍照识词 / 贴词录入 → 确认词单 → 自动拆 1–3 篇全覆盖短文 → 本批闪卡」，彻底移除旧「AI 按水平自由出词」主入口，并为 `v1.4.0` 文章抽语法预留 `articles[].grammarPoints`；保持 `schemaVersion: 1` 向后兼容。  
> **关联提交**：`2203277`（功能实现与 `?v=1.3.0` 缓存破除）、本版本文档留档提交

### 新增与重构
- **拍照识词与贴词录入**（`js/modules/vocab.js`、`css/style.css`）：支持手机直唤后置相机（`capture="environment"`）、相册选图、桌面端拖入图片与 `Ctrl+V` 粘贴截图，并提供「全部生词 / 仅圈出或划线词」双模式；无视觉 Key 时可通过 **`贴词录入`** 粘贴手机系统识图文字或带释义词表（已支持含数字词条）。
- **前端 Canvas 压缩与隐私边界**：原图最长边压缩至 `<=1440px`（超 800KB 降质至 `1120px/0.65`）仅在内存发送，**绝不落盘、绝不写入 `exportJSON` / `wordnote_active_session_v1` / 云同步**。
- **识别确认清单**：支持缩略图预览（仅内存）、勾选、改拼写/释义、删除杂词、标注词库已有重复词、手动补词与实时显示预计拆分篇数。
- **自动拆 1–3 篇全覆盖短文 + 后台详情补全**（`js/modules/vocab.js`、`js/llm.js`）：`1–6` 词 → `1` 篇、`7–12` 词 → `2` 篇、`13–36` 词 → `3` 篇，前台逐篇流水线出文并切换不同题材；每篇用 `buildInflectionBranches` 实检覆盖率，漏词显式标记并支持 **`重试本篇`**；同时后台按 `<=10` 词调用 `EL.LLM.enrichWords` 补全音标/搭配/例句/助记/`cefr`，读完一键点击 **`去闪卡背本批词`**。
- **可选独立识图模型与防串号安全**（`js/llm.js`、`js/store.js`、`js/app.js`）：内置 `智谱 GLM-4V-Flash（免费）`、`OpenRouter Free（免费）`、`Gemini Flash（免费层）`、`DeepSeek Flash（现有 Key）` 4 个预设，留空复用主接口；不同域名留空 `visionApiKey` 时严禁泄露主 `apiKey`（直接抛 `CONFIG_MISSING`）；纯文本模型返回图片不支持错误时抛 `VISION_UNSUPPORTED`；`exportJSON(false)` 同步脱敏 `apiKey` 与 `visionApiKey`。
- **缺省 `cefr` 与缓存破除**（`js/store.js`、`index.html`）：`normalizeWordRecord` 将缺省 `cefr` 保留 `""`（配合 `v1.2.1` 保守系数 `0.5`）；`index.html` 全量静态资源追加 `?v=1.3.0`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.2.1] - 2026-12-19 · `v1.2.1`

> **定位**：修复 `v1.2.0` 复习闪卡 9 次作答即从 `B2` 跳升 `C1` 的词汇评分虚高问题，对齐估算等级与真实词汇量口径；零 `Schema v1` 与公开导出签名变更。  
> **关联提交**：`cd86ad3`（评分算法与口径更新）、本版本文档留档提交

### 修复与改进
- **收敛基础分值与连对激励**（`js/adaptive.js`）：`easy +0.7` / `good +0.5` / `hard +0.1` / `again -0.8`（连错 `>=3` 次 `-1.1`）；移除旧版 `vocabStreak >= 3` 直接 `+2.5`，改为仅 `vocabStreak >= 5` 额外 `+0.1`。SM-2 与 `recordSentenceResult()` 保持不变。
- **引入词级难度权重与高段阻尼**（`js/adaptive.js`）：答对低两档简单词 `× 0.1`（如 `B2` 答对 `A2` 增量为 `0.0`），同档 `0.7`，`i+1` `1.0`，高两档+ `1.2`，缺失/非法 `cefr` 保守取 `0.5`；答错简单词 `1.2`、超纲词 `0.5`；正向分叠乘 `bandDamp`（`A1:1.0` → `C2:0.2`）、自由复习 `× 0.25` 与结算前已掌握词 `× 0.2`。
- **单轮净变化封顶**（`js/modules/vocab.js`）：`settleSession()` 传入 `{ isFreePractice: Boolean(session.isFreePractice) }`，学新词 / 到期复习单轮净变化夹紧至 `[-3.0, +2.5]`，自由复习夹紧至 `[-3.0, +0.5]`。
- **估算等级口径与校准参考**（`js/app.js`、`js/modules/vocab.js`）：看板改为「估算词汇等级 / 估算表达等级 · 动态练习分」；结算页标注「动态练习分，非真实词汇量测评」；设置页 `#set-cefr-seed` 补齐 `A1–C2` 参考认知词量区间（`A1 ~500–1k` 至 `C2 ~15k+`）；`APP_VERSION` 升至 `v1.2.1`。

### 涉及文件
- `js/adaptive.js`、`js/modules/vocab.js`、`js/app.js`、`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.2.0] - 2026-12-19 · `v1.2.0`

> **定位**：重设计「学新词」与「复习」为统一极简闪卡流，保持 `Schema v1`、`EL.*` 顶层导出键名与坚果云云同步格式 100% 兼容。另包含前序修复提交 `f94c713`（云同步 401 区分与 Worker 地址自动补全 `https://`）。  
> **关联提交**：`f94c713`（云同步修复）、`3dbcc2e`（闪卡实现与版本号升级）、本版本文档留档提交

### 新增与重设计
- **极简一键「学新词」入口**：彻底移除主题 chip 与自定义话题输入，仅保留当前 CEFR 等级徽章、快捷词数（`15 / 20 / 30 / 50` + 自定义 `5–60`，默认 `30`）及单一主按钮 **`今日学习`**。
- **分批流水线加载**：`EL.LLM.generateWords` 放宽单批上限至 `15`（默认 `10`）、新增可选 `extraExcludeWords` 防重并按词数自适应 `maxTokens`（`1600–3200`）。目标 `30` 词拆为 `10 + 10 + 10`，第 1 批返回立刻开背，后续批次后台按序拉取；失败时显式报错并提供 **`重试加载`**。
- **统一闪卡与回炉机制**：学新词与复习共用同一闪卡视图（大号单词 + 美/英音标 + 线框 SVG 发音按钮 + 4 个不重复中文释义 + **`不认识`**；支持 `1–4` / `R` / `Enter` 快捷键）。答错或点「不认识」插回队列 `3–5` 词后重练，**重新答对 1 次**即标记「已巩固」并出池，同时保留在结算页「易错词」清单中。
- **延迟统一结算与提前结算**：答题中途仅写入本机独立恢复键 `wordnote_active_session_v1`（不进入 `Schema v1`、`exportJSON` 与云同步载荷），刷新或锁屏可点击 **`继续今日学习（还剩 X 词）`** 恢复；全部完成或点击 **`提前结算`**（`0` 词作答时安全取消不改分）后一次性批量入库、更新成绩/SM-2 并仅触发 1 次防抖云同步。
- **结算页与版本对齐**：结算卡片展示结算词数、首次正确率、词汇分变化、易错词清单、`再练易错词`、`用本批词读短文`、`去造句` 与 `返回`；`APP_VERSION` 升至 `v1.2.0`，看板 Step 1 文案更新为「一键按水平闪卡学新词」。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`css/style.css`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.1.0] - 2026-12-19 · `v1.1.0`

> **定位**：Phase 1.5 云同步专项——新增坚果云 WebDAV + Cloudflare Worker 代理跨端全量同步，保持 `schemaVersion: 1` 向后兼容与 `EL.Store` 顶层公开签名零变更。  
> **关联提交**：`ff00e42`（实现与 Worker 脚本）、本版本文档留档提交

### 新增
- **Cloudflare Worker 免费代理**：新增 `sync-worker/worker.js`（Bearer 恒定时间鉴权、CORS、透明转发 `GET`/`PUT /state` 至坚果云 WebDAV、明确透传 `404 REMOTE_EMPTY` / `409 WEBDAV_DIR_MISSING` 等错误）与 `sync-worker/DEPLOY.md` 分步部署指南。
- **跨端全量同步 UI**：在「设置」页新增「云同步」卡片（支持关闭/坚果云经代理开关、代理地址、同步口令显隐切换与防丢保存、测试连接、立即同步及状态/错误提示），并更新「关于」版本至 `v1.1.0`。
- **自动同步与软删除传播**：打开网页自动拉取合并，本地数据变动防抖 2.5 秒执行「拉取 → 合并 → 推送」；新增 30 天 `tombstones`（覆盖单词、短文、造句记录、常错点、学习备忘），防止一端删除的内容在另一端复活。

### 修复与改进
- **统一合并引擎 `mergeStates(local, remote)`**：同时驱动手动 JSON 导入合并与云端同步，修复旧版手动导入漏合并**成绩分数**（`vocabScore` / `grammarScore` / `outputScore`）、**连续天数/今日计数**以及**接口设置**（`apiBaseUrl` / `model` / `accent` 等）的问题；成绩与设置分别引入 `scoresUpdatedAt`、`updatedAt` 实现精确 Last-Write-Wins（支持手动降级校准）。
- **脱敏边界**：云端载荷保留 `apiKey`（免除手机重复填写），但严格剥离本机独有的 `workerUrl` 与 `syncToken`；手动导出 `exportJSON(false)` 默认清空 `apiKey` 且始终清空 `workerUrl` / `syncToken`。

### 涉及文件
- `DESIGN_AND_TECH_SPEC.md`、`sync-worker/worker.js`、`sync-worker/DEPLOY.md`、`js/store.js`、`js/adaptive.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.0.3] - 2026-12-19 · `v1.0.3`

> **定位**：不改动核心逻辑与契约，在设置页新增「关于」信息卡片并对齐应用版本号。  
> **关联提交**：`efc6ca4`（设置页「关于」卡片）、本版本文档留档提交

### 新增
- **设置页「关于」卡片**：在 `js/app.js` 底部新增「关于」区域，展示应用名（`WordNote · 英语笔记`）、对齐版本号（`v1.0.3 · 2026-12-19`）、数据格式（`Schema v1`）以及本机当前统计（已学词数 / 短文数 / 造句数）。

### 涉及文件
- `js/app.js`、`CHANGELOG.md`、`HANDOFF.md`

---

## [v1.0.2] - 2026-12-19 · `baseline-phase1-copy`

> **定位**：零功能变更、零契约变更，全面消除界面和提示词的“AI 味”。  
> **关联提交**：`41b9d29`（实现与样式）、`9f9e658`（`HANDOFF.md` 留档）

### 界面与视觉优化
- **品牌更名**：由 `LexiFlow · AI 英语私教` 更名为 **WordNote · 英语笔记**（缩写标识 `WN`）。
- **极简线框 SVG 图标**：侧边栏、手机底栏、主题切换钮与全部音频播放按钮替换为统一的 `1.8px / 2px` 线框内联 SVG，移除所有 `🏠 📚 💬 ⚙️ 🌓 🔊` 等表情符号。

### 文案与提示词精简
- **全站文案去 AI 化**：清理 `js/app.js`、`js/modules/vocab.js`、`js/modules/sentence.js` 中的装饰 Emoji、研发术语（`闭环`、`零 Token`、`易错画像`、`Phase 3`、`哑巴英语`）与过度热情的感叹号说教语，统一改为克制、直接的工具型短句。
- **Prompt 反套话优化**：精简 `js/llm.js` 预设说明，要求生成短文避开通用 AI 作文腔（如 `fast-paced world` 等），批改点评直接指出错因和表达差异、不客套不用翻译腔。

### 涉及文件
- `manifest.json`、`index.html`、`css/style.css`、`js/app.js`、`js/llm.js`、`js/modules/vocab.js`、`js/modules/sentence.js`、`HANDOFF.md`

---

## [v1.0.1] - 2026-12-19 · `baseline-phase1-polish`

> **定位**：不新增功能与契约，解决 Phase 1 细节 Bug、提升交互顺手度并清零审计附注 1–4。  
> **关联提交**：`4b48006`（代码与样式）、`fe9a97f`（`HANDOFF.md` 留档）

### 问题修复
- **造句清空目标词生效**：修复点击 `×` 清空全部参考词后 `renderCurrent()` 自动填回 3 个默认词的问题，现在可真实进入「自由发挥模式」；删除或清空词库后同步清理残余内存词。
- **设置页明文切换不丢输入**：`#btn-toggle-key` 切换显示/隐藏 API Key 前自动先保存表单输入，避免未保存的 Key 被重置回旧值。
- **取消空队列静默偷换**：复习无到期词、听写「易错词/到期词」为空时不再悄然塞入普通词，改为诚实提示并提供一键切换全部单词的按钮；移除 `renderReview()` 递归调用并清理删词后的队列残留。

### 体验与健壮性打磨
- **短文规则词形变形高亮**：升级 `highlightArticleContent` 按词长降序匹配常见变形（如 `clarify → clarified`、`reschedule → rescheduling`、`grab → grabbed`），避免短词抢匹配或漏高亮。
- **键盘流与播放反馈**：听写提交后自动聚焦「下一词」按钮，支持 `R` 重播与 `Enter` 切词自动播音；造句页支持 `Ctrl/Cmd + Enter` 提交；弹窗支持按 `Esc` 关闭；音频按钮接入 `.is-playing` 播放高亮态；删除单词与短文前增加确认提示。
- **打通每日词数持久化**：学新词下拉框与 `settings.dailyNewGoal` 双向同步保存；导入 JSON 后重置文件选择框；补齐移动端长词折行（`overflow-wrap: anywhere`）与 `:focus-visible` 焦点环。
- **清零审计附注 1–4**：`persistState()` 双写失败显式 `console.warn` + 页面提示；收紧免 Key `localhost/127.0.0.1` 边界正则；`normalizeState()` 对导入数值与 `weakTags` 做有界清洗；`generateWords`/`generateArticle` 校验核心字段非空，`testConnection` 跳过多余修复请求。

### 涉及文件
- `js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`js/modules/sentence.js`、`js/app.js`、`css/style.css`、`HANDOFF.md`

---

## [v1.0.0] - 2026-12-19 · `baseline-phase1-audit-fix1`

> **定位**：Phase 1 MVP 正式基线，建立治理体系并完成首轮审计 6 项阻断修复。  
> **关联提交**：`f4e9ed9`（初版与阻断初修）、`8630216`（数值与 LLM 边界加固）、`2db2ccc`（`HANDOFF.md` 留档）

### 核心功能交付
- **跨端纯静态架构**：无需构建工具，支持电脑直接打开 `index.html` 与托管部署后的 PWA 手机端全屏使用，提供桌面侧边栏 + 手机底栏及亮/暗主题切换。
- **本地存储与数据迁移**：IndexedDB 持久化 + `localStorage` 自动回退，支持脱敏 JSON 导出与按 `updatedAt` 时间戳合并导入；内置 6 词 + 1 篇短文的离线示例数据。
- **动态难度与记忆引擎**：词汇与表达双维度 `0–100` 连续能力分映射 CEFR `A1–C2`；SM-2 间隔重复；结构化 `weakTags` 与最多 8 条 `memoryNotes`；每次请求 AI 仅注入紧凑学习画像。
- **英/美双引擎发音**：支持全局及听写页切换 `en-US` / `en-GB` 与 `0.7x–1.2x` 语速；单词优先词典音轨并自动降级至 `speechSynthesis`，长文按句分段朗读防截断。
- **OpenAI 兼容客户端**：内置 OpenAI、DeepSeek、硅基流动、OpenRouter、Gemini 兼容端点、本地 Ollama 预设；支持 `<think>` 剥离、容错 JSON 修复解析与连通性测试。
- **单词模块**：学新词、本地/AI 混合复习、听写（含字符级 LCS 拼写差异高亮）、今日词生成高亮短文（弹窗查义 + 全文朗读）、词库搜索与筛选。
- **造句模块**：自动带入今日/易错词，提供 15 个内置情景与 AI 定制情景、情景造句与对话回复双模式，返回评分、纠错归档与三档改写参考。

### 审计阻断修复（1–6）
1. 修复 `scoreToCEFR` 小数分（如 `36.5`）因闭整数区间断档被静默回退到 `A1` 的缺陷。
2. 修复 `0` 分在默认值判断中被 `||` 误覆盖，以及 `null`/`""`/`false` 被 `Number()` 强转为 `0` 的缺陷。
3. 补齐 `generateContextQuiz`、`generateScenario`、`evaluateSentence` 缺字段校验与 `testConnection` `res.ok` 校验，移除残缺题静默兜底。
4. 修复 `EL.Speech` 旧会话 `utter.onerror` 漏检 `sessionId` 导致的音频状态竞态。
5. 修复未收录词弹窗发音按钮未绑事件、内联 `onclick` 及词库首次渲染事件重复绑定。
6. 建立 Git 仓库基线、`DESIGN_AND_TECH_SPEC.md`、`AGENTS.md` 与 `HANDOFF.md` 双窗口交接体系。

---

## 维护约定（后续版本更新模板）

每次完成新阶段或版本发布并打好 Git Tag 后，须同步更新 `js/app.js` 中的 `APP_VERSION` / `APP_RELEASE_DATE`、`HANDOFF.md` 与 Git Tag，并在「版本索引总览」和正文顶部按以下格式追加记录：

```markdown
## [vX.Y.Z] - YYYY-MM-DD · `<git-tag>`

> **定位**：一句话说明本版本目标与是否涉及契约/Schema 变更。  
> **关联提交**：`<hash1>`（功能实现）、`<hash2>`（留档）

### 新增 / 改进 / 修复
- ...

### 涉及文件
- ...
```
