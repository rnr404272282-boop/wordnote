(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const TOPICS = ["日常交流", "职场沟通", "旅行出行", "餐厅美食", "科技数码", "观点表达"];
  const ARTICLE_STYLES = ["趣味故事", "日常对话", "职场邮件", "迷你新闻"];

  let rootEl = null;
  let activeSubTab = "learn";

  // Learn state
  let selectedTopic = "日常交流";
  let customTopic = "";
  let batchCount = 6;
  let lastGeneratedKeys = [];
  let isGeneratingWords = false;

  // Review state
  let reviewQueue = [];
  let reviewIndex = 0;
  let reviewMode = "local"; // "local" | "ai"
  let reviewIsFreePractice = false;
  let reviewQuestion = null;
  let reviewAnswered = null; // null | { correct, result, chosen }
  let isLoadingQuiz = false;

  // Dictation state
  let dictPool = "today"; // "today" | "weak" | "due" | "all"
  let dictQueue = [];
  let dictIndex = 0;
  let dictHintVisible = false;
  let dictSubmitted = null; // null | { diff, result, typed }
  let dictKeyHandler = null;

  // Article state
  let articleStyle = "趣味故事";
  let selectedArticleWords = [];
  let activeArticleId = null;
  let showTranslation = false;
  let isGeneratingArticle = false;
  let isReadingArticle = false;

  // Wordbook state
  let wbSearch = "";
  let wbFilter = "all"; // "all" | "today" | "weak" | "learning" | "mastered"

  function syncQueuesWithStore() {
    lastGeneratedKeys = lastGeneratedKeys.filter((k) => Boolean(EL.Store.getWord(k)));
    selectedArticleWords = selectedArticleWords.filter((w) => Boolean(EL.Store.getWord(w)));
    reviewQueue = reviewQueue.filter((k) => Boolean(EL.Store.getWord(k)));
    if (reviewIndex >= reviewQueue.length) {
      reviewQuestion = null;
      reviewAnswered = null;
    } else if (reviewQuestion && reviewQuestion.word && !EL.Store.getWord(reviewQuestion.word.key)) {
      reviewQuestion = null;
      reviewAnswered = null;
    }
    dictQueue = dictQueue.filter((k) => Boolean(EL.Store.getWord(k)));
    if (dictIndex >= dictQueue.length || (dictSubmitted && (!dictQueue[dictIndex] || !EL.Store.getWord(dictQueue[dictIndex])))) {
      dictSubmitted = null;
      dictHintVisible = false;
    }
    const articles = EL.Store.getState().articles || [];
    if (activeArticleId && !articles.some((a) => a.id === activeArticleId)) {
      activeArticleId = null;
      showTranslation = false;
    }
  }

  function markPlayingBtn(btn) {
    document.querySelectorAll(".audio-btn.is-playing").forEach((b) => b.classList.remove("is-playing"));
    if (!btn) return () => {};
    btn.classList.add("is-playing");
    return () => btn.classList.remove("is-playing");
  }

  function cleanupDictationKeys() {
    if (dictKeyHandler) {
      document.removeEventListener("keydown", dictKeyHandler);
      dictKeyHandler = null;
    }
  }

  function renderAudioButtons(word, label) {
    const safeWord = EL.escapeHtml(word);
    return `
      <div class="audio-pair">
        <button type="button" class="audio-btn" data-speak-word="${safeWord}" data-accent="en-US" title="美式发音">
          🔊 US
        </button>
        <button type="button" class="audio-btn" data-speak-word="${safeWord}" data-accent="en-GB" title="英式发音">
          🔊 UK
        </button>
        ${label ? `<span class="hint">${EL.escapeHtml(label)}</span>` : ""}
      </div>
    `;
  }

  function renderWordCard(w, opts) {
    const options = opts || {};
    const isMastered = w.status === "mastered";
    const collocs = (w.collocations || [])
      .map((c) => `<span class="tag">${EL.escapeHtml(c)}</span>`)
      .join("");

    return `
      <div class="word-card">
        <div class="word-head">
          <div>
            <span class="word-term">${EL.escapeHtml(w.word)}</span>
            <span class="tag">${EL.escapeHtml(w.pos || "词")}</span>
            <span class="cefr-badge">${EL.escapeHtml(w.cefr || "B1")}</span>
          </div>
          ${renderAudioButtons(w.word)}
        </div>

        <div class="word-ipa">
          US ${EL.escapeHtml(w.usIpa || "-")} &nbsp;·&nbsp; UK ${EL.escapeHtml(w.ukIpa || "-")}
        </div>

        <div><strong>释义：</strong>${EL.escapeHtml(w.meaning)}</div>

        ${collocs ? `<div class="chip-list">${collocs}</div>` : ""}

        ${
          w.example
            ? `<div class="example-box">
                <div class="row-between">
                  <span>${EL.escapeHtml(w.example)}</span>
                  <button type="button" class="audio-btn" data-speak-text="${EL.escapeHtml(w.example)}">🔊 读例句</button>
                </div>
                ${w.exampleZh ? `<div class="hint" style="margin-top:4px;">${EL.escapeHtml(w.exampleZh)}</div>` : ""}
              </div>`
            : ""
        }

        ${w.tip ? `<div class="hint">💡 助记：${EL.escapeHtml(w.tip)}</div>` : ""}

        ${
          options.showActions !== false
            ? `<div class="row-between" style="margin-top:4px;">
                <button type="button" class="btn btn-sm ${isMastered ? "btn-success" : "btn-ghost"}" data-toggle-mastered="${EL.escapeHtml(w.key)}">
                  ${isMastered ? "✓ 已掌握（点此恢复学习）" : "已认识（跳过）"}
                </button>
                <button type="button" class="btn btn-sm btn-soft" data-send-sentence="${EL.escapeHtml(w.key)}">
                  💬 用它造句
                </button>
              </div>`
            : ""
        }
      </div>
    `;
  }

  /* ---------------- 1. LEARN SUB-TAB ---------------- */
  function renderLearn() {
    const settings = EL.Store.getState().settings;
    const goal = Number(settings.dailyNewGoal);
    batchCount = [4, 6, 8].includes(goal) ? goal : 6;
    const cefr = EL.Adaptive.scoreToCEFR(EL.Store.getState().profile.vocabScore);
    const words = lastGeneratedKeys.map((k) => EL.Store.getWord(k)).filter(Boolean);

    return `
      <div class="card">
        <div class="card-title">
          <span>✨ AI 智能定制今日新词</span>
          <span class="cefr-badge">当前词汇 ${EL.escapeHtml(cefr.level)} (${cefr.score})</span>
        </div>

        <div class="stack">
          <div class="field">
            <span class="field-label">选择场景主题</span>
            <div class="chip-list">
              ${TOPICS.map(
                (t) => `<button type="button" class="chip ${selectedTopic === t && !customTopic ? "is-selected" : ""}" data-topic="${EL.escapeHtml(t)}">${EL.escapeHtml(t)}</button>`
              ).join("")}
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label class="field-label" for="custom-topic-input">或自由输入感兴趣的话题（优先使用）</label>
              <input id="custom-topic-input" class="input" type="text" placeholder="例如：租房沟通、看病、产品评审..." value="${EL.escapeHtml(customTopic)}" />
            </div>
            <div class="field">
              <label class="field-label" for="batch-count-select">本批生成词数（1次 API 请求）</label>
              <select id="batch-count-select" class="select">
                <option value="4" ${batchCount === 4 ? "selected" : ""}>4 个词（轻量）</option>
                <option value="6" ${batchCount === 6 ? "selected" : ""}>6 个词（推荐）</option>
                <option value="8" ${batchCount === 8 ? "selected" : ""}>8 个词（进阶）</option>
              </select>
            </div>
          </div>

          <div class="row-between">
            <span class="hint">自动避开已学单词，按 ${EL.escapeHtml(cefr.level)} 略高一阶生成并立刻保存本地。</span>
            <button type="button" class="btn btn-primary" id="btn-gen-words" ${isGeneratingWords ? "disabled" : ""}>
              ${isGeneratingWords ? '<span class="spinner"></span> 正在生成中...' : "🚀 生成今日新词"}
            </button>
          </div>
          ${!settings.apiKey && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(settings.apiBaseUrl || "")
            ? `<div class="hint" style="color:var(--warn);">提示：尚未配置 API Key，可先去「记忆与设置」填写，或在首页点击「加载示例数据」离线体验。</div>`
            : ""}
        </div>
      </div>

      ${
        words.length
          ? `<div class="stack" style="margin-top:14px;">
              <div class="row-between">
                <strong>本批新词（已自动入库，${words.length} 个）</strong>
                <div class="row">
                  <button type="button" class="btn btn-sm btn-soft" data-jump-subtab="dictation">去听写巩固</button>
                  <button type="button" class="btn btn-sm btn-primary" data-jump-subtab="article">生成今日短文 →</button>
                </div>
              </div>
              ${words.map((w) => renderWordCard(w)).join("")}
            </div>`
          : `<div class="card empty-state">
              <div style="font-size:28px;margin-bottom:6px;">🌱</div>
              <div>选好主题后点击「生成今日新词」，AI 会根据你的实时水平与易错点量身出词。</div>
            </div>`
      }
    `;
  }

  /* ---------------- 2. REVIEW SUB-TAB ---------------- */
  function buildReviewQueue(forceAll) {
    const due = EL.Store.getDueWords();
    if (!forceAll) {
      reviewIsFreePractice = false;
      reviewQueue = due.map((w) => w.key);
    } else {
      reviewIsFreePractice = true;
      reviewQueue = EL.Store.getAllWords()
        .filter((w) => w.status !== "mastered")
        .slice(0, 15)
        .map((w) => w.key);
      if (!reviewQueue.length) {
        reviewQueue = EL.Store.getAllWords().slice(0, 15).map((w) => w.key);
      }
    }
    reviewIndex = 0;
    prepareLocalQuestion();
  }

  function prepareLocalQuestion() {
    reviewMode = "local";
    reviewAnswered = null;
    reviewQuestion = null;
    const key = reviewQueue[reviewIndex];
    const word = key ? EL.Store.getWord(key) : null;
    if (!word) return;

    const allWords = EL.Store.getAllWords().filter((w) => w.key !== word.key && w.meaning);
    const hasExampleBlank =
      word.example && new RegExp(`\\b${word.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(word.example);

    const poolTypes = ["recall"];
    if (allWords.length >= 3) poolTypes.push("choice");
    if (hasExampleBlank && allWords.length >= 3) poolTypes.push("cloze");

    const picked = poolTypes[reviewIndex % poolTypes.length];

    if (picked === "choice") {
      const distractors = allWords
        .slice()
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
        .map((d) => ({ key: d.key, label: d.meaning }));
      const options = distractors.concat([{ key: word.key, label: word.meaning }]).sort(() => Math.random() - 0.5);
      reviewQuestion = { type: "choice", word, options };
    } else if (picked === "cloze") {
      const regex = new RegExp(`\\b${word.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      const sentenceWithBlank = word.example.replace(regex, "_____");
      const distractors = allWords
        .slice()
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
        .map((d) => d.word);
      const options = distractors.concat([word.word]).sort(() => Math.random() - 0.5);
      reviewQuestion = {
        type: "cloze",
        word,
        sentenceWithBlank,
        options,
        answer: word.word,
        explanationZh: word.exampleZh || word.meaning
      };
    } else {
      reviewQuestion = { type: "recall", word, revealed: false };
    }
  }

  function renderReview() {
    const allCount = EL.Store.getAllWords().length;
    const dueCount = EL.Store.getDueWords().length;

    if (!allCount) {
      return `
        <div class="card empty-state">
          <div style="font-size:28px;margin-bottom:6px;">🗂️</div>
          <div>词库还是空的，先去「学新词」生成或去首页「加载示例数据」吧。</div>
          <button type="button" class="btn btn-primary" style="margin-top:12px;" data-jump-subtab="learn">去学新词</button>
        </div>
      `;
    }

    if (!reviewQueue.length || reviewIndex >= reviewQueue.length) {
      const doneTitle = dueCount === 0 && !reviewQueue.length ? "🎉 今日到期复习已清零！" : "🎉 本轮复习已完成！";
      return `
        <div class="card empty-state">
          <div style="font-size:32px;margin-bottom:8px;">🎉</div>
          <h3 style="margin:0 0 6px;">${doneTitle}</h3>
          <p class="hint">当前到期复习词：${dueCount} 个 · 词库总计：${allCount} 个</p>
          <div class="row" style="justify-content:center;margin-top:12px;">
            <button type="button" class="btn btn-soft" id="btn-review-all">自由抽查全部单词（0 Token）</button>
            <button type="button" class="btn btn-primary" data-jump-subtab="dictation">去听写单词 →</button>
          </div>
        </div>
      `;
    }

    if (!reviewQuestion && reviewIndex < reviewQueue.length) {
      prepareLocalQuestion();
    }
    const q = reviewQuestion;
    const w = q && q.word;
    if (!q || !w) {
      return `
        <div class="card empty-state">
          <div style="font-size:32px;margin-bottom:8px;">🎉</div>
          <h3 style="margin:0 0 6px;">本轮复习已结束</h3>
          <p class="hint">当前到期复习词：${dueCount} 个 · 词库总计：${allCount} 个</p>
          <div class="row" style="justify-content:center;margin-top:12px;">
            <button type="button" class="btn btn-soft" id="btn-review-all">自由抽查全部单词（0 Token）</button>
          </div>
        </div>
      `;
    }

    const progressPct = Math.round(((reviewIndex + 1) / reviewQueue.length) * 100);
    const reviewModeBadge =
      reviewMode === "ai"
        ? "✨ AI 全新语境考题"
        : reviewIsFreePractice
          ? "⚡ 自由加练（0 Token）"
          : "⚡ 到期复习（0 Token）";

    return `
      <div class="card">
        <div class="row-between" style="margin-bottom:8px;">
          <span class="tag">${reviewModeBadge}</span>
          <span class="hint">进度 ${reviewIndex + 1} / ${reviewQueue.length}</span>
        </div>
        <div class="progress-track" style="margin-bottom:16px;">
          <div class="progress-fill" style="width:${progressPct}%"></div>
        </div>

        ${
          q.type === "recall"
            ? `<div class="stack" style="text-align:center;padding:10px 0;">
                <div class="word-term" style="font-size:28px;">${EL.escapeHtml(w.word)}</div>
                <div class="row" style="justify-content:center;">
                  ${renderAudioButtons(w.word)}
                </div>
                <div class="word-ipa">US ${EL.escapeHtml(w.usIpa || "-")} · UK ${EL.escapeHtml(w.ukIpa || "-")}</div>
                ${
                  q.revealed
                    ? `<div class="example-box" style="text-align:left;margin-top:8px;">
                        <div><strong>${EL.escapeHtml(w.pos)}</strong> ${EL.escapeHtml(w.meaning)}</div>
                        ${w.example ? `<div style="margin-top:6px;">${EL.escapeHtml(w.example)}</div>` : ""}
                        ${w.exampleZh ? `<div class="hint">${EL.escapeHtml(w.exampleZh)}</div>` : ""}
                        ${w.tip ? `<div class="hint" style="margin-top:4px;">💡 ${EL.escapeHtml(w.tip)}</div>` : ""}
                      </div>
                      <div class="row" style="justify-content:center;margin-top:8px;">
                        <button type="button" class="btn btn-danger btn-sm" data-recall-grade="again">忘记了</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-recall-grade="hard">有点模糊</button>
                        <button type="button" class="btn btn-primary btn-sm" data-recall-grade="good">记得</button>
                        <button type="button" class="btn btn-success btn-sm" data-recall-grade="easy">秒答</button>
                      </div>`
                    : `<div style="margin-top:10px;">
                        <button type="button" class="btn btn-primary" id="btn-reveal-recall">显示释义与例句</button>
                      </div>`
                }
              </div>`
            : `<div class="stack">
                ${
                  q.type === "choice"
                    ? `<div class="row-between">
                        <div>
                          <div class="hint">请选择该单词的准确释义</div>
                          <div class="word-term" style="font-size:26px;">${EL.escapeHtml(w.word)}</div>
                        </div>
                        ${renderAudioButtons(w.word)}
                      </div>`
                    : `<div>
                        <div class="hint" style="margin-bottom:6px;">根据语境选词填空${reviewMode === "ai" ? "（AI 新造语境）" : ""}</div>
                        <div class="example-box" style="font-size:16px;font-weight:600;">${EL.escapeHtml(q.sentenceWithBlank)}</div>
                      </div>`
                }

                <div class="quiz-options">
                  ${q.options
                    .map((opt, idx) => {
                      const val = typeof opt === "string" ? opt : opt.key;
                      const text = typeof opt === "string" ? opt : opt.label;
                      const targetVal = q.type === "choice" ? w.key : q.answer;
                      let cls = "quiz-opt";
                      if (reviewAnswered) {
                        if (val.toLowerCase() === targetVal.toLowerCase()) cls += " is-correct";
                        else if (reviewAnswered.chosen === val) cls += " is-wrong";
                      }
                      return `<button type="button" class="${cls}" data-quiz-opt="${EL.escapeHtml(val)}" ${reviewAnswered ? "disabled" : ""}>${idx + 1}. ${EL.escapeHtml(text)}</button>`;
                    })
                    .join("")}
                </div>
              </div>`
        }

        ${
          reviewAnswered
            ? `<div class="example-box" style="margin-top:14px;">
                <div class="row-between">
                  <strong>${reviewAnswered.correct ? "✅ 回答正确" : "❌ 记错了，已自动降低难度并安排巩固"}</strong>
                  <span class="tag">${EL.escapeHtml(reviewAnswered.result.nextReviewText)} · 词汇分 ${reviewAnswered.result.scoreDelta >= 0 ? "+" : ""}${reviewAnswered.result.scoreDelta}</span>
                </div>
                ${q.explanationZh ? `<div class="hint" style="margin-top:4px;">${EL.escapeHtml(q.explanationZh)}</div>` : ""}
                <div class="row-between" style="margin-top:10px;">
                  <button type="button" class="btn btn-sm btn-soft" data-send-sentence="${EL.escapeHtml(w.key)}">💬 去造句练这个词</button>
                  <button type="button" class="btn btn-sm btn-primary" id="btn-review-next">下一题 →</button>
                </div>
              </div>`
            : `<div class="row-between" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">
                <button type="button" class="btn btn-sm btn-soft" id="btn-ai-quiz" ${isLoadingQuiz ? "disabled" : ""}>
                  ${isLoadingQuiz ? '<span class="spinner"></span> AI 出新题...' : "✨ AI 换全新语境考我"}
                </button>
                <button type="button" class="btn btn-sm btn-ghost" id="btn-review-skip">跳过此词</button>
              </div>`
        }
      </div>
    `;
  }

  /* ---------------- 3. DICTATION SUB-TAB ---------------- */
  function buildDictationQueue() {
    const todayWords = EL.Store.getTodayWords();
    const weakWords = EL.Store.getWeakWords(20);
    const dueWords = EL.Store.getDueWords();
    const allWords = EL.Store.getAllWords();

    let picked = [];
    if (dictPool === "today") picked = todayWords;
    else if (dictPool === "weak") picked = weakWords;
    else if (dictPool === "due") picked = dueWords;
    else picked = allWords;

    dictQueue = picked.map((w) => w.key);
    dictIndex = 0;
    dictHintVisible = false;
    dictSubmitted = null;
  }

  function bindDictationKeys() {
    cleanupDictationKeys();
    dictKeyHandler = (e) => {
      if (activeSubTab !== "dictation") return;
      const modalOpen = !document.getElementById("modal-root").hidden;
      if (modalOpen) return;
      if ((e.key === "r" || e.key === "R") && document.activeElement && document.activeElement.id !== "dict-input") {
        e.preventDefault();
        const w = EL.Store.getWord(dictQueue[dictIndex]);
        if (w) EL.Speech.speakWord(w.word);
      } else if (
        e.key === "Enter" &&
        dictSubmitted &&
        document.activeElement &&
        document.activeElement.id !== "dict-input" &&
        document.activeElement.id !== "btn-dict-next"
      ) {
        e.preventDefault();
        dictIndex += 1;
        dictHintVisible = false;
        dictSubmitted = null;
        renderCurrent();
        const nextW = EL.Store.getWord(dictQueue[dictIndex]);
        if (nextW) EL.Speech.speakWord(nextW.word);
      }
    };
    document.addEventListener("keydown", dictKeyHandler);
  }

  function renderDictation() {
    const allCount = EL.Store.getAllWords().length;
    if (!allCount) {
      return `
        <div class="card empty-state">
          <div style="font-size:28px;margin-bottom:6px;">🎧</div>
          <div>词库为空，先去学新词或加载示例数据后再来听写。</div>
        </div>
      `;
    }

    const curWord = dictQueue[dictIndex] ? EL.Store.getWord(dictQueue[dictIndex]) : null;
    const settings = EL.Store.getState().settings;

    return `
      <div class="card">
        <div class="row-between" style="margin-bottom:12px;">
          <div class="chip-list">
            <button type="button" class="chip ${dictPool === "today" ? "is-selected" : ""}" data-dict-pool="today">今日词</button>
            <button type="button" class="chip ${dictPool === "weak" ? "is-selected" : ""}" data-dict-pool="weak">易错词</button>
            <button type="button" class="chip ${dictPool === "due" ? "is-selected" : ""}" data-dict-pool="due">待复习</button>
            <button type="button" class="chip ${dictPool === "all" ? "is-selected" : ""}" data-dict-pool="all">全部</button>
          </div>
          <div class="row">
            <button type="button" class="btn btn-sm btn-ghost" id="dict-accent-toggle">
              ${settings.accent === "en-GB" ? "🇬🇧 英音" : "🇺🇸 美音"}
            </button>
          </div>
        </div>

        ${
          !dictQueue.length
            ? `<div class="empty-state">
                <div style="font-size:30px;margin-bottom:6px;">🎧</div>
                <div>${
                  dictPool === "weak"
                    ? "暂无易错词记录 🎉"
                    : dictPool === "due"
                      ? "当前暂无到期复习词 🎉"
                      : dictPool === "today"
                        ? "今日还没有新学或答错的词"
                        : "当前词库为空"
                }</div>
                ${
                  dictPool !== "all"
                    ? `<button type="button" class="btn btn-soft" style="margin-top:12px;" data-dict-pool="all">切换到全部单词听写</button>`
                    : ""
                }
              </div>`
            : !curWord
              ? `<div class="empty-state">
                  <div style="font-size:30px;margin-bottom:6px;">🎧</div>
                  <div>这一组听写已全部完成！</div>
                  <button type="button" class="btn btn-primary" style="margin-top:12px;" id="btn-dict-restart">再听写一轮</button>
                </div>`
              : `<div class="dictation-box">
                <div class="hint" style="margin-bottom:10px;">听写第 ${dictIndex + 1} / ${dictQueue.length} 词（桌面端按 R 重播）</div>
                <div class="row" style="justify-content:center;margin-bottom:14px;">
                  <button type="button" class="btn btn-primary" id="btn-dict-play">🔊 播放发音</button>
                  <button type="button" class="btn btn-ghost" id="btn-dict-hint">
                    ${dictHintVisible ? "隐藏提示" : "看中文与词性提示"}
                  </button>
                </div>

                ${
                  dictHintVisible
                    ? `<div class="tag" style="margin-bottom:12px;">${EL.escapeHtml(curWord.pos)} · ${EL.escapeHtml(curWord.meaning)}</div>`
                    : ""
                }

                <form id="dict-form" class="stack" style="align-items:center;">
                  <input
                    id="dict-input"
                    class="input dictation-input"
                    type="text"
                    placeholder="听音输入完整英文单词..."
                    value="${dictSubmitted ? EL.escapeHtml(dictSubmitted.typed) : ""}"
                    ${dictSubmitted ? "readonly" : ""}
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="off"
                    spellcheck="false"
                  />
                  ${
                    !dictSubmitted
                      ? `<button type="submit" class="btn btn-success" style="min-width:180px;">提交核对 (Enter)</button>`
                      : ""
                  }
                </form>

                ${
                  dictSubmitted
                    ? `<div class="stack" style="margin-top:16px;text-align:left;">
                        <div style="text-align:center;">
                          <div style="margin-bottom:6px;font-weight:700;">
                            ${dictSubmitted.diff.exact ? "✅ 拼写完全正确！" : "❌ 拼写有误，已自动标红差异并计入易错本"}
                          </div>
                          <div class="diff-wrap">${dictSubmitted.diff.html}</div>
                          <div class="hint" style="margin-top:6px;">
                            正确拼写：<strong>${EL.escapeHtml(curWord.word)}</strong> · ${EL.escapeHtml(dictSubmitted.result.nextReviewText)} · 词汇分 ${dictSubmitted.result.scoreDelta >= 0 ? "+" : ""}${dictSubmitted.result.scoreDelta}
                          </div>
                        </div>
                        ${renderWordCard(curWord)}
                        <div style="text-align:center;">
                          <button type="button" class="btn btn-primary" id="btn-dict-next">下一词 →</button>
                        </div>
                      </div>`
                    : ""
                }
              </div>`
        }
      </div>
    `;
  }

  /* ---------------- 4. ARTICLE SUB-TAB ---------------- */
  function ensureArticleWordSelection() {
    if (selectedArticleWords.length) return;
    const today = EL.Store.getTodayWords();
    const weak = EL.Store.getWeakWords(4);
    const pool = [];
    const seen = new Set();
    today.concat(weak).forEach((w) => {
      if (!seen.has(w.key) && pool.length < 8) {
        seen.add(w.key);
        pool.push(w.word);
      }
    });
    if (!pool.length) {
      EL.Store.getAllWords()
        .slice(0, 6)
        .forEach((w) => pool.push(w.word));
    }
    selectedArticleWords = pool;
  }

  function buildInflectionBranches(lower) {
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const branches = [`${esc(lower)}(?:s|es|ed|d|ing|er|est|ly)?`];
    if (lower.length >= 3 && lower.endsWith("e") && !lower.endsWith("ee")) {
      branches.push(`${esc(lower.slice(0, -1))}(?:ing|ed|er|est)`);
    }
    if (lower.length >= 3 && /[bcdfghjklmnpqrstvwxyz]y$/.test(lower)) {
      branches.push(`${esc(lower.slice(0, -1))}(?:ies|ied|ier|iest|ily)`);
    }
    if (
      lower.length >= 3 &&
      /^[a-z]*[bcdfghjklmnpqrstvwxyz][aeiou][bcdfghjklmnpqrstvz]$/.test(lower)
    ) {
      branches.push(`${esc(lower + lower.slice(-1))}(?:ed|ing|er|est)`);
    }
    return branches;
  }

  function highlightArticleContent(content, targetWords) {
    const text = String(content || "");
    const dedupMap = new Map();
    (targetWords || []).forEach((w) => {
      const clean = String(w || "").trim();
      if (clean && !dedupMap.has(clean.toLowerCase())) {
        dedupMap.set(clean.toLowerCase(), clean);
      }
    });
    const sortedTargets = Array.from(dedupMap.values()).sort((a, b) => b.length - a.length);
    if (!sortedTargets.length) return EL.escapeHtml(text);

    const matchers = [];
    const allPatterns = [];
    sortedTargets.forEach((w) => {
      const lower = w.toLowerCase();
      const branches = buildInflectionBranches(lower);
      allPatterns.push(...branches);
      matchers.push({
        word: w,
        lower,
        re: new RegExp(`^(?:${branches.join("|")})$`, "i")
      });
    });

    const regex = new RegExp(`\\b(${allPatterns.join("|")})\\b`, "gi");
    let out = "";
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        out += EL.escapeHtml(text.slice(lastIndex, match.index));
      }
      const matchedText = match[0];
      const lowerMatched = matchedText.toLowerCase();
      let canonical = dedupMap.get(lowerMatched);
      if (!canonical) {
        const hit = matchers.find((m) => m.re.test(matchedText));
        if (hit) canonical = hit.word;
      }
      out += `<button type="button" class="target-word-hl" data-article-word="${EL.escapeHtml(canonical || matchedText)}">${EL.escapeHtml(matchedText)}</button>`;
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < text.length) {
      out += EL.escapeHtml(text.slice(lastIndex));
    }
    return out;
  }

  function renderArticle() {
    ensureArticleWordSelection();
    const articles = EL.Store.getState().articles || [];
    const current = articles.find((a) => a.id === activeArticleId) || articles[0] || null;
    if (current && !activeArticleId) activeArticleId = current.id;

    return `
      <div class="card">
        <div class="card-title">
          <span>📰 今日单词生成阅读短文</span>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-pick-art-words">调整选词 (${selectedArticleWords.length})</button>
        </div>

        <div class="stack">
          <div class="chip-list">
            ${
              selectedArticleWords.length
                ? selectedArticleWords
                    .map(
                      (w) => `<span class="tag">${EL.escapeHtml(w)} <button type="button" style="border:0;background:none;padding:0 2px;font-weight:800;" data-remove-art-word="${EL.escapeHtml(w)}" aria-label="移除">×</button></span>`
                    )
                    .join("")
                : `<span class="hint">暂无可用单词，请先去「学新词」或「加载示例数据」。</span>`
            }
          </div>

          <div class="row-between">
            <div class="chip-list">
              ${ARTICLE_STYLES.map(
                (st) => `<button type="button" class="chip ${articleStyle === st ? "is-selected" : ""}" data-art-style="${EL.escapeHtml(st)}">${EL.escapeHtml(st)}</button>`
              ).join("")}
            </div>

            <button type="button" class="btn btn-primary" id="btn-gen-article" ${isGeneratingArticle || !selectedArticleWords.length ? "disabled" : ""}>
              ${isGeneratingArticle ? '<span class="spinner"></span> 正在创作短文...' : "✨ 生成语境短文"}
            </button>
          </div>
        </div>
      </div>

      ${
        current
          ? `<div class="card">
              <div class="row-between" style="margin-bottom:10px;">
                <div>
                  <h3 style="margin:0;">${EL.escapeHtml(current.title || "Daily Reading")}</h3>
                  <span class="hint">${EL.escapeHtml(current.style || "短文")} · ${EL.escapeHtml(current.date || "")} · 点击黄色高亮单词查词</span>
                </div>
                <div class="row">
                  <button type="button" class="btn btn-sm btn-soft" id="btn-read-article">
                    ${isReadingArticle ? "⏹ 停止朗读" : "🔊 朗读全文"}
                  </button>
                  <button type="button" class="btn btn-sm btn-ghost" id="btn-toggle-trans">
                    ${showTranslation ? "隐藏译文" : "查看译文"}
                  </button>
                </div>
              </div>

              <div class="article-body">${highlightArticleContent(current.content, current.targetWords || selectedArticleWords)}</div>

              ${
                showTranslation && current.translation
                  ? `<div class="example-box" style="margin-top:14px;white-space:pre-wrap;">${EL.escapeHtml(current.translation)}</div>`
                  : ""
              }

              <div class="row-between" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">
                <span class="hint">读完顺手应用一下，彻底记住这些词！</span>
                <button type="button" class="btn btn-primary btn-sm" id="btn-art-to-sentence">💬 用这些词去造句实战 →</button>
              </div>
            </div>`
          : ""
      }

      ${
        articles.length > 1
          ? `<div class="card">
              <div class="card-title"><span>📚 已缓存短文（回看零 Token）</span></div>
              <div class="stack">
                ${articles
                  .map(
                    (a) => `<div class="row-between" style="padding:6px 0;border-bottom:1px solid var(--border);">
                      <button type="button" class="btn btn-sm btn-ghost" data-select-article="${EL.escapeHtml(a.id)}">
                        ${a.id === (current && current.id) ? "▶ " : ""}${EL.escapeHtml(a.title)} (${EL.escapeHtml(a.date)})
                      </button>
                      <button type="button" class="btn btn-sm btn-ghost" data-delete-article="${EL.escapeHtml(a.id)}">删除</button>
                    </div>`
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }
    `;
  }

  /* ---------------- 5. WORDBOOK SUB-TAB ---------------- */
  function getFilteredWordbook() {
    const today = EL.todayStr();
    const all = EL.Store.getAllWords();
    const query = wbSearch.trim().toLowerCase();

    const filtered = all.filter((w) => {
      if (wbFilter === "today" && w.learnedDate !== today && (!w.stats || w.stats.lastWrongDate !== today)) return false;
      if (wbFilter === "weak" && (!w.stats || ((w.stats.wrong || 0) === 0 && (w.stats.dictationWrong || 0) === 0))) return false;
      if (wbFilter === "learning" && w.status === "mastered") return false;
      if (wbFilter === "mastered" && w.status !== "mastered") return false;
      if (query) {
        return (
          w.word.toLowerCase().includes(query) ||
          (w.meaning && w.meaning.toLowerCase().includes(query)) ||
          (w.topic && w.topic.toLowerCase().includes(query))
        );
      }
      return true;
    });
    return { filtered, total: all.length };
  }

  function renderWordbookListHtml(filtered) {
    if (!filtered.length) return `<div class="card empty-state">没有匹配的单词记录。</div>`;
    return filtered
      .map((w) => {
        const wrongs = (w.stats && (w.stats.wrong || 0)) || 0;
        const reps = (w.srs && w.srs.reps) || 0;
        return `
          <div class="card" style="padding:12px 14px;">
            <div class="row-between">
              <div>
                <strong style="font-size:17px;">${EL.escapeHtml(w.word)}</strong>
                <span class="hint">${EL.escapeHtml(w.pos)} ${EL.escapeHtml(w.meaning)}</span>
              </div>
              ${renderAudioButtons(w.word)}
            </div>
            <div class="row-between" style="margin-top:8px;">
              <div class="row">
                <span class="cefr-badge">${EL.escapeHtml(w.cefr || "B1")}</span>
                <span class="tag">${w.status === "mastered" ? "已掌握" : `巩固 ${reps} 次`}</span>
                ${wrongs > 0 ? `<span class="tag tag-danger">错 ${wrongs} 次</span>` : ""}
              </div>
              <div class="row">
                <button type="button" class="btn btn-sm btn-soft" data-send-sentence="${EL.escapeHtml(w.key)}">💬 造句练它</button>
                <button type="button" class="btn btn-sm btn-ghost" data-del-word="${EL.escapeHtml(w.key)}">删除</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderWordbook() {
    const { filtered, total } = getFilteredWordbook();

    return `
      <div class="card">
        <div class="stack">
          <div class="row-between">
            <input id="wb-search" class="input" type="search" placeholder="搜索英文单词、中文释义或主题..." value="${EL.escapeHtml(wbSearch)}" style="flex:1;min-width:200px;" />
            <span class="hint" id="wb-count">共 ${filtered.length} / ${total} 词</span>
          </div>
          <div class="chip-list">
            <button type="button" class="chip ${wbFilter === "all" ? "is-selected" : ""}" data-wb-filter="all">全部</button>
            <button type="button" class="chip ${wbFilter === "today" ? "is-selected" : ""}" data-wb-filter="today">今日词</button>
            <button type="button" class="chip ${wbFilter === "weak" ? "is-selected" : ""}" data-wb-filter="weak">易错词</button>
            <button type="button" class="chip ${wbFilter === "learning" ? "is-selected" : ""}" data-wb-filter="learning">学习中</button>
            <button type="button" class="chip ${wbFilter === "mastered" ? "is-selected" : ""}" data-wb-filter="mastered">已掌握</button>
          </div>
        </div>
      </div>

      <div id="wb-list" class="stack" style="margin-top:12px;">
        ${renderWordbookListHtml(filtered)}
      </div>
    `;
  }

  /* ---------------- RENDER & EVENTS ---------------- */
  function renderCurrent() {
    if (!rootEl) return;
    syncQueuesWithStore();
    if (activeSubTab !== "dictation") cleanupDictationKeys();

    const subTabs = [
      { id: "learn", label: "✨ 学新词" },
      { id: "review", label: "🧠 智能复习" },
      { id: "dictation", label: "🎧 听写" },
      { id: "article", label: "📰 今日短文" },
      { id: "wordbook", label: "📖 词库" }
    ];

    let bodyHtml = "";
    if (activeSubTab === "learn") bodyHtml = renderLearn();
    else if (activeSubTab === "review") bodyHtml = renderReview();
    else if (activeSubTab === "dictation") bodyHtml = renderDictation();
    else if (activeSubTab === "article") bodyHtml = renderArticle();
    else bodyHtml = renderWordbook();

    rootEl.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">单词与语境短文</h1>
          <p class="page-sub">AI 动态出词 + 本地零 Token 复习听写 + 今日词生成阅读</p>
        </div>
      </div>

      <div class="subtabs" role="tablist">
        ${subTabs
          .map(
            (t) => `<button type="button" class="subtab-btn ${activeSubTab === t.id ? "is-active" : ""}" data-subtab="${t.id}" role="tab">${t.label}</button>`
          )
          .join("")}
      </div>

      <div id="vocab-sub-body">${bodyHtml}</div>
    `;

    bindEvents();
  }

  function openArticleWordPicker() {
    const all = EL.Store.getAllWords();
    const chosen = new Set(selectedArticleWords.map((w) => w.toLowerCase()));
    const html = `
      <div class="stack">
        <div class="row-between">
          <h3 style="margin:0;">选择生成短文的目标词</h3>
          <button type="button" class="btn btn-sm btn-ghost" id="modal-close-btn">关闭</button>
        </div>
        <div class="hint">建议选 4–8 个今天刚学或易错的词。</div>
        <div class="chip-list" style="max-height:50vh;overflow-y:auto;">
          ${all
            .map(
              (w) => `<button type="button" class="chip ${chosen.has(w.key) ? "is-selected" : ""}" data-modal-pick-word="${EL.escapeHtml(w.word)}">${EL.escapeHtml(w.word)} (${EL.escapeHtml(w.meaning)})</button>`
            )
            .join("")}
        </div>
        <button type="button" class="btn btn-primary" id="modal-confirm-art-words">确认选择</button>
      </div>
    `;
    EL.App.openModal(html);

    const modalRoot = document.getElementById("modal-root");
    modalRoot.querySelectorAll("[data-modal-pick-word]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = btn.getAttribute("data-modal-pick-word");
        if (chosen.has(w.toLowerCase())) {
          chosen.delete(w.toLowerCase());
          btn.classList.remove("is-selected");
        } else {
          chosen.add(w.toLowerCase());
          btn.classList.add("is-selected");
        }
      });
    });
    modalRoot.querySelector("#modal-close-btn").addEventListener("click", () => EL.App.closeModal());
    modalRoot.querySelector("#modal-confirm-art-words").addEventListener("click", () => {
      selectedArticleWords = all.filter((w) => chosen.has(w.key)).map((w) => w.word);
      EL.App.closeModal();
      renderCurrent();
    });
  }

  function openArticleWordPopup(term) {
    const wordObj = EL.Store.getWord(term);
    if (!wordObj) {
      EL.App.openModal(`
        <div class="stack">
          <div class="row-between">
            <h3 style="margin:0;">${EL.escapeHtml(term)}</h3>
            <button type="button" class="btn btn-sm btn-ghost" id="modal-term-close">关闭</button>
          </div>
          ${renderAudioButtons(term)}
          <div class="hint">该词暂未单独收录在词库中。</div>
        </div>
      `);
      const mrUnknown = document.getElementById("modal-root");
      mrUnknown.querySelector("#modal-term-close").addEventListener("click", () => EL.App.closeModal());
      bindCommonWordActions(mrUnknown);
    } else {
      EL.App.openModal(`
        <div class="stack">
          <div class="row-between">
            <h3 style="margin:0;">单词详情</h3>
            <button type="button" class="btn btn-sm btn-ghost" id="modal-word-close">关闭</button>
          </div>
          ${renderWordCard(wordObj, { showActions: true })}
        </div>
      `);
      const mr = document.getElementById("modal-root");
      mr.querySelector("#modal-word-close").addEventListener("click", () => EL.App.closeModal());
      bindCommonWordActions(mr);
    }
    EL.Speech.speakWord(term);
  }

  function bindCommonWordActions(scope) {
    scope.querySelectorAll("[data-speak-word]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = btn.getAttribute("data-speak-word");
        const acc = btn.getAttribute("data-accent");
        const clear = markPlayingBtn(btn);
        EL.Speech.speakWord(w, acc, clear);
      });
    });

    scope.querySelectorAll("[data-speak-text]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const clear = markPlayingBtn(btn);
        EL.Speech.speakText(btn.getAttribute("data-speak-text"), null, clear);
      });
    });

    scope.querySelectorAll("[data-toggle-mastered]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const key = btn.getAttribute("data-toggle-mastered");
        const w = EL.Store.getWord(key);
        if (!w) return;
        w.status = w.status === "mastered" ? "learning" : "mastered";
        w.updatedAt = Date.now();
        await EL.Store.save();
        EL.App.toast(w.status === "mastered" ? "已标记掌握（跳过后续复习）" : "已恢复到学习队列", "success");
        EL.App.closeModal();
        renderCurrent();
      });
    });

    scope.querySelectorAll("[data-send-sentence]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-send-sentence");
        EL.App.closeModal();
        EL.Sentence.launchWithWords([key]);
      });
    });
  }

  function bindEvents() {
    if (!rootEl) return;
    bindCommonWordActions(rootEl);

    rootEl.querySelectorAll("[data-subtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.getAttribute("data-subtab");
        EL.Vocab.openSubTab(tab);
      });
    });

    rootEl.querySelectorAll("[data-jump-subtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        EL.Vocab.openSubTab(btn.getAttribute("data-jump-subtab"));
      });
    });

    // Learn handlers
    rootEl.querySelectorAll("[data-topic]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedTopic = btn.getAttribute("data-topic");
        customTopic = "";
        renderCurrent();
      });
    });

    const customTopicInput = rootEl.querySelector("#custom-topic-input");
    if (customTopicInput) {
      customTopicInput.addEventListener("input", (e) => {
        customTopic = e.target.value;
      });
    }

    const batchSelect = rootEl.querySelector("#batch-count-select");
    if (batchSelect) {
      batchSelect.addEventListener("change", async (e) => {
        batchCount = Number(e.target.value) || 6;
        await EL.Store.updateSettings({ dailyNewGoal: batchCount });
      });
    }

    const genWordsBtn = rootEl.querySelector("#btn-gen-words");
    if (genWordsBtn) {
      genWordsBtn.addEventListener("click", async () => {
        if (isGeneratingWords) return;
        isGeneratingWords = true;
        renderCurrent();
        try {
          const topic = (customTopic || "").trim() || selectedTopic;
          const generated = await EL.LLM.generateWords({ topic, count: batchCount });
          const savedKeys = [];
          for (const item of generated) {
            const rec = await EL.Store.upsertWord(
              Object.assign({}, item, { topic, status: "learning" }),
              { deferSave: true }
            );
            if (rec) savedKeys.push(rec.key);
          }
          await EL.Store.save();
          lastGeneratedKeys = savedKeys;
          selectedArticleWords = []; // Refresh default article pool with today's new words
          EL.App.updateChrome();
          EL.App.toast(`已生成并保存 ${savedKeys.length} 个新词`, "success");
        } catch (err) {
          EL.App.toast(err.message || "生成失败", "danger");
        } finally {
          isGeneratingWords = false;
          renderCurrent();
        }
      });
    }

    // Review handlers
    const revealBtn = rootEl.querySelector("#btn-reveal-recall");
    if (revealBtn) {
      revealBtn.addEventListener("click", () => {
        if (reviewQuestion) reviewQuestion.revealed = true;
        renderCurrent();
      });
    }

    rootEl.querySelectorAll("[data-recall-grade]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const outcome = btn.getAttribute("data-recall-grade");
        const w = reviewQuestion && reviewQuestion.word;
        if (!w) return;
        const result = await EL.Adaptive.recordVocabResult(w.key, outcome);
        EL.App.updateChrome();
        EL.App.toast(`${result.nextReviewText}（词汇分 ${result.scoreDelta >= 0 ? "+" : ""}${result.scoreDelta}）`, outcome === "again" ? "warn" : "success");
        reviewIndex += 1;
        prepareLocalQuestion();
        renderCurrent();
      });
    });

    rootEl.querySelectorAll("[data-quiz-opt]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (reviewAnswered || !reviewQuestion) return;
        const chosen = btn.getAttribute("data-quiz-opt");
        const w = reviewQuestion.word;
        const target = reviewQuestion.type === "choice" ? w.key : reviewQuestion.answer;
        const correct = chosen.toLowerCase() === String(target).toLowerCase();
        const result = await EL.Adaptive.recordVocabResult(w.key, correct ? "good" : "again");
        reviewAnswered = { correct, result, chosen };
        EL.App.updateChrome();
        renderCurrent();
      });
    });

    const reviewNextBtn = rootEl.querySelector("#btn-review-next");
    if (reviewNextBtn) {
      reviewNextBtn.addEventListener("click", () => {
        reviewIndex += 1;
        prepareLocalQuestion();
        renderCurrent();
      });
    }

    const reviewSkipBtn = rootEl.querySelector("#btn-review-skip");
    if (reviewSkipBtn) {
      reviewSkipBtn.addEventListener("click", () => {
        reviewIndex += 1;
        prepareLocalQuestion();
        renderCurrent();
      });
    }

    const reviewAllBtn = rootEl.querySelector("#btn-review-all");
    if (reviewAllBtn) {
      reviewAllBtn.addEventListener("click", () => {
        buildReviewQueue(true);
        renderCurrent();
      });
    }

    const aiQuizBtn = rootEl.querySelector("#btn-ai-quiz");
    if (aiQuizBtn) {
      aiQuizBtn.addEventListener("click", async () => {
        if (isLoadingQuiz || !reviewQuestion) return;
        isLoadingQuiz = true;
        renderCurrent();
        try {
          const w = reviewQuestion.word;
          const aiQuiz = await EL.LLM.generateContextQuiz({ wordObj: w });
          reviewMode = "ai";
          reviewAnswered = null;
          reviewQuestion = {
            type: "cloze",
            word: w,
            sentenceWithBlank: aiQuiz.sentenceWithBlank,
            options: aiQuiz.options,
            answer: aiQuiz.answer,
            explanationZh: aiQuiz.explanationZh || ""
          };
        } catch (err) {
          EL.App.toast(err.message || "AI 出题失败", "danger");
        } finally {
          isLoadingQuiz = false;
          renderCurrent();
        }
      });
    }

    // Dictation handlers
    rootEl.querySelectorAll("[data-dict-pool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        dictPool = btn.getAttribute("data-dict-pool");
        buildDictationQueue();
        renderCurrent();
      });
    });

    const dictAccentBtn = rootEl.querySelector("#dict-accent-toggle");
    if (dictAccentBtn) {
      dictAccentBtn.addEventListener("click", async () => {
        const cur = EL.Store.getState().settings.accent;
        await EL.Store.updateSettings({ accent: cur === "en-GB" ? "en-US" : "en-GB" });
        EL.App.updateChrome();
        renderCurrent();
      });
    }

    const dictPlayBtn = rootEl.querySelector("#btn-dict-play");
    if (dictPlayBtn) {
      dictPlayBtn.addEventListener("click", () => {
        const w = EL.Store.getWord(dictQueue[dictIndex]);
        if (w) EL.Speech.speakWord(w.word);
      });
    }

    const dictHintBtn = rootEl.querySelector("#btn-dict-hint");
    if (dictHintBtn) {
      dictHintBtn.addEventListener("click", () => {
        dictHintVisible = !dictHintVisible;
        renderCurrent();
      });
    }

    const dictForm = rootEl.querySelector("#dict-form");
    if (dictForm) {
      dictForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (dictSubmitted) return;
        const input = rootEl.querySelector("#dict-input");
        const typed = input ? input.value.trim() : "";
        const w = EL.Store.getWord(dictQueue[dictIndex]);
        if (!w || !typed) {
          EL.App.toast("请先输入听到的单词", "warn");
          return;
        }
        const diff = EL.Adaptive.computeSpellingDiff(typed, w.word);
        const result = await EL.Adaptive.recordVocabResult(w.key, diff.exact ? "good" : "again", {
          isDictation: true,
          typed
        });
        dictSubmitted = { diff, result, typed };
        EL.App.updateChrome();
        renderCurrent();
      });
    }

    const dictNextBtn = rootEl.querySelector("#btn-dict-next");
    if (dictNextBtn) {
      dictNextBtn.addEventListener("click", () => {
        dictIndex += 1;
        dictHintVisible = false;
        dictSubmitted = null;
        renderCurrent();
        const w = EL.Store.getWord(dictQueue[dictIndex]);
        if (w) EL.Speech.speakWord(w.word);
      });
    }

    const dictRestartBtn = rootEl.querySelector("#btn-dict-restart");
    if (dictRestartBtn) {
      dictRestartBtn.addEventListener("click", () => {
        buildDictationQueue();
        renderCurrent();
      });
    }

    if (activeSubTab === "dictation") {
      bindDictationKeys();
      const inputEl = rootEl.querySelector("#dict-input");
      const nextBtnEl = rootEl.querySelector("#btn-dict-next");
      if (inputEl && !dictSubmitted) inputEl.focus();
      else if (nextBtnEl && dictSubmitted) nextBtnEl.focus();
    }

    // Article handlers
    const pickArtBtn = rootEl.querySelector("#btn-pick-art-words");
    if (pickArtBtn) {
      pickArtBtn.addEventListener("click", openArticleWordPicker);
    }

    rootEl.querySelectorAll("[data-remove-art-word]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-remove-art-word");
        selectedArticleWords = selectedArticleWords.filter((w) => w !== target);
        renderCurrent();
      });
    });

    rootEl.querySelectorAll("[data-art-style]").forEach((btn) => {
      btn.addEventListener("click", () => {
        articleStyle = btn.getAttribute("data-art-style");
        renderCurrent();
      });
    });

    const genArtBtn = rootEl.querySelector("#btn-gen-article");
    if (genArtBtn) {
      genArtBtn.addEventListener("click", async () => {
        if (isGeneratingArticle || !selectedArticleWords.length) return;
        isGeneratingArticle = true;
        renderCurrent();
        try {
          const generated = await EL.LLM.generateArticle({
            targetWords: selectedArticleWords,
            style: articleStyle
          });
          const saved = await EL.Store.addArticle({
            title: generated.title || "Today's Reading",
            style: articleStyle,
            targetWords: selectedArticleWords.slice(),
            content: generated.content,
            translation: generated.translation || ""
          });
          activeArticleId = saved.id;
          showTranslation = false;
          EL.App.toast("短文已生成并自动缓存", "success");
        } catch (err) {
          EL.App.toast(err.message || "短文生成失败", "danger");
        } finally {
          isGeneratingArticle = false;
          renderCurrent();
        }
      });
    }

    rootEl.querySelectorAll("[data-article-word]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openArticleWordPopup(btn.getAttribute("data-article-word"));
      });
    });

    const readArtBtn = rootEl.querySelector("#btn-read-article");
    if (readArtBtn) {
      readArtBtn.addEventListener("click", () => {
        if (isReadingArticle) {
          EL.Speech.stop();
          isReadingArticle = false;
          renderCurrent();
          return;
        }
        const articles = EL.Store.getState().articles || [];
        const current = articles.find((a) => a.id === activeArticleId) || articles[0];
        if (!current) return;
        isReadingArticle = true;
        renderCurrent();
        EL.Speech.speakText(current.content, null, () => {
          isReadingArticle = false;
          if (activeSubTab === "article") renderCurrent();
        });
      });
    }

    const transBtn = rootEl.querySelector("#btn-toggle-trans");
    if (transBtn) {
      transBtn.addEventListener("click", () => {
        showTranslation = !showTranslation;
        renderCurrent();
      });
    }

    const artToSentBtn = rootEl.querySelector("#btn-art-to-sentence");
    if (artToSentBtn) {
      artToSentBtn.addEventListener("click", () => {
        const articles = EL.Store.getState().articles || [];
        const current = articles.find((a) => a.id === activeArticleId) || articles[0];
        const words = (current && current.targetWords) || selectedArticleWords;
        EL.Sentence.launchWithWords(words.slice(0, 3));
      });
    }

    rootEl.querySelectorAll("[data-select-article]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeArticleId = btn.getAttribute("data-select-article");
        showTranslation = false;
        EL.Speech.stop();
        isReadingArticle = false;
        renderCurrent();
      });
    });

    rootEl.querySelectorAll("[data-delete-article]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("确定删除这篇已缓存的短文吗？")) return;
        const id = btn.getAttribute("data-delete-article");
        await EL.Store.deleteArticle(id);
        if (activeArticleId === id) activeArticleId = null;
        renderCurrent();
      });
    });

    // Wordbook handlers
    // withCommon=false on first render: bindCommonWordActions(rootEl) above already covers #wb-list.
    const bindWordbookListActions = (withCommon) => {
      const listEl = rootEl.querySelector("#wb-list");
      if (!listEl) return;
      if (withCommon) bindCommonWordActions(listEl);
      listEl.querySelectorAll("[data-del-word]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!window.confirm("确定从词库删除这个单词吗？")) return;
          await EL.Store.deleteWord(btn.getAttribute("data-del-word"));
          EL.App.toast("已从词库删除", "success");
          renderCurrent();
        });
      });
    };

    const wbInput = rootEl.querySelector("#wb-search");
    if (wbInput) {
      wbInput.addEventListener("input", (e) => {
        wbSearch = e.target.value;
        const { filtered, total } = getFilteredWordbook();
        const countEl = rootEl.querySelector("#wb-count");
        const listEl = rootEl.querySelector("#wb-list");
        if (countEl) countEl.textContent = `共 ${filtered.length} / ${total} 词`;
        if (listEl) {
          listEl.innerHTML = renderWordbookListHtml(filtered);
          bindWordbookListActions(true);
        }
      });
    }

    rootEl.querySelectorAll("[data-wb-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wbFilter = btn.getAttribute("data-wb-filter");
        renderCurrent();
      });
    });

    bindWordbookListActions(false);
  }

  EL.Vocab = {
    render(container, initialSubTab) {
      rootEl = container;
      if (initialSubTab) activeSubTab = initialSubTab;
      if (activeSubTab === "review" && !reviewQueue.length) buildReviewQueue(false);
      if (activeSubTab === "dictation" && !dictQueue.length) buildDictationQueue();
      renderCurrent();
    },

    openSubTab(tab) {
      EL.Speech.stop();
      isReadingArticle = false;
      activeSubTab = tab || "learn";
      if (activeSubTab === "review") buildReviewQueue(false);
      if (activeSubTab === "dictation") buildDictationQueue();
      if (activeSubTab === "article") {
        selectedArticleWords = [];
        ensureArticleWordSelection();
      }
      renderCurrent();
    },

    onLeave() {
      cleanupDictationKeys();
      EL.Speech.stop();
      isReadingArticle = false;
    }
  };
})(window);
