# WordNote · 设计方案与技术规范（Single Source of Truth）

> **规范版本**：`v1.4.1`（对应 `schemaVersion: 1`，收口 `v1.4.0` 审计阻断项 1–7 及非阻断项 1–5；`EL.Grammar` 新增 `onLeave()`）  
> **生效日期**：2026-12-19  
> **配套文件**：[AGENTS.md](./AGENTS.md)（常驻规则与双窗口协作规范） · [HANDOFF.md](./HANDOFF.md)（阶段状态、基线与交接尾注） · [CHANGELOG.md](./CHANGELOG.md)（版本更新记录）

---

## 1. 单一事实源声明

1. 本文件与 [AGENTS.md](./AGENTS.md)、[HANDOFF.md](./HANDOFF.md) 共同构成仓库的**唯一事实源（Single Source of Truth, SSOT）**。
2. 任何口头约定、聊天记录中的临时想法，只要未同步写入本规范并完成契约登记，一律视为无效，开发窗口不得按未落盘的约定改动代码。
3. 当本规范与现有代码发生冲突时，**不得擅自静默修改契约去迎合局部改动**；必须列为阻断项上报审计窗口与用户裁决。

---

## 2. 产品定位与分阶段路线图

### 2.1 核心学习闭环

打造一款**手机与电脑通用、零死板题库、完全由用户自带 OpenAI 兼容 API 驱动**的个性化英语学习工具，形成以下四步闭环：

```text
输入（AI定制新词 + Phase 2 实用语法）
  → 语境消化（今日单词生成可点击高亮短文）
  → 主动输出（真实生活/职场微场景造句 + AI三档润色）
  → 记忆沉淀（CEFR 连续难度分 + SM-2 间隔重复 + 易错点画像）
```

### 2.2 分阶段演进规划

| 阶段 | 状态 | 核心交付范围 | 关键边界 |
| :--- | :--- | :--- | :--- |
| **Phase 1 (MVP)** | **已完成并冻结基线（v1.0.3）** | 响应式跨端外壳、IndexedDB/localStorage 存储与 JSON 备份、动态难度引擎与双层易错记忆、UK/US 双引擎发音、OpenAI 兼容客户端、**单词模块全功能**（学新词/复习/听写/今日短文/词库）、**造句实战核心版**（联动今日词）、文案去 AI 化与极简 SVG 图标、设置页「关于」卡片 | 不含语法模块、云端自动同步与 Service Worker 离线脚本缓存 |
| **Phase 1.5（云同步专项 · v1.1.0）** | **已完成并验收基线** | **坚果云 WebDAV 跨端同步**（经 Cloudflare Worker 免费代理转发，解决浏览器 CORS）、统一 `mergeStates(local, remote)`（同时修复手动 JSON 合并漏同步成绩与接口设置的问题）、30 天软删除 `tombstones`、打开自动拉取 + 改动防抖推送 + 手动立即同步 | 全量同步包含 `apiKey`（存于用户私有坚果云文件）；`workerUrl` 与 `syncToken` 仅存本机浏览器 |
| **Phase 2 (`v1.4.0`)** | **已完成并验收基线** | **实用语法模块**（`js/modules/grammar.js` -> `EL.Grammar`：文中抽真实语法 + 原句存在性硬校验 + 18 个高频实用语法地图 + AI 讲义/中式对比/句型模板/微测验 + 一键带入造句）、词+语法双目标造句、启用 `grammarScore` 与 `grammarProgress` 云同步 | `SpeechRecognition` 语音输入与短文阅读理解题顺延至 `v1.4.1` |
| **Phase 3** | **规划中** | Service Worker 离线复习/听写缓存、能力成长可视化看板 | 复用 `SyncAdapter` 与条目 `updatedAt` 合并机制 |

---

## 3. 技术架构与工程红线

### 3.1 技术选型与文件布局

采用**零构建纯静态前端（HTML5 + 现代 CSS3 + 原生 JS）**，禁止引入打包工具（Webpack/Vite）或 React/Vue 等前端框架（除非先修改本规范并获审批）。

```text
d:\App\english study\
├── DESIGN_AND_TECH_SPEC.md   # 本文件：唯一设计方案与技术规范（SSOT）
├── AGENTS.md                 # 常驻多模型规则与双窗口（开发/审计）协作规范
├── HANDOFF.md                # 阶段状态账本、基线记录与标准交接尾注
├── index.html                # 单页外壳、响应式导航与全局弹窗/Toast 容器
├── manifest.json             # PWA 清单配置
├── sync-worker/              # [v1.1.0 提案新增] Cloudflare Worker 坚果云 WebDAV 代理（仅部署用，网页不直接引入）
│   ├── worker.js             # 代理脚本：Bearer 口令校验 + CORS + 转发 GET/PUT 至坚果云
│   └── DEPLOY.md             # 免费部署与环境变量配置说明
├── css/
│   └── style.css             # Mobile-First 响应式样式系统（light/dark 主题）
└── js/
    ├── store.js              # 存储、脱敏导出/合并导入、通用工具 EL.escapeHtml / EL.todayStr
    ├── adaptive.js           # CEFR 难度分、SM-2 复习调度、LCS 拼写 Diff、画像压缩
    ├── speech.js             # 双引擎英/美发音（词典音轨 + Web Speech 分段降级）
    ├── llm.js                # OpenAI 兼容请求、JSON 提取与修复、5 个业务 Prompt
    ├── modules/
    │   ├── vocab.js          # 单词模块（learn / review / dictation / article / wordbook）
    │   ├── sentence.js       # 造句实战模块（free / dialogue + 词/语法双目标三档润色）
    │   └── grammar.js        # 实用语法模块（文中抽真句 / 18 项语法清单 / 讲义 / 微测验）
    └── app.js                # 路由、今日看板、设置页与主题/口音切换
```

### 3.2 脚本加载机制与顺序（冻结契约）

- 严格使用经典 `<script defer>` 与全局唯一命名空间 `window.EL = window.EL || {}`。
- **禁止**使用 `<script type="module">`，以确保 Windows 下直接双击打开 `file://.../index.html` 与 HTTPS 静态托管双环境均无 CORS 模块加载报错。
- `index.html` 脚本加载顺序必须严格保持如下（前置依赖不得颠倒）：
  1. `./js/store.js`
  2. `./js/adaptive.js`
  3. `./js/speech.js`
  4. `./js/llm.js`
  5. `./js/modules/vocab.js`
  6. `./js/modules/sentence.js`
  7. `./js/modules/grammar.js`
  8. `./js/app.js`

### 3.3 安全、跨端与省 Token 工程红线

1. **XSS 防护**：任何用户输入、词库字段及 LLM 返回文本插入 `innerHTML` 前，**必须**经由 `EL.escapeHtml()` 转义；短文高亮与全文点词必须先逐段转义原文再包裹可选中内联 `<span class="art-word target-word-hl" data-article-word="..." role="button" tabindex="0">`（普通词为 `<span class="art-word" data-article-word="...">`），避免 `<button>` 破坏移动端文本选择。
2. **本地日期规范**：任何涉及「今日」的日期键 `YYYY-MM-DD` **必须**调用 `EL.todayStr()`（使用本地 `Date` 的年/月/日），**严禁**使用 `new Date().toISOString().slice(0, 10)`（UTC 跨日错乱）。
3. **移动端听写防作弊**：听写输入框 `#dict-input` 必须保留 `autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"`。
4. **Chrome TTS 15 秒防截断**：整句与长短文朗读必须经 `EL.Speech.speakText()` 按句号/长度（`<=180` 字符）分段串行播放，并通过单调递增 `sessionId` 防止异步音频竞态。
5. **推理模型与第三方代理兼容**：`EL.LLM.extractJSON()` 必须先剥离 `<think>[\s\S]*?<\/think>` 标签并修复尾随逗号；请求体保持标准 `{ model, messages, temperature, max_tokens }`，不强制附加部分代理不支持的 `response_format`。
6. **省 Token 画像预算**：`EL.Adaptive.buildLearnerContext()` 注入给 LLM 的学习者画像（CEFR 分、口音、Top 5 易错标签、最近 5 条记忆备忘，及可选最多 80 个已学排除词）须保持紧凑，不发送全量历史日志。
7. **API Key 隐私与同步边界**：
   - 手动导出备份 `EL.Store.exportJSON(false)` 仍**默认清空** `settings.apiKey` 与 `settings.sync.syncToken`；
   - **云端同步例外（用户已在 v1.1.0 显式确认）**：坚果云私有 WebDAV 同步载荷**全量包含** `settings.apiBaseUrl`、`settings.model`、`settings.apiKey`、`accent`、`speechRate`、`dailyNewGoal`、`theme`，以便手机免重填；但 `settings.sync.workerUrl`、`settings.sync.syncToken`、`settings.sync.lastSyncAt` 仅保留在各设备本地，**绝不写入云端文件**；
   - 坚果云账号与应用密码仅保存在 Cloudflare Worker Secrets 中，**严禁**写入前端代码或浏览器存储。

---

## 4. 冻结契约清单（Frozen Contracts）

> **契约冻结规则**：未经更新本节并登记至第 6 节变更表，任何模型均不得更改下列存储键名、Schema 字段名、方法签名、DOM ID 或样式契约。

### 4.1 存储介质与键名契约 (`js/store.js`)

| 常量/标识 | 冻结值 | 说明 |
| :--- | :--- | :--- |
| `DB_NAME` | `"english_learner_db"` | IndexedDB 数据库名称 |
| `DB_VERSION` | `1` | IndexedDB 版本 |
| `STORE_NAME` | `"kv"` | IndexedDB ObjectStore 名称 |
| `STATE_KEY` | `"app_state"` | 主状态键名 |
| `LS_FALLBACK_KEY` | `"english_learner_state_v1"` | IndexedDB 不可用时的 `localStorage` 回退键名 |
| `SESSION_LS_KEY` | `"wordnote_active_session_v1"` | *(v1.2.0)* 未结算闪卡会话的本机临时恢复键（不进入 `Schema v1`、不上传云同步） |

### 4.2 状态树 Schema v1（精确字段定义 · v1.1.0 向后兼容扩展）

```json
{
  "schemaVersion": 1,
  "settings": {
    "apiBaseUrl": "https://api.openai.com/v1",
    "apiKey": "",
    "model": "gpt-4o-mini",
    "visionBaseUrl": "",
    "visionApiKey": "",
    "visionModel": "",
    "accent": "en-US",
    "speechRate": 1.0,
    "dailyNewGoal": 30,
    "theme": "light",
    "updatedAt": 0,
    "sync": {
      "provider": "none",
      "workerUrl": "",
      "syncToken": "",
      "gistId": "",
      "lastSyncAt": 0
    }
  },
  "profile": {
    "vocabScore": 28,
    "grammarScore": 28,
    "outputScore": 25,
    "vocabStreak": 0,
    "vocabWrongStreak": 0,
    "scoresUpdatedAt": 0,
    "streakDays": 0,
    "lastStudyDate": "",
    "todayLearnedCount": 0,
    "todayDate": "YYYY-MM-DD",
    "streakUpdatedAt": 0,
    "weakTags": {
      "<tagKey>": {
        "label": "中文易错标签",
        "count": 1,
        "examples": ["example -> fixed"],
        "lastSeenAt": 1700000000000
      }
    },
    "memoryNotes": ["最多保留8条简短备忘，每条<=120字符"]
  },
  "grammarProgress": {
    "<grammarId>": {
      "id": "core_present_perfect",
      "title": "现在完成时 vs 一般过去时",
      "formula": "have/has + done vs did",
      "source": "map",
      "status": "learning",
      "reps": 0,
      "correct": 0,
      "wrong": 0,
      "lastPracticedAt": 0,
      "updatedAt": 1700000000000
    }
  },
  "words": {
    "<lowercase_key>": {
      "key": "lowercase_key",
      "word": "OriginalTerm",
      "ukIpa": "/.../",
      "usIpa": "/.../",
      "pos": "v.",
      "meaning": "中文释义",
      "collocations": ["collocation 1"],
      "example": "English example sentence.",
      "exampleZh": "中文例句翻译",
      "tip": "助记提示",
      "cefr": "",
      "topic": "职场沟通",
      "source": "ai",
      "batchId": "",
      "status": "learning",
      "learnedDate": "YYYY-MM-DD",
      "srs": { "reps": 0, "interval": 0, "ease": 2.5, "nextReviewAt": 1700000000000 },
      "stats": { "correct": 0, "wrong": 0, "dictationWrong": 0, "usedInSentence": 0, "lastWrongDate": "" },
      "updatedAt": 1700000000000
    }
  },
  "articles": [
    {
      "id": "art_<ts>_<rand>",
      "title": "Article Title",
      "style": "日常故事",
      "targetWords": ["word1", "word2"],
      "content": "English body...",
      "translation": "中文译文...",
      "sourceBatchId": "",
      "partIndex": 1,
      "partTotal": 1,
      "missingWords": [],
      "grammarPoints": [],
      "date": "YYYY-MM-DD",
      "createdAt": 1700000000000,
      "updatedAt": 1700000000000
    }
  ],
  "sentenceLogs": [
    {
      "id": "sent_<ts>_<rand>",
      "mode": "free",
      "scenarioTitle": "情景标题",
      "targetWords": ["word1"],
      "userInput": "Learner sentence.",
      "score": 82,
      "casual": "Native casual rewrite.",
      "createdAt": 1700000000000,
      "updatedAt": 1700000000000
    }
  ],
  "tombstones": {
    "words": { "<lowercase_key>": 1700000000000 },
    "articles": { "<articleId>": 1700000000000 },
    "sentenceLogs": { "<logId>": 1700000000000 },
    "weakTags": { "<tagKey>": 1700000000000 },
    "memoryNotes": { "<exactNoteText>": 1700000000000 },
    "grammarProgress": { "<grammarId>": 1700000000000 }
  }
}
```

**上限与兼容性约束**：
- `weakTags[k].examples` 上限 5 条；`profile.memoryNotes` 上限 8 条；`articles` 上限 40 篇；`sentenceLogs` 上限 80 条。
- `words[k].status` 仅允许 `"learning"` 或 `"mastered"`；`sentenceLogs[].mode` 仅允许 `"free"` 或 `"dialogue"`。
- **v1.1.0 向后兼容新增字段**：`settings.updatedAt`（默认 `0`）、`settings.sync.provider`（新增枚举值 `"webdav-proxy"`，与原 `"none"` 并存）、`settings.sync.workerUrl`、`settings.sync.syncToken`、`profile.scoresUpdatedAt`（默认 `0`）、`profile.streakUpdatedAt`（默认 `0`）、`tombstones`（默认五个空对象 `{}`）。所有旧版 `v1.0.x` 备份经 `normalizeState()` 自动补齐默认值，无需升级 `schemaVersion`。
- `tombstones` 软删除标记保留 **30 天**（`30 * 24 * 60 * 60 * 1000` ms），到期在 `normalizeState()` / 合并时自动清理；若某条目在删除时间之后被重新添加（`item.updatedAt > deletedAt`），则清除对应 tombstone 并保留新条目。
- **v1.2.0 向后兼容说明**：`settings.dailyNewGoal` 默认值调整为 `30`、合法范围放宽至 `[5, 60]`；未结算的闪卡进度独立保存于 `wordnote_active_session_v1`，结算完成后自动清除。
- **v1.3.0 向后兼容说明**：`settings` 新增可选同步字段 `visionBaseUrl` / `visionApiKey` / `visionModel`（均默认 `""`，留空复用主接口；`exportJSON(false)` 同步清空 `apiKey` 与 `visionApiKey`）；`words[k]` 新增 `source`（`"ai" | "photo" | "manual"`，默认 `"ai"`）与 `batchId`（默认 `""`），缺省 `cefr` 保留 `""`（配合 `v1.2.1` 保守系数 `0.5`）；`articles[]` 新增 `sourceBatchId`、`partIndex`、`partTotal`、`missingWords: []` 与预留 `grammarPoints: []`（供 `v1.4.0` 抽取语法缓存）。原图仅在内存 `Canvas` 压缩发送，**绝不写入** `Schema v1`、`wordnote_active_session_v1` 或云同步载荷。
- **v1.3.2 向后兼容说明**：新生成的短文默认仅驻留当前会话内存，用户主动点击「收藏」才调用 `EL.Store.addArticle()` 写入 `Schema v1` 的 `articles` 集合并参与云同步；取消收藏或「清空全部」逐篇调用 `EL.Store.deleteArticle()` 以保留 `tombstones` 防云端复活。存量已保存短文自动归入「已收藏短文」。
- **v1.3.4 向后兼容说明**：采集确认页新增的拼写/释义核对元数据（`rawWord`、`certainty`、`locationHint`、`auditStatus`、`suggestedWord`、`suggestedMeaning`、`issueNote`、`unreadable`、`totalVisible`）均为页面内存态临时字段，**零 `Schema v1` 变更**，原图仍仅驻留内存并在确认后释放。
- **v1.3.5 向后兼容说明**：短文全文查词缓存（`lookupCache`）、分词表与划词选中短语仅驻留页面内存，**零 `Schema v1` 变更**；用户点击「加入词库」时复用 `source: "manual"`、`topic: "短文查词"` 写入 `words`。
- **v1.4.0 向后兼容说明**：`Schema v1` 新增 `grammarProgress`（默认 `{}`）与 `tombstones.grammarProgress`（默认 `{}`），通过 `normalizeState()` 对旧备份无损初始化，并按条目 `updatedAt` + `tombstones` 纳入 `mergeStates` 云同步；`articles[].grammarPoints` 缓存已抽取语法点（已收藏短文持久化同步，未收藏短文仅驻留内存）。
- Phase 2 新增字段（如 `grammarProgress`）必须通过 `normalizeState()` 向后兼容缺省初始化，不得修改或删除以上任何既有键名。

### 4.3 模块公开 API 签名契约

| 命名空间 | 冻结公开符号与签名 |
| :--- | :--- |
| **全局工具** | `EL.escapeHtml(str)` · `EL.todayStr(d)` |
| **`EL.Store`** | `init()` · `getState()` · `save()` · `updateSettings(partial)` · `upsertWord(wordObj, opts)` · `getWord(key)` · `deleteWord(key)` · `getAllWords()` · `getTodayWords()` · `getDueWords()` · `getWeakWords(limit)` · `addArticle(article)` · `deleteArticle(id)` · `addSentenceLog(log)` · `recordStudyActivity(shouldSave)` · `exportJSON(includeApiKey)` · `importJSON(rawStr, mode)` · `clearAll()` · `loadSampleData()` · `SyncAdapter: { provider, isConfigured(), push(payload), pull(), syncNow(opts), schedulePush(), testConnection(overrideSync), getStatus() }` *(v1.1.0 提案扩展 `SyncAdapter` 内部方法，`EL.Store` 顶层方法名零变更)* |
| **`EL.Adaptive`** | `scoreToCEFR(score)` · `cefrToSeedScore(level)` · `recordVocabResult(wordKey, outcome, opts)` · `recordSentenceResult(feedback, targetWords)` · `recordGrammarResult(grammarId, isCorrect, meta)` · `addWeakTag(key, label, example, skipSave)` · `removeWeakTag(key)` · `addMemoryNote(note, skipSave)` · `removeMemoryNote(index)` · `getTopWeakTags(limit)` · `computeSpellingDiff(typed, expected)` · `buildLearnerContext(opts)` |
| **`EL.Speech`** | `stop()` · `isSpeaking()` · `speakWord(word, accentOverride, onEnd)` · `speakText(text, accentOverride, onEnd)` · `getVoiceDiagnostics()` |
| **`EL.LLM`** | `API_PRESETS` · `VISION_PRESETS` · `resolveEndpoint(baseUrl)` · `extractJSON(rawText)` · `chatJSON({ systemPrompt, userPrompt, temperature, maxTokens, overrideConfig })` · `testConnection(overrideConfig)` · `generateWords({ topic, count, extraExcludeWords })` · `extractWordsFromImage({ imageDataUrl, scanMode, existingWords })` · `auditWords({ words })` · `enrichWords({ words })` · `lookupTermInContext({ term, contextSentence })` · `extractGrammarFromArticle({ articleTitle, articleContent })` · `generateGrammarLesson({ title, formula, sourceSentence, category })` · `generateGrammarQuiz({ title, formula, sourceSentence })` · `planArticleGroups({ words })` · `generateContextQuiz({ wordObj })` · `generateArticle({ targetWords, style, partIndex, partTotal, avoidTopicHint, themeZh })` · `generateScenario({ targetWords, mode })` · `evaluateSentence({ userInput, targetWords, scenario, mode, targetGrammar })` |
| **`EL.Vocab`** | `render(container, initialSubTab)` · `openSubTab(tab)` · `onLeave()` |
| **`EL.Grammar`** | `render(container)` · `openFromArticle(articleObj, opts)` · `getGrammarList()` · `onLeave()` |
| **`EL.Sentence`** | `render(container)` · `launchWithWords(wordKeys)` · `launchWithGrammar(grammarPoint, wordKeys)` |
| **`EL.App`** | `navigate(view)` · `updateChrome()` · `toast(message, type)` · `openModal(html)` · `closeModal()` |

**CEFR 分段映射契约 (`EL.Adaptive.scoreToCEFR`)**：
`0–18: A1` · `19–36: A2` · `37–55: B1` · `56–74: B2` · `75–90: C1` · `91–100: C2`（小数分按连续半开区间 `[min, nextBand.min)` 归档）。
*(注：该分数为动态练习估算等级，**非**绝对词汇量测试；设置页手动校准可参考估算认知词量：`A1 ~500–1k`、`A2 ~1.5k–2k`、`B1 ~3k–4k`、`B2 ~5k–6.5k`、`C1 ~8k–10k+`、`C2 ~15k+`。)*

**防虚高词汇评分规则（`v1.2.1` · 零 Schema 变更 · 已实现并验收）**：
- **问题背景**：`v1.2.0` 实测中，在 `B2` 段仅作答 9 次复习即因连对 `+2.5/词` 且无词级难度加权与段位阻尼，直接跳升至 `C1`，导致传给 LLM 的画像失真。
- **签名兼容性**：`EL.Adaptive.recordVocabResult(wordKey, outcome, opts)` 公开签名不变，新增可选字段 `opts.isFreePractice`（boolean，自由复习标志）；不新增任何 `Schema v1` 存储字段。
- **1. 基础分值（收敛连对暴涨，保留 SM-2 逻辑不变）**：
  - `easy`: `+0.7` · `good`: `+0.5` · `hard`: `+0.1` · `again`: `-0.8`（连续答错 `vocabWrongStreak >= 3` 时 `-1.1`）
  - 温和连对激励：仅当 `outcome === "easy" || outcome === "good"` 且 `vocabStreak >= 5` 时基础分额外 `+0.1`（彻底移除旧版 `vocabStreak >= 3` 直接 `+2.5`）。
- **2. 词级难度权重 `diffMult`**（`CEFR_RANK = { A1:0, A2:1, B1:2, B2:3, C1:4, C2:5 }`）：
  - 答对/模糊（`outcome !== "again"`）：
    - `wordRank <= userRank - 2`：`0.1`（低两档简单词几乎不涨分）
    - `wordRank === userRank - 1`：`0.35`
    - `wordRank === userRank`：`0.7`
    - `wordRank === userRank + 1`：`1.0`（`i+1` 目标词）
    - `wordRank >= userRank + 2`：`1.2`
    - `word.cefr` 缺失或非法：`0.5`（中性保守系数，**严禁**伪装高难词）
  - 答错（`outcome === "again"`）：
    - `wordRank <= userRank - 1`：`1.2`（简单词答错扣分略重）
    - `wordRank === userRank`：`1.0`
    - `wordRank >= userRank + 1`：`0.5`（超纲难词答错轻扣）
    - `word.cefr` 缺失或非法：`1.0`
- **3. 高段位阻尼 `bandDamp`**（仅作用于正向加分，高分段越难虚高）：
  - `A1`: `1.0` · `A2`: `0.85` · `B1`: `0.65` · `B2`: `0.45` · `C1`: `0.3` · `C2`: `0.2`
- **4. 自由复习与已掌握词降权**（仅作用于正向加分）：
  - 若 `opts.isFreePractice === true`，正向加分再 `× 0.25`；
  - 若结算前该词 `word.status === "mastered"`，正向加分再 `× 0.2`（两者可叠乘）。
- **5. 单词结算与舍入**：
  - 正向：`delta = round1(baseDelta * diffMult * bandDamp * practiceMult * masteredMult)`；
  - 负向：`delta = round1(baseDelta * diffMult)`；
  - `profile.vocabScore = round1(clamp(oldScore + delta, 0, 100))`（允许低档简单词 `delta === 0.0`，不强制保底 `+0.1`）。
  - *(注：`recordSentenceResult()` 中的 `outputScore` 公式 `clamp((score - 65) * 0.08, -3, 3)` 与达标用词 `+0.5` 本轮保持不变。)*
- **6. 单轮会话净变化封顶**（在 `js/modules/vocab.js` 的 `settleSession()` 中执行）：
  - 传入 `{ isFreePractice: Boolean(session.isFreePractice) }`；
  - 结算循环结束后，以 `beforeScore` 为基准对本轮 `vocabScore` 总变化 `afterScore - beforeScore` 做区间夹紧：
    - 「学新词」或「到期复习」：单轮净变化范围 **`[-3.0, +2.5]`**；
    - 「自由复习」（`session.isFreePractice === true`）：单轮净变化范围 **`[-3.0, +0.5]`**；
  - 若发生夹紧，回写 `profile.vocabScore = round1(clamp(beforeScore + clampedDelta, 0, 100))`、`profile.scoresUpdatedAt = Date.now()` 并 `await EL.Store.save()`。
- **7. 界面口径对齐（不改动 DOM ID）**：
  - 看板/结算页/设置页说明该等级为「估算等级 / 动态练习分」（非真实词汇量测评）；
  - 设置页手动校准下拉框（`#set-cefr-seed`）选项补充参考认知词量区间，方便用户 Day 1 自行校准起点。

### 4.4 LLM 返回 JSON Schema 与错误契约

1. `generateWords` -> `{ words: [{ word, ukIpa, usIpa, pos, meaning, collocations, example, exampleZh, tip, cefr }] }`
2. `generateContextQuiz` -> `{ sentenceWithBlank, options, answer, explanationZh }`
3. `generateArticle` -> `{ title, content, translation }`
4. `generateScenario` -> `{ title, promptZh, partnerLine, hintZh }`
5. `evaluateSentence` -> `{ score, clarity, naturalness, usedTargetWords, corrections: [{ original, fixed, reason, tag, tagLabel }], tiers: { minimal, casual, polished }, nativeTip, memoryNote }`

6. `extractWordsFromImage` -> `{ words: [{ word, pos, meaning, certainty?, locationHint? }], truncated, totalVisible?, unreadable?: [{ rawGuess, locationHint, reason }] }` *(v1.3.4: 逐行如实抄录原文，输出模糊/不可读位置与估算总词数；仅当 `words` 与 `unreadable` 同时为空时报错)*
7. `auditWords` -> `{ items: [{ word, status, suggestedWord, suggestedMeaning, reason }] }` *(v1.3.4: `status` ∈ `"ok" | "typo" | "meaning_mismatch" | "uncertain"`；使用主文本模型核对拼写与释义一致性，失败或结构非法必须显式抛错，严禁静默标 `ok`)*
8. `enrichWords` -> `{ words: [{ word, ukIpa, usIpa, pos, meaning, collocations, example, exampleZh, tip, cefr }] }`
9. `planArticleGroups` -> `{ groups: [{ themeZh, words }], uncoveredAttached }` *(v1.3.1: 1–3 组，所有返回词须映射回输入集合；接口失败显式报错，严禁静默降级)*
10. `lookupTermInContext` -> `{ word, ukIpa, usIpa, pos, meaning, contextMeaning, collocations, example, exampleZh, tip, cefr }` *(v1.3.5: 结合 `contextSentence` 解释任意单词或短语，必填非空 `meaning`；失败显式报错，严禁静默伪造空释义)*
11. `extractGrammarFromArticle` -> `{ points: [{ id, title, formula, sourceSentence, usageZh, mistakeZh, fixedZh, template, cefr }], droppedCount }` *(v1.4.1: 稳定 ID `"artg_" + slug`；`sourceSentence` 须满足 `词数 >= 3` 且 `(词数 >= 4 || 长度 >= 16)` 并经首尾词边界校验真实存在于 `articleContent` 中，幻觉/碎片句剔除并计入 `droppedCount`；全部未通过时显式抛错)*
12. `generateGrammarLesson` -> `{ title, formula, coreRuleZh, breakdown: [{ piece, note }], chinglish: [{ wrong, right, why }], templates: [{ pattern, example, exampleZh }] }` *(v1.4.1: 严格要求 `coreRuleZh` 非空，且 `breakdown` / `chinglish` / `templates` 均为数组并各自至少含 1 条有效项，否则显式抛错)*
13. `generateGrammarQuiz` -> `{ questions: [{ prompt, options, answer, explanationZh }] }` *(v1.4.1: 1–3 道选择微测验；严禁静默丢弃坏题，选项须无大小写重复且 `answer` 精确匹配选项，否则显式抛错)*

**错误分类契约**：
- 缺非本地 API Key 抛出带 `err.code = "CONFIG_MISSING"` 的错误；
- 浏览器网络/CORS 拦截抛出带 `err.code = "CORS_OR_NETWORK"` 的错误；
- 当前模型不支持图片输入（HTTP `400/415/422` 且响应涉及视觉/图片/多模态限制）抛出带 `err.code = "VISION_UNSUPPORTED"` 的错误；
- HTTP `401/403`、`404`、`429` 必须抛出清晰可读的中文错误提示，**严禁静默吞错或返回假数据**。

### 4.5 DOM 挂载点、路由枚举与样式契约

- **核心容器 ID**：`#sidebar`, `#topbar`, `#topbar-title`, `#main-content`, `#view-root`, `#bottom-nav`, `#modal-root`, `#toast-root`
- **状态同步元素 ID**：`#sb-vocab-cefr`, `#sb-grammar-cefr`, `#sb-output-cefr`, `#sb-accent-btn`, `#sb-accent-label`, `#sb-theme-btn`, `#tb-accent-btn`, `#tb-accent-label`, `#tb-theme-btn`
- **路由视图枚举 (`[data-nav]`)**：`"dashboard" | "vocab" | "grammar" | "sentence" | "settings"`
- **单词子页枚举 (`[data-subtab]`)**：`"learn" | "review" | "dictation" | "article" | "wordbook"`
- **关键交互样式类**：`.diff-ok`, `.diff-del`, `.diff-ins`, `.target-word-hl`, `.modal-card`（`EL.App.openModal` 必须带 `role="dialog" aria-modal="true"`），主题属性 `[data-theme="light" | "dark"]`。

### 4.6 坚果云 WebDAV 云同步代理与合并契约（v1.1.0 提案新增）

1. **统一合并函数 `mergeStates(local, remote)`（同时驱动 `importJSON("merge")` 与 `SyncAdapter.syncNow()`）**：
   - **`tombstones`**：六个集合（`words` / `articles` / `sentenceLogs` / `weakTags` / `memoryNotes` / `grammarProgress`）各自按条目取较新删除时间戳 `Math.max(localTs, remoteTs)`，并剔除超过 30 天的过期标记；所有对象键须过滤 `__proto__` / `constructor` / `prototype`。
   - **`words` / `articles` / `sentenceLogs`**：按唯一 `key` / `id` 执行 Last-Write-Wins（`updatedAt` 较新者胜出）；若 `tombstoneTs >= item.updatedAt` 则从结果删除，若 `item.updatedAt > tombstoneTs` 则保留条目并清除对应 tombstone。
   - **`profile` 成绩分数**（`vocabScore`、`grammarScore`、`outputScore`、`vocabStreak`、`vocabWrongStreak`）：比较 `profile.scoresUpdatedAt`，时间戳较新的一侧整体胜出（手动校准降级不会被旧设备高分覆盖）。
   - **`profile` 连续学习与今日计数**（`lastStudyDate`、`streakDays`、`todayDate`、`todayLearnedCount`）：
     - 若一侧 `lastStudyDate` 更晚，取该侧 `lastStudyDate` 与 `streakDays`；若相等取 `Math.max(streakDays)`；
     - 若一侧 `todayDate` 更晚，取该侧 `todayDate` 与 `todayLearnedCount`；若相等取 `Math.max(todayLearnedCount)`；
     - `streakUpdatedAt` 取 `Math.max(...)`。
   - **`profile.weakTags`**：若 `tombstoneTs >= tag.lastSeenAt` 则移除；否则保留较新 `lastSeenAt`、`Math.max(count)` 及去重后最近 5 条 `examples`。
   - **`profile.memoryNotes`**：合并去重并剔除存在于 `tombstones.memoryNotes` 的文本，保留最近 8 条。
   - **`settings`（同步子集：`apiBaseUrl`、`model`、`apiKey`、`accent`、`speechRate`、`dailyNewGoal`、`theme`）**：
     - 若远端 `settings.updatedAt > 本地 settings.updatedAt`，应用远端同步子集；
     - 若时间戳相等且本地 `apiKey` 为空、远端非空，补入远端 `apiKey`；
     - `settings.sync.workerUrl`、`settings.sync.syncToken`、`settings.sync.provider`、`settings.sync.lastSyncAt` **永远保留本机值**，不参与覆盖或上传。
   - **写入时间戳触发点**：
     - `EL.Store.updateSettings(partial)` 在改动任意同步字段（非纯 `sync` 键）时刷新 `settings.updatedAt = Date.now()`；
     - `EL.Adaptive.recordVocabResult()`、`EL.Adaptive.recordSentenceResult()` 及设置页手动校准 CEFR 起点时刷新 `profile.scoresUpdatedAt = Date.now()`；
     - `EL.Store.recordStudyActivity()` 及 `todayLearnedCount` 变更时刷新 `profile.streakUpdatedAt = Date.now()`；
     - `EL.Store.deleteWord()` / `deleteArticle()` / `EL.Adaptive.removeWeakTag()` / `EL.Adaptive.removeMemoryNote()` 写入对应 `tombstones` 时间戳（仅当用户显式操作时记录，且合并时传 `{ skipSync: true }` 防止死循环推送）。

2. **Cloudflare Worker 代理 HTTP 契约（`sync-worker/worker.js`）**：
   - **环境变量（Worker Secrets）**：
     - `WEBDAV_URL`：坚果云目标 JSON 文件完整地址（例如 `https://dav.jianguoyun.com/dav/WordNote/wordnote-state.json`）
     - `WEBDAV_USER`：坚果云登录邮箱
     - `WEBDAV_PASS`：坚果云「应用专用密码」（非登录密码）
     - `SYNC_TOKEN`：用户自定义的同步口令（客户端通过 `Authorization: Bearer <SYNC_TOKEN>` 传递）
     - `ALLOWED_ORIGIN`（可选）：允许跨域访问的前端 Origin（如 `https://yourname.github.io`；未设置时响应 `*`）
   - **接口端点**：
     - `OPTIONS *` → 返回 `204` 及 CORS 响应头（允许 `GET, PUT, OPTIONS` 与 `Content-Type, Authorization`）。
     - 鉴权：非 `OPTIONS` 请求必须校验 `Authorization: Bearer <SYNC_TOKEN>`（恒定时间比对）；缺失或错误返回 `401` `{ "error": "Unauthorized" }`。
     - `GET /state` → 转发 `GET`（Basic Auth）至 `WEBDAV_URL`：存在返回 `200` + JSON；远端文件尚未创建返回 `404` `{ "error": "Remote state not found", "code": "REMOTE_EMPTY" }`；其余错误原样透传状态码与 `{ "error": "..." }`。
     - `PUT /state` → 转发 `PUT`（`Content-Type: application/json; charset=utf-8`）至 `WEBDAV_URL`；若坚果云返回 `404` / `409`（目录尚未创建），直接透传并提示用户在坚果云手动建好目录（不在 Worker 中静默吞错）；成功返回 `200` `{ "ok": true, "updatedAt": <ts> }`。
   - **严格禁止静默兜底（规则 4）**：网络失败、`401`、`403`、`409`、`429`、`5xx` 必须向前端抛出可读错误并更新 `syncStatus` / Toast，严禁伪装同步成功。

3. **同步触发时机与载荷脱敏规则**：
   - **打开自动拉取**：`bootstrap()` 完成本地 `EL.Store.init()` 并首屏渲染后，若 `SyncAdapter.isConfigured()`，异步执行一次 `syncNow({ reason: "startup" })`（若远端 `404 REMOTE_EMPTY` 且本地有数据，直接推送初始化远端文件），合并完成后刷新当前界面与顶部徽章。
   - **改动防抖推送**：用户产生数据写入后（`upsertWord`、`deleteWord`、`addArticle`、`deleteArticle`、`addSentenceLog`、`recordVocabResult`、`recordSentenceResult`、`updateSettings` 同步字段、删除弱项/备忘），通过 `SyncAdapter.schedulePush()` 防抖 **2.5 秒**执行 `syncNow({ reason: "auto" })`（内部始终先 `pull → merge → persist → push`，避免双端并发互相覆盖）。
   - **手动立即同步**：设置页「云同步」卡片提供「测试连接」与「立即同步」按钮，并展示上次同步时间、状态及最近错误信息。
   - **脱敏规则**：
     - 手动导出 `EL.Store.exportJSON(includeApiKey)`：默认 `false` 时清空 `settings.apiKey`，且**始终清空** `settings.sync.syncToken` 与 `settings.sync.workerUrl`。
     - 云端同步载荷构建函数（内部）：**保留** `settings.apiBaseUrl`、`settings.model`、`settings.apiKey`、`accent`、`speechRate`、`dailyNewGoal`、`theme`，**剥离** `settings.sync.workerUrl`、`settings.sync.syncToken`、`settings.sync.lastSyncAt`。

---

## 5. 统一验收标准与校验命令清单

每次提交交接前，**必须**实际执行并留存以下校验结果（禁止口头声称通过）：

1. **JS 全量语法校验（Windows PowerShell）**：
   ```powershell
   Get-ChildItem -Recurse -Filter *.js "d:\App\english study\js" | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
   ```
2. **核心算法与契约断言（Node VM）**：
   - 验证 `scoreToCEFR` 全边界值、`recordVocabResult` SM-2 与得分上下限、`computeSpellingDiff` 差异标红与 XSS 转义、`resolveEndpoint`、`extractJSON`（含 `<think>` 剥离与尾逗号修复）、`exportJSON(false)` 脱敏与 `importJSON("merge")` Last-Write-Wins 合并。
3. **跨端浏览器实测红线**：
   - 桌面视口 `1280×800` 与手机视口 `390×844` 均**零 console error / page error**；
   - 手机视口 `390px` 下**无横向滚动条/溢出**；
   - 关键弹窗具备 `role="dialog"` 且搜索输入保持焦点不断裂。

---

## 6. 契约变更登记表（Changelog）

| 版本 | 日期 | 变更执行方 | 变更内容与原因 | 影响文件范围 | 审计/用户确认 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `v1.0.0` | 2026-12-18 | 初始设计与开发模型 | 确立 Phase 1 MVP 架构、Schema v1 与全部冻结契约 | 全仓库（基线建立） | 已验收基线 |
| `v1.1.0` | 2026-12-19 | Gemini 4 Helium | 新增坚果云 WebDAV + Cloudflare Worker 代理全量同步方案（含 `apiKey` 上云、成绩与设置时间戳 LWW、`tombstones` 30 天软删除、统一 `mergeStates` 修复手动 JSON 导入漏同步成绩与设置） | `DESIGN_AND_TECH_SPEC.md`、`js/store.js`、`js/adaptive.js`、`js/app.js`、`sync-worker/worker.js`、`sync-worker/DEPLOY.md`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`ff00e42`） |
| `v1.2.0` | 2026-12-19 | Gemini 4 Helium | 统一闪卡式「学新词」与「复习」重设计（移除主题选择、单按钮一键开始、默认 30 词分批流水线生成、错词回炉答对 1 次出池、支持提前结算与结束后统一结算成绩画像；`dailyNewGoal` 范围 `[5,60]`、`generateWords` 支持 `extraExcludeWords`、新增本机恢复键 `wordnote_active_session_v1`） | `DESIGN_AND_TECH_SPEC.md`、`js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`css/style.css`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收 |
| `v1.2.1` | 2026-12-19 | Gemini 4 Helium | 防虚高词汇评分规则落地：修复 `v1.2.0` 实测 9 次作答即从 `B2` 跳升 `C1` 的问题。引入收敛基础分、词级难度权重 `diffMult`、高段阻尼 `bandDamp`、自由复习/已掌握词降权及 `settleSession()` 单轮净变化封顶，并明确估算等级与真实词汇量的口径及校准参考；零 `Schema v1` 与公开导出签名变更 | `js/adaptive.js`、`js/modules/vocab.js`、`js/app.js`、`DESIGN_AND_TECH_SPEC.md`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`cd86ad3`） |
| `v1.3.0` | 2026-12-22 | Gemini 4 Helium | 拍照识词与拍词成文重构：移除旧 AI 自由出词主入口，新增拍照/选图/粘贴截图/贴词录入、前端 Canvas 压缩（不存原图）、识别确认清单、按词量自动拆 1–3 篇全覆盖短文（含词形覆盖校验与后台 `enrichWords` 补全）及本批闪卡流；新增可选独立识图配置与 4 个免费/现成预设、`index.html` 加 `?v=1.3.0` 破缓存，预留 `articles[].grammarPoints` 供 `v1.4.0` 抽取语法 | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/store.js`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`2203277`） |
| `v1.3.1` | 2026-12-22 | Gemini 4 Helium | AI 语义自动分篇与精简短文长度：新增 `EL.LLM.planArticleGroups({ words })` 由 AI 按词义决定写 1 篇或拆 2–3 篇（失败显式报错并提供「重试 / 改按词数均分」手动按钮，严禁静默降级）；移除 `generateArticle` 原 `130-220` 词硬下限，改为尽量简短自然且覆盖全部目标词；`index.html` 升至 `?v=1.3.1` | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`c669779`） |
| `v1.3.2` | 2026-12-22 | Gemini 4 Helium | 短文默认不保存，改为显式「收藏」持久化：新生成短文（分批与单篇）仅驻留内存，短文卡片新增「收藏 / 已收藏」按钮；原列表更名为「已收藏短文」并新增「清空全部」（走 `deleteArticle` 写入 `tombstones` 防云端复活）；零 Schema 变更 | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`c961865`） |
| `v1.3.3` | 2026-12-22 | Gemini 4 Helium | 词库紧凑列表行与每页 30 词分页优化（纯展示与分页，零 Schema 与公开契约变更） | `index.html`、`css/style.css`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`81d7a39`） |
| `v1.3.4` | 2026-12-22 | Gemini 4 Helium | 识词/贴词纠错与防漏词：升级 `extractWordsFromImage` 逐行原文抄录、`totalVisible` 与 `unreadable` 模糊占位；新增 `EL.LLM.auditWords` 主文本模型拼写与词义核对（高亮建议、采纳/忽略、一键采纳、失败显式报错）；提高压缩清晰度至 `1920px`、支持原图点击放大对照弹窗与补拍追加；零 Schema v1 变更 | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/llm.js`、`js/modules/vocab.js`、`css/style.css`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`cb8112d`） |
| `v1.3.5` | 2026-12-22 | Gemini 4 Helium | 短文选词修复、全文点词查义与短语双通道查询：短文高亮由 `<button>` 改为纯可选中内联 `<span>` 并绑定词尾标点防孤行；新增 `EL.LLM.lookupTermInContext` 语境查词与内存缓存；支持任意单词点查（词库秒开 / AI 补全 / 突出本句义 / 加入词库 / 去造句）及短语查询（原生划词底部条 + 弹窗内左右扩词）；零 Schema v1 变更 | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/llm.js`、`js/modules/vocab.js`、`css/style.css`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`009456e`） |
| `v1.4.0` | 2026-12-24 | Gemini 4 Helium | Phase 2 实用语法模块落地：新增 `EL.Grammar`（`js/modules/grammar.js`）与底栏/侧栏 5 项导航；短文卡片手动触发「抽取语法」（`sourceSentence` 原文存在性硬校验、缓存至 `article.grammarPoints`）；内置 18 项常用语法地图、AI 讲义/中式对比/句型模板/3 题微测验；启用 `grammarScore` 与 `grammarProgress`（向后兼容 `Schema v1` + 云同步 LWW/tombstones）；造句模块支持词+语法双目标练习 | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/store.js`、`js/adaptive.js`、`js/llm.js`、`js/modules/vocab.js`、`js/modules/grammar.js`、`js/modules/sentence.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现（`a00b91b`），审计阻断项由 `v1.4.1` 修复 |
| `v1.4.1` | 2026-12-24 | Gemini 4 Helium | 修复 `v1.4.0` 审计阻断项 1–7 与非阻断项 1–5：`EL.Grammar` 新增 `onLeave()` 防异步覆写 `#view-root`、切文章取消并发抽取、`clearAll` 后清空内存残留；`extractGrammarFromArticle` 加强词数/词边界校验与稳定 ID；`generateGrammarLesson` / `generateGrammarQuiz` 严禁静默返回空数组/丢弃坏题；`store.js` 防 `__proto__` 污染并派发 `wordnote:cleared`；修复 `.grid-3` 卡片错位并恢复看板复习入口、校准 `grammarScore`、同步文档与 `?v=1.4.1` | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/store.js`、`js/llm.js`、`js/modules/grammar.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`b134e8e`） |
| `v1.4.2` | 2026-12-28 | Gemini 4 Helium | 教师实测 Batch 1 高收益速修（9 项 `FB-01/02/04/05/06/08/12/13/17`）：桌面侧栏新增 `#sb-grammar-cefr` 语法等级徽章（§4.5）；升级课本贴词格式解析（序号/音标/词性/中文标点/多词短语）；确认页补词性与试听、词库支持点行查看详情与编辑词条（改拼写迁移并写 tombstone）；短文词形高亮与覆盖检测支持不规则动词与短语动词变形；听写升级静音默写/短语词数/错词回炉与结算卡并修复前导点与假 `B1`；确认词单新增「直接入库并去闪卡/听写」分流；多词短语发音直走 TTS；精简手机词库搜索占位符；零 `Schema v1` 与 `EL.*` 导出签名变更 | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/speech.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`ff30f1a`） |
| `v1.4.3` | 2026-12-28 | Gemini 4 Helium | 修复例句与短文朗读误选外语/搞怪语音及二次点击无响应：`js/speech.js` 严格限定 `/^en(?:-|$)/` 拦截俄语/西班牙语(US)/乌克兰语等外语误匹配并屏蔽苹果特效语音、本地语音优先排序、模块级持有 `SpeechSynthesisUtterance` 防 GC 丢回调、消除双 `cancel()` 与同步 `cancel()+speak()` 吞音、`paused` 自动恢复、`<=120` 字分块、3.2s 启动/超时看门狗与失败备用语音重试；`js/modules/vocab.js` 原地更新「朗读全文/停止朗读」并防状态卡死；设置页新增「试听例句」；零 Schema 与公开契约变更 | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/speech.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`9003aa6`） |
| `v1.4.4` | 2026-12-29 | Gemini 4 Helium | Batch A 低风险速修（6 项，零 Schema 与 `EL.*` 导出变更）：修复听写模式切换残留上一题反馈；词卡/闪卡/查词弹窗空音标整行隐藏、单侧音标仅显有值侧并折叠空字段；补齐 1:1 Hash 路由（`#/today`、`#/learn`、`#/words`、`#/review`、`#/dictation`、`#/article`、`#/grammar`、`#/sentence`、`#/settings`）支持刷新停留在当前页与前进/后退；闪卡提前结算改为复用 `EL.App.openModal` 的模块内自定义确认弹窗（保持 `EL.App` 冻结）；设置页 Worker/`SYNC_TOKEN`/识图/`Schema` 用 `<details>` 折叠并配通俗说明；首次使用三步新手引导（独立键 `wordnote_onboarding_done_v1`，不污染 Schema） | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`css/style.css`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收（`7202a2b`） |
| `v1.4.5` | 2026-12-29 | Gemini 4 Helium | `v1.4.4` 实测补充修复（3 项，零 Schema 与 `EL.*` 导出变更）：`generateArticle` 新增按目标词数档位缩放的最低篇幅/句数硬约束（6 词 ≥60 词、10 词 ≥90 词、15 词 ≥120 词、20 词 ≥150 词、30 词 ≥200 词，每句至多 2 个目标词，分篇拒绝单句敷衍）；`rawChatCompletion` 对 5xx 及瞬态网络错误自动重试一次（4xx/缺 Key 不重试、重试仍败如实抛错）；`app.js` 新增 `syncNavHighlight` 先清空全部导航高亮再按当前路由设唯一高亮；保留 `speech.js` 与 `parsePastedWordText` 不动 | `DESIGN_AND_TECH_SPEC.md`、`index.html`、`js/llm.js`、`js/modules/vocab.js`、`js/app.js`、`CHANGELOG.md`、`HANDOFF.md` | 已实现并验收 |
