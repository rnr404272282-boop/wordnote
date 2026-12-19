(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const ARTICLE_STYLES = ["日常故事", "对话", "工作邮件", "简讯"];
  const SESSION_LS_KEY = "wordnote_active_session_v1";
  const LEARN_GOAL_PRESETS = [15, 20, 30, 50];
  const LEARN_GOAL_MIN = 5;
  const LEARN_GOAL_MAX = 60;
  const LEARN_BATCH_SIZE = 10;
  const ICON_SPEAKER =
    '<svg class="ico-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';

  let rootEl = null;
  let activeSubTab = "learn";

  // Shared flashcard session state (learn & review)
  let lastGeneratedKeys = [];
  let activeSession = null;
  let activeSessionRunId = 0;
  let isLoadingFirstBatch = false;
  let firstBatchError = "";
  let isSettlingSession = false;
  let flashcardKeyHandler = null;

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

  function isLocalApiUrl(url) {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(String(url || ""));
  }

  function clampGoal(raw, fallback) {
    const num = Math.round(Number(raw));
    if (!Number.isFinite(num)) return fallback;
    return Math.min(LEARN_GOAL_MAX, Math.max(LEARN_GOAL_MIN, num));
  }

  function shuffleArray(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function splitBatches(remaining, maxBatch) {
    const total = Math.max(0, Math.round(Number(remaining) || 0));
    if (total <= 0) return [];
    const size = Math.max(2, maxBatch || LEARN_BATCH_SIZE);
    if (total <= size + 2) return [total];
    const batches = [];
    let left = total;
    while (left > size + 2) {
      batches.push(size);
      left -= size;
    }
    if (left > 0) batches.push(left);
    return batches;
  }

  function sanitizeWordForSession(item) {
    if (!item || typeof item !== "object") return null;
    const word = String(item.word || "").trim();
    const meaning = String(item.meaning || "").trim();
    if (!word || !meaning) return null;
    const key = String(item.key || word.toLowerCase()).trim().toLowerCase();
    if (!key) return null;
    return {
      key,
      word,
      pos: String(item.pos || "").trim(),
      meaning,
      usIpa: String(item.usIpa || "").trim(),
      ukIpa: String(item.ukIpa || "").trim(),
      collocations: Array.isArray(item.collocations)
        ? item.collocations.slice(0, 4).map((c) => String(c || "").trim()).filter(Boolean)
        : [],
      example: String(item.example || "").trim(),
      exampleZh: String(item.exampleZh || "").trim(),
      tip: String(item.tip || "").trim(),
      cefr: String(item.cefr || "B1").trim(),
      topic: String(item.topic || "综合日常").trim()
    };
  }

  function loadSavedSession() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(SESSION_LS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      if (parsed.kind !== "learn" && parsed.kind !== "review") return null;
      if (!Array.isArray(parsed.words) || !Array.isArray(parsed.queue)) return null;
      const words = parsed.words.map(sanitizeWordForSession).filter(Boolean);
      const validKeys = new Set(words.map((w) => w.key));
      const queue = parsed.queue.filter((k) => validKeys.has(k));
      if (!words.length) return null;
      const records = {};
      words.forEach((w) => {
        const src = parsed.records && parsed.records[w.key];
        records[w.key] = {
          attempts: Number.isFinite(Number(src && src.attempts)) ? Number(src.attempts) : 0,
          wrongCount: Number.isFinite(Number(src && src.wrongCount)) ? Number(src.wrongCount) : 0,
          firstTryCorrect: Boolean(src && src.firstTryCorrect),
          passed: Boolean(src && src.passed),
          lastOutcome: src && (src.lastOutcome === "good" || src.lastOutcome === "hard" || src.lastOutcome === "again")
            ? src.lastOutcome
            : null
        };
      });
      const currentKey = parsed.currentKey && validKeys.has(parsed.currentKey) ? parsed.currentKey : (queue[0] || null);
      return {
        version: 1,
        kind: parsed.kind,
        isFreePractice: Boolean(parsed.isFreePractice),
        targetCount: Math.max(words.length, Math.round(Number(parsed.targetCount) || words.length)),
        batchSize: LEARN_BATCH_SIZE,
        loadingBatch: false,
        batchError: "",
        words,
        queue,
        records,
        currentKey,
        currentOptions: Array.isArray(parsed.currentOptions) ? parsed.currentOptions : [],
        recallMode: Boolean(parsed.recallMode),
        revealed: Boolean(parsed.revealed),
        chosenKey: typeof parsed.chosenKey === "string" ? parsed.chosenKey : null,
        lastWasCorrect: typeof parsed.lastWasCorrect === "boolean" ? parsed.lastWasCorrect : null,
        startedAt: Number.isFinite(Number(parsed.startedAt)) ? Number(parsed.startedAt) : Date.now(),
        settledSummary: null
      };
    } catch (_) {
      return null;
    }
  }

  function saveSessionToStorage(session) {
    if (!session || session.settledSummary) return;
    try {
      if (!global.localStorage) return;
      const snapshot = {
        version: 1,
        kind: session.kind,
        isFreePractice: Boolean(session.isFreePractice),
        targetCount: session.targetCount,
        batchSize: session.batchSize || LEARN_BATCH_SIZE,
        words: session.words,
        queue: session.queue,
        records: session.records,
        currentKey: session.currentKey,
        currentOptions: session.currentOptions,
        recallMode: Boolean(session.recallMode),
        revealed: Boolean(session.revealed),
        chosenKey: session.chosenKey,
        lastWasCorrect: session.lastWasCorrect,
        startedAt: session.startedAt
      };
      global.localStorage.setItem(SESSION_LS_KEY, JSON.stringify(snapshot));
    } catch (_) {
      console.warn("WordNote: 闪卡会话恢复信息写入失败");
    }
  }

  function clearSavedSession() {
    try {
      if (global.localStorage) global.localStorage.removeItem(SESSION_LS_KEY);
    } catch (_) {}
  }

  function getSessionStats(session) {
    if (!session) return { answered: 0, passed: 0, reQueued: 0, remaining: 0 };
    let answered = 0;
    let passed = 0;
    let reQueued = 0;
    const keys = Object.keys(session.records || {});
    keys.forEach((k) => {
      const r = session.records[k];
      if (!r) return;
      if (r.attempts > 0) answered += 1;
      if (r.passed) passed += 1;
      else if (r.wrongCount > 0) reQueued += 1;
    });
    return {
      answered,
      passed,
      reQueued,
      remaining: session.queue.length
    };
  }

  function buildOptionsForWord(session, wordObj) {
    if (!wordObj) return { options: [], recallMode: true };
    const ownMeaning = String(wordObj.meaning || "").trim().toLowerCase();
    const seenMeanings = new Set([ownMeaning]);
    const distractorPool = [];
    const candidates = (session.words || []).concat(EL.Store.getAllWords() || []);
    for (let i = 0; i < candidates.length; i += 1) {
      const c = candidates[i];
      if (!c || c.key === wordObj.key) continue;
      const m = String(c.meaning || "").trim();
      const ml = m.toLowerCase();
      if (!m || seenMeanings.has(ml)) continue;
      seenMeanings.add(ml);
      distractorPool.push({ key: c.key, label: m });
    }
    if (!distractorPool.length) {
      return { options: [], recallMode: true };
    }
    const picked = shuffleArray(distractorPool).slice(0, 3);
    const options = shuffleArray(picked.concat([{ key: wordObj.key, label: wordObj.meaning }]));
    return { options, recallMode: false };
  }

  function prepareCurrentCard(session) {
    if (!session) return;
    session.revealed = false;
    session.chosenKey = null;
    session.lastWasCorrect = null;
    const nextKey = session.queue[0] || null;
    session.currentKey = nextKey;
    if (!nextKey) {
      session.currentOptions = [];
      session.recallMode = false;
      return;
    }
    const wordObj = session.words.find((w) => w.key === nextKey);
    if (!wordObj) {
      session.queue.shift();
      prepareCurrentCard(session);
      return;
    }
    const built = buildOptionsForWord(session, wordObj);
    session.currentOptions = built.options;
    session.recallMode = built.recallMode;
  }

  function syncQueuesWithStore() {
    lastGeneratedKeys = lastGeneratedKeys.filter((k) => Boolean(EL.Store.getWord(k)));
    selectedArticleWords = selectedArticleWords.filter((w) => Boolean(EL.Store.getWord(w)));

    // Keep review session aligned if words were deleted or cleared in Store.
    // Unsaved in-flight learn session words are intentionally preserved until settlement.
    if (activeSession && activeSession.kind === "review" && !activeSession.settledSummary) {
      const allNow = EL.Store.getAllWords();
      if (!allNow.length) {
        activeSession = null;
        clearSavedSession();
      } else {
        const beforeLen = activeSession.queue.length;
        activeSession.words = activeSession.words.filter((w) => Boolean(EL.Store.getWord(w.key)));
        activeSession.queue = activeSession.queue.filter((k) => Boolean(EL.Store.getWord(k)));
        if (activeSession.currentKey && !EL.Store.getWord(activeSession.currentKey)) {
          prepareCurrentCard(activeSession);
        }
        if (activeSession.queue.length !== beforeLen) {
          saveSessionToStorage(activeSession);
        }
      }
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

  function cleanupFlashcardKeys() {
    if (flashcardKeyHandler) {
      document.removeEventListener("keydown", flashcardKeyHandler);
      flashcardKeyHandler = null;
    }
  }

  function renderAudioButtons(word, label) {
    const safeWord = EL.escapeHtml(word);
    return `
      <div class="audio-pair">
        <button type="button" class="audio-btn" data-speak-word="${safeWord}" data-accent="en-US" title="美式发音">
          ${ICON_SPEAKER} US
        </button>
        <button type="button" class="audio-btn" data-speak-word="${safeWord}" data-accent="en-GB" title="英式发音">
          ${ICON_SPEAKER} UK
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
                  <button type="button" class="audio-btn" data-speak-text="${EL.escapeHtml(w.example)}">${ICON_SPEAKER} 读例句</button>
                </div>
                ${w.exampleZh ? `<div class="hint" style="margin-top:4px;">${EL.escapeHtml(w.exampleZh)}</div>` : ""}
              </div>`
            : ""
        }

        ${w.tip ? `<div class="hint">助记：${EL.escapeHtml(w.tip)}</div>` : ""}

        ${
          options.showActions !== false
            ? `<div class="row-between" style="margin-top:4px;">
                <button type="button" class="btn btn-sm ${isMastered ? "btn-success" : "btn-ghost"}" data-toggle-mastered="${EL.escapeHtml(w.key)}">
                  ${isMastered ? "已掌握（恢复学习）" : "已认识（跳过）"}
                </button>
                <button type="button" class="btn btn-sm btn-soft" data-send-sentence="${EL.escapeHtml(w.key)}">
                  去造句
                </button>
              </div>`
            : ""
        }
      </div>
    `;
  }

  /* ---------------- 1 & 2. UNIFIED FLASHCARD ENGINE (LEARN & REVIEW) ---------------- */
  function createSessionObject(kind, words, targetCount, isFreePractice) {
    const cleanWords = [];
    const seen = new Set();
    (words || []).forEach((item) => {
      const s = sanitizeWordForSession(item);
      if (s && !seen.has(s.key)) {
        seen.add(s.key);
        cleanWords.push(s);
      }
    });
    const records = {};
    cleanWords.forEach((w) => {
      records[w.key] = {
        attempts: 0,
        wrongCount: 0,
        firstTryCorrect: false,
        passed: false,
        lastOutcome: null
      };
    });
    const session = {
      version: 1,
      kind,
      isFreePractice: Boolean(isFreePractice),
      targetCount: Math.max(cleanWords.length, Math.round(Number(targetCount) || cleanWords.length)),
      batchSize: LEARN_BATCH_SIZE,
      loadingBatch: false,
      batchError: "",
      words: cleanWords,
      queue: cleanWords.map((w) => w.key),
      records,
      currentKey: null,
      currentOptions: [],
      recallMode: false,
      revealed: false,
      chosenKey: null,
      lastWasCorrect: null,
      startedAt: Date.now(),
      settledSummary: null
    };
    prepareCurrentCard(session);
    return session;
  }

  function appendWordsToSession(session, rawItems) {
    if (!session) return 0;
    const existing = new Set(session.words.map((w) => w.key));
    let added = 0;
    (rawItems || []).forEach((item) => {
      const s = sanitizeWordForSession(item);
      if (!s || existing.has(s.key)) return;
      existing.add(s.key);
      session.words.push(s);
      session.queue.push(s.key);
      session.records[s.key] = {
        attempts: 0,
        wrongCount: 0,
        firstTryCorrect: false,
        passed: false,
        lastOutcome: null
      };
      added += 1;
    });
    return added;
  }

  function updateBatchStatusDom(session) {
    if (!rootEl || !session) return;
    const stats = getSessionStats(session);
    const total = Math.max(session.targetCount, session.words.length, 1);
    const progressEl = rootEl.querySelector("#fc-progress-text");
    if (progressEl) {
      progressEl.textContent = `已通过 ${stats.passed} / ${total}${stats.reQueued ? ` · 待回炉 ${stats.reQueued}` : ""}`;
    }
    const barEl = rootEl.querySelector("#fc-progress-fill");
    if (barEl) {
      barEl.style.width = `${Math.min(100, Math.round((stats.passed / total) * 100))}%`;
    }
    const batchEl = rootEl.querySelector("#fc-batch-status");
    if (batchEl) {
      if (session.batchError) {
        batchEl.innerHTML = `<div class="fc-batch-error"><span>后续批次加载失败：${EL.escapeHtml(session.batchError)}</span><button type="button" class="btn btn-sm btn-soft" id="btn-fc-retry-batch">重试加载</button></div>`;
        const retryBtn = batchEl.querySelector("#btn-fc-retry-batch");
        if (retryBtn) {
          retryBtn.addEventListener("click", () => {
            if (activeSession && !activeSession.loadingBatch) {
              loadRemainingBatches(activeSession, ++activeSessionRunId);
            }
          });
        }
      } else if (session.loadingBatch) {
        batchEl.innerHTML = `<span class="hint">正在准备剩余单词（已就绪 ${session.words.length} / ${session.targetCount}）</span>`;
      } else {
        batchEl.innerHTML = "";
      }
    }
  }

  async function loadRemainingBatches(session, runId) {
    if (!session || session.kind !== "learn" || session.settledSummary) return;
    const remaining = session.targetCount - session.words.length;
    if (remaining <= 0) {
      session.loadingBatch = false;
      session.batchError = "";
      updateBatchStatusDom(session);
      return;
    }

    session.loadingBatch = true;
    session.batchError = "";
    updateBatchStatusDom(session);

    const chunks = splitBatches(remaining, LEARN_BATCH_SIZE);
    try {
      for (let i = 0; i < chunks.length; i += 1) {
        if (runId !== activeSessionRunId || activeSession !== session || session.settledSummary) return;
        const exclude = session.words.map((w) => w.word).slice(-80);
        const generated = await EL.LLM.generateWords({
          count: chunks[i],
          extraExcludeWords: exclude
        });
        if (runId !== activeSessionRunId || activeSession !== session || session.settledSummary) return;
        const wasWaiting = !session.currentKey && !session.queue.length;
        const added = appendWordsToSession(session, generated);
        if (added === 0) {
          throw new Error("未获取到新的不重复单词");
        }
        saveSessionToStorage(session);
        if (wasWaiting) {
          prepareCurrentCard(session);
          renderCurrent();
        } else {
          updateBatchStatusDom(session);
        }
      }
      if (runId !== activeSessionRunId || activeSession !== session || session.settledSummary) return;
      if (session.words.length < session.targetCount) {
        session.targetCount = session.words.length;
      }
      session.loadingBatch = false;
      session.batchError = "";
      saveSessionToStorage(session);
      if (!session.currentKey && !session.queue.length) {
        renderCurrent();
      } else {
        updateBatchStatusDom(session);
      }
    } catch (err) {
      if (runId !== activeSessionRunId || activeSession !== session || session.settledSummary) return;
      session.loadingBatch = false;
      session.batchError = (err && err.message) || "加载失败";
      saveSessionToStorage(session);
      if (!session.currentKey && !session.queue.length) {
        renderCurrent();
      } else {
        updateBatchStatusDom(session);
      }
    }
  }

  async function startNewLearnSession() {
    if (isLoadingFirstBatch) return;
    const saved = loadSavedSession();
    if (saved && saved.kind !== "learn" && saved.queue.length > 0) {
      if (!window.confirm("你有一组未结算的复习进度，开始今日学习会覆盖它，确定继续吗？")) return;
    }

    const goal = clampGoal(EL.Store.getState().settings.dailyNewGoal, 30);
    const chunks = splitBatches(goal, LEARN_BATCH_SIZE);
    const firstSize = chunks[0] || Math.min(goal, LEARN_BATCH_SIZE);
    const runId = ++activeSessionRunId;

    isLoadingFirstBatch = true;
    firstBatchError = "";
    activeSession = null;
    clearSavedSession();
    renderCurrent();

    try {
      const firstBatch = await EL.LLM.generateWords({ count: firstSize });
      if (runId !== activeSessionRunId) return;
      const cleanFirst = (firstBatch || []).map(sanitizeWordForSession).filter(Boolean);
      if (!cleanFirst.length) {
        throw new Error("未生成可用的新词，请重试");
      }
      const session = createSessionObject("learn", cleanFirst, goal, false);
      activeSession = session;
      isLoadingFirstBatch = false;
      firstBatchError = "";
      saveSessionToStorage(session);
      renderCurrent();

      if (session.words.length < session.targetCount) {
        loadRemainingBatches(session, runId);
      }
    } catch (err) {
      if (runId !== activeSessionRunId) return;
      isLoadingFirstBatch = false;
      firstBatchError = (err && err.message) || "生成新词失败";
      EL.App.toast(firstBatchError, "danger");
      renderCurrent();
    }
  }

  function startReviewSession(forceFreePractice, customKeys) {
    const saved = loadSavedSession();
    if (saved && saved.kind !== "review" && saved.queue.length > 0) {
      if (!window.confirm("你有一组未结算的新词学习进度，开始复习会覆盖它，确定继续吗？")) return;
    }

    let picked = [];
    if (Array.isArray(customKeys) && customKeys.length) {
      picked = customKeys.map((k) => EL.Store.getWord(k)).filter(Boolean);
    } else if (forceFreePractice) {
      const unmastered = EL.Store.getAllWords().filter((w) => w.status !== "mastered");
      const source = unmastered.length ? unmastered : EL.Store.getAllWords();
      picked = shuffleArray(source).slice(0, 30);
    } else {
      picked = EL.Store.getDueWords();
    }

    if (!picked.length) {
      EL.App.toast("当前没有可复习的单词", "warn");
      return;
    }

    activeSessionRunId += 1;
    isLoadingFirstBatch = false;
    firstBatchError = "";
    const session = createSessionObject("review", picked, picked.length, Boolean(forceFreePractice));
    activeSession = session;
    saveSessionToStorage(session);
    activeSubTab = "review";
    renderCurrent();
  }

  function resumeSavedSession(expectedKind) {
    const saved = loadSavedSession();
    if (!saved || saved.kind !== expectedKind) return;
    activeSessionRunId += 1;
    activeSession = saved;
    isLoadingFirstBatch = false;
    firstBatchError = "";
    if (!activeSession.currentKey && activeSession.queue.length > 0) {
      prepareCurrentCard(activeSession);
    }
    saveSessionToStorage(activeSession);
    renderCurrent();
    if (activeSession.kind === "learn" && activeSession.words.length < activeSession.targetCount) {
      loadRemainingBatches(activeSession, activeSessionRunId);
    }
  }

  function discardSavedSession() {
    const saved = loadSavedSession();
    const stats = saved ? getSessionStats(saved) : { answered: 0 };
    if (stats.answered > 0) {
      if (!window.confirm(`确定放弃未结算的 ${stats.answered} 词进度吗？`)) return;
    }
    activeSessionRunId += 1;
    activeSession = null;
    isLoadingFirstBatch = false;
    firstBatchError = "";
    clearSavedSession();
    renderCurrent();
  }

  function submitFlashcardAnswer(chosenKey, isDontKnow) {
    const session = activeSession;
    if (!session || session.settledSummary || !session.currentKey || session.revealed) return;
    const key = session.currentKey;
    const rec = session.records[key];
    if (!rec) return;

    rec.attempts += 1;
    const isCorrect = !isDontKnow && Boolean(chosenKey) && String(chosenKey).toLowerCase() === key.toLowerCase();
    session.revealed = true;
    session.chosenKey = isDontKnow ? "__dont_know__" : String(chosenKey || "");
    session.lastWasCorrect = isCorrect;

    // Remove current card from queue head.
    const idx = session.queue.indexOf(key);
    if (idx !== -1) session.queue.splice(idx, 1);

    if (isCorrect) {
      if (rec.attempts === 1 && rec.wrongCount === 0) {
        rec.firstTryCorrect = true;
      }
      rec.passed = true;
      rec.lastOutcome = rec.wrongCount > 0 ? "hard" : "good";
    } else {
      rec.wrongCount += 1;
      rec.firstTryCorrect = false;
      rec.passed = false;
      rec.lastOutcome = "again";
      const offset = 3 + Math.floor(Math.random() * 3); // Re-enter pool 3-5 cards later
      const insertAt = Math.min(session.queue.length, offset);
      session.queue.splice(insertAt, 0, key);
    }

    saveSessionToStorage(session);
    renderCurrent();
  }

  async function advanceFlashcard() {
    const session = activeSession;
    if (!session || session.settledSummary || !session.revealed) return;
    if (session.queue.length > 0) {
      prepareCurrentCard(session);
      saveSessionToStorage(session);
      renderCurrent();
      return;
    }
    session.currentKey = null;
    session.currentOptions = [];
    session.revealed = false;
    if (session.loadingBatch || session.batchError) {
      saveSessionToStorage(session);
      renderCurrent();
      return;
    }
    await settleSession(session, false);
  }

  async function settleSession(session, isEarly) {
    if (!session || isSettlingSession || session.settledSummary) return;
    const answeredKeys = Object.keys(session.records || {}).filter((k) => {
      const r = session.records[k];
      return r && r.attempts > 0;
    });

    if (isEarly) {
      if (!answeredKeys.length) {
        if (!window.confirm("本轮还没有作答，确定退出吗？")) return;
        activeSessionRunId += 1;
        activeSession = null;
        clearSavedSession();
        renderCurrent();
        return;
      }
      const stillPending = session.queue.length > 0 || session.loadingBatch || session.words.length < session.targetCount;
      if (stillPending) {
        if (!window.confirm(`已完成 ${answeredKeys.length} 词，确定现在提前结算成绩并结束本轮吗？`)) return;
      }
    }

    isSettlingSession = true;
    activeSessionRunId += 1; // Stop any in-flight background batch fetches
    session.loadingBatch = false;
    session.batchError = "";

    try {
      const profile = EL.Store.getState().profile;
      const beforeRaw = profile.vocabScore;
      const beforeScore =
        beforeRaw !== null && beforeRaw !== undefined && beforeRaw !== "" && typeof beforeRaw !== "boolean" && Number.isFinite(Number(beforeRaw))
          ? Number(beforeRaw)
          : 28;
      const beforeLevel = EL.Adaptive.scoreToCEFR(beforeScore).level;

      let firstTryCorrectCount = 0;
      let totalAttempts = 0;
      const missedWords = [];
      const settledKeys = [];

      for (let i = 0; i < answeredKeys.length; i += 1) {
        const key = answeredKeys[i];
        const rec = session.records[key];
        const wordObj = session.words.find((w) => w.key === key);
        if (!wordObj || !rec) continue;

        totalAttempts += rec.attempts;
        if (rec.firstTryCorrect && rec.passed) firstTryCorrectCount += 1;
        if (rec.wrongCount > 0) {
          missedWords.push({
            key: wordObj.key,
            word: wordObj.word,
            pos: wordObj.pos || "",
            meaning: wordObj.meaning || "",
            wrongCount: rec.wrongCount,
            consolidated: Boolean(rec.passed)
          });
        }

        const outcome = rec.firstTryCorrect && rec.passed ? "good" : !rec.firstTryCorrect && rec.passed ? "hard" : "again";
        let finalKey = wordObj.key;
        if (session.kind === "learn") {
          const saved = await EL.Store.upsertWord(
            Object.assign({}, wordObj, { topic: wordObj.topic || "综合日常", status: "learning" }),
            { deferSave: true }
          );
          if (saved && saved.key) finalKey = saved.key;
        }
        await EL.Adaptive.recordVocabResult(finalKey, outcome, { isFreePractice: Boolean(session.isFreePractice) });
        settledKeys.push(finalKey);
      }

      const afterRawVal = EL.Store.getState().profile.vocabScore;
      const rawAfterScore =
        afterRawVal !== null && afterRawVal !== undefined && afterRawVal !== "" && typeof afterRawVal !== "boolean" && Number.isFinite(Number(afterRawVal))
          ? Number(afterRawVal)
          : beforeScore;
      const rawNet = rawAfterScore - beforeScore;
      const maxGain = session.isFreePractice ? 0.5 : 2.5;
      const minGain = -3.0;
      const clampedNet = Math.max(minGain, Math.min(maxGain, rawNet));
      let afterScore = rawAfterScore;
      if (Math.abs(clampedNet - rawNet) > 1e-9) {
        afterScore = Math.round(Math.max(0, Math.min(100, beforeScore + clampedNet)) * 10) / 10;
        profile.vocabScore = afterScore;
        profile.scoresUpdatedAt = Date.now();
        await EL.Store.save();
      }
      const afterLevel = EL.Adaptive.scoreToCEFR(afterScore).level;
      const scoreDelta = Math.round((afterScore - beforeScore) * 10) / 10;
      const accuracyPct = settledKeys.length ? Math.round((firstTryCorrectCount / settledKeys.length) * 100) : 0;

      lastGeneratedKeys = settledKeys.slice();
      selectedArticleWords = settledKeys.slice(0, 8);
      clearSavedSession();

      session.settledSummary = {
        kind: session.kind,
        totalAnswered: settledKeys.length,
        firstTryCorrectCount,
        accuracyPct,
        totalAttempts,
        beforeScore,
        afterScore,
        beforeLevel,
        afterLevel,
        scoreDelta,
        missedWords,
        settledKeys
      };
      EL.App.updateChrome();
    } catch (err) {
      EL.App.toast((err && err.message) || "结算失败，进度已保留", "danger");
    } finally {
      isSettlingSession = false;
      renderCurrent();
    }
  }

  function renderSessionSummary(summary) {
    const deltaStr = `${summary.scoreDelta >= 0 ? "+" : ""}${summary.scoreDelta}`;
    const levelNote =
      summary.beforeLevel !== summary.afterLevel
        ? `${EL.escapeHtml(summary.beforeLevel)} → ${EL.escapeHtml(summary.afterLevel)}`
        : `${EL.escapeHtml(summary.afterLevel)}`;
    const missed = summary.missedWords || [];

    return `
      <div class="card fc-summary">
        <div class="fc-entry-head">
          <h2 class="fc-entry-title">${summary.kind === "learn" ? "本轮学习已结算" : "本轮复习已结算"}</h2>
          <p class="hint">估算等级 ${levelNote} · 总作答 ${summary.totalAttempts} 次（动态练习分，非真实词汇量测评）</p>
        </div>

        <div class="fc-summary-grid">
          <div class="fc-stat">
            <span class="fc-stat-val">${summary.totalAnswered}</span>
            <span class="fc-stat-label">结算词数</span>
          </div>
          <div class="fc-stat">
            <span class="fc-stat-val">${summary.accuracyPct}%</span>
            <span class="fc-stat-label">首次正确率</span>
          </div>
          <div class="fc-stat">
            <span class="fc-stat-val">${deltaStr}</span>
            <span class="fc-stat-label">词汇分变化</span>
          </div>
        </div>

        ${
          missed.length
            ? `<div class="stack" style="margin-top:16px;">
                <div class="row-between">
                  <strong>易错词（${missed.length} 词）</strong>
                  <button type="button" class="btn btn-sm btn-soft" id="btn-fc-retry-missed">再练易错词</button>
                </div>
                <div class="fc-missed-list">
                  ${missed
                    .map(
                      (m) => `<div class="fc-missed-item">
                        <div class="fc-missed-info">
                          <strong>${EL.escapeHtml(m.word)}</strong>
                          <span class="hint">${EL.escapeHtml(m.pos)} ${EL.escapeHtml(m.meaning)}</span>
                        </div>
                        <div class="row">
                          <span class="tag ${m.consolidated ? "tag-success" : "tag-danger"}">${m.consolidated ? "已巩固" : `错 ${m.wrongCount} 次`}</span>
                          ${renderAudioButtons(m.word)}
                        </div>
                      </div>`
                    )
                    .join("")}
                </div>
              </div>`
            : `<div class="example-box" style="margin-top:16px;text-align:center;">本轮全部一次答对</div>`
        }

        <div class="fc-summary-actions">
          <button type="button" class="btn btn-primary" id="btn-fc-to-article">用本批词读短文</button>
          <button type="button" class="btn btn-soft" id="btn-fc-to-sentence">去造句</button>
          <button type="button" class="btn btn-ghost" id="btn-fc-back-entry">返回</button>
        </div>
      </div>
    `;
  }

  function renderFlashcardView(session) {
    if (session.settledSummary) return renderSessionSummary(session.settledSummary);

    const stats = getSessionStats(session);
    const total = Math.max(session.targetCount, session.words.length, 1);
    const pct = Math.min(100, Math.round((stats.passed / total) * 100));

    let batchHtml = "";
    if (session.batchError) {
      batchHtml = `<div class="fc-batch-error"><span>后续批次加载失败：${EL.escapeHtml(session.batchError)}</span><button type="button" class="btn btn-sm btn-soft" id="btn-fc-retry-batch">重试加载</button></div>`;
    } else if (session.loadingBatch) {
      batchHtml = `<span class="hint">正在准备剩余单词（已就绪 ${session.words.length} / ${session.targetCount}）</span>`;
    }

    const topBar = `
      <div class="fc-topbar">
        <button type="button" class="btn btn-sm btn-ghost" id="btn-fc-early-settle" ${isSettlingSession ? "disabled" : ""}>提前结算</button>
        <div class="fc-progress-meta">
          <span class="hint" id="fc-progress-text">已通过 ${stats.passed} / ${total}${stats.reQueued ? ` · 待回炉 ${stats.reQueued}` : ""}</span>
        </div>
      </div>
      <div class="progress-track" style="margin-bottom:10px;">
        <div class="progress-fill" id="fc-progress-fill" style="width:${pct}%"></div>
      </div>
      <div id="fc-batch-status" class="fc-batch-status">${batchHtml}</div>
    `;

    // Waiting for background batch if learner cleared ready words ahead of API
    if (!session.currentKey) {
      if (session.loadingBatch) {
        return `
          <div class="card fc-card">
            ${topBar}
            <div class="empty-state">
              <div class="spinner" style="margin-bottom:10px;"></div>
              <div>已背完当前就绪的 ${session.words.length} 词，正在准备下一批...</div>
            </div>
          </div>
        `;
      }
      if (session.batchError) {
        return `
          <div class="card fc-card">
            ${topBar}
            <div class="empty-state">
              <div style="margin-bottom:12px;">已背完 ${session.words.length} 词，后续批次加载失败：${EL.escapeHtml(session.batchError)}</div>
              <div class="row" style="justify-content:center;">
                <button type="button" class="btn btn-soft" id="btn-fc-retry-waiting">重试加载</button>
                <button type="button" class="btn btn-primary" id="btn-fc-finish-now">结算已完成词</button>
              </div>
            </div>
          </div>
        `;
      }
      return `
        <div class="card fc-card">
          ${topBar}
          <div class="empty-state">
            <button type="button" class="btn btn-primary" id="btn-fc-finish-now">查看结算</button>
          </div>
        </div>
      `;
    }

    const w = session.words.find((item) => item.key === session.currentKey);
    const rec = w ? session.records[w.key] : null;
    if (!w || !rec) return "";

    const isLastReady = session.queue.length === 0 && !session.loadingBatch && !session.batchError;
    const collocs = (w.collocations || [])
      .slice(0, 3)
      .map((c) => `<span class="tag">${EL.escapeHtml(c)}</span>`)
      .join("");

    let statusTag = "";
    if (session.revealed) {
      if (session.lastWasCorrect && rec.wrongCount > 0) {
        statusTag = `<span class="tag tag-success">回炉答对 · 已巩固</span>`;
      } else if (session.lastWasCorrect) {
        statusTag = `<span class="tag tag-success">答对了</span>`;
      } else {
        statusTag = `<span class="tag tag-danger">已标记易错 · 稍后再考</span>`;
      }
    } else if (rec.wrongCount > 0) {
      statusTag = `<span class="tag tag-warn">回炉重练</span>`;
    }

    const bodyHtml = session.recallMode
      ? session.revealed
        ? ""
        : `<div class="fc-recall-actions">
            <button type="button" class="btn btn-primary fc-start-btn" id="btn-fc-recall-know">认识</button>
            <button type="button" class="btn btn-ghost" id="btn-fc-dont-know">不认识</button>
          </div>`
      : `<div class="fc-options">
          ${session.currentOptions
            .map((opt, idx) => {
              let cls = "fc-opt";
              if (session.revealed) {
                if (opt.key.toLowerCase() === w.key.toLowerCase()) cls += " is-correct";
                else if (session.chosenKey && opt.key.toLowerCase() === session.chosenKey.toLowerCase()) cls += " is-wrong";
              }
              return `<button type="button" class="${cls}" data-fc-opt="${EL.escapeHtml(opt.key)}" ${session.revealed ? "disabled" : ""}>
                <span class="fc-opt-key">${idx + 1}</span>
                <span class="fc-opt-text">${EL.escapeHtml(opt.label)}</span>
              </button>`;
            })
            .join("")}
        </div>
        ${
          !session.revealed
            ? `<div class="fc-dont-know-row">
                <button type="button" class="btn btn-ghost btn-sm" id="btn-fc-dont-know">不认识</button>
              </div>`
            : ""
        }`;

    const revealPanel = session.revealed
      ? `<div class="fc-reveal">
          <div class="row-between">
            <strong>${EL.escapeHtml(w.pos || "")} ${EL.escapeHtml(w.meaning)}</strong>
            ${statusTag}
          </div>
          ${collocs ? `<div class="chip-list">${collocs}</div>` : ""}
          ${
            w.example
              ? `<div class="example-box">
                  <div class="row-between">
                    <span>${EL.escapeHtml(w.example)}</span>
                    <button type="button" class="audio-btn" data-speak-text="${EL.escapeHtml(w.example)}">${ICON_SPEAKER} 读例句</button>
                  </div>
                  ${w.exampleZh ? `<div class="hint" style="margin-top:4px;">${EL.escapeHtml(w.exampleZh)}</div>` : ""}
                </div>`
              : ""
          }
          ${w.tip ? `<div class="hint">助记：${EL.escapeHtml(w.tip)}</div>` : ""}
          <button type="button" class="btn btn-primary fc-next-btn" id="btn-fc-next">${isLastReady ? "查看结算" : "下一词"}</button>
        </div>`
      : "";

    return `
      <div class="card fc-card">
        ${topBar}
        <div class="fc-hero">
          ${!session.revealed && statusTag ? `<div style="margin-bottom:6px;">${statusTag}</div>` : ""}
          <div class="fc-word">${EL.escapeHtml(w.word)}</div>
          <div class="fc-ipa">US ${EL.escapeHtml(w.usIpa || "-")} · UK ${EL.escapeHtml(w.ukIpa || "-")}</div>
          <div class="fc-audio-row">${renderAudioButtons(w.word)}</div>
        </div>
        ${bodyHtml}
        ${revealPanel}
      </div>
    `;
  }

  function renderLearn() {
    if (activeSession && activeSession.kind === "learn") {
      return renderFlashcardView(activeSession);
    }

    const settings = EL.Store.getState().settings;
    const goal = clampGoal(settings.dailyNewGoal, 30);
    const cefr = EL.Adaptive.scoreToCEFR(EL.Store.getState().profile.vocabScore);
    const needsApi = !settings.apiKey && !isLocalApiUrl(settings.apiBaseUrl);
    const saved = loadSavedSession();
    const hasSavedLearn = saved && saved.kind === "learn" && saved.queue.length > 0;

    if (isLoadingFirstBatch) {
      return `
        <div class="card fc-entry">
          <div class="spinner" style="width:24px;height:24px;margin:0 auto 12px;"></div>
          <h2 class="fc-entry-title">正在准备今日新词</h2>
          <p class="hint">按当前 ${EL.escapeHtml(cefr.level)} 水平生成第 1 批，完成后立刻开背</p>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-fc-cancel-loading" style="margin-top:16px;">取消</button>
        </div>
      `;
    }

    return `
      <div class="card fc-entry">
        <div class="fc-entry-badge">
          <span class="cefr-badge">当前 ${EL.escapeHtml(cefr.level)} (${cefr.score})</span>
        </div>
        <h2 class="fc-entry-title">今日学习</h2>
        <p class="hint">按当前水平分批生成生词，答错会自动回炉</p>

        <div class="fc-goal-wrap">
          <span class="field-label">本次词数</span>
          <div class="fc-goal-row">
            ${LEARN_GOAL_PRESETS.map(
              (n) => `<button type="button" class="chip ${goal === n ? "is-selected" : ""}" data-learn-goal="${n}">${n}</button>`
            ).join("")}
            <input id="learn-goal-input" class="input fc-goal-input" type="number" min="${LEARN_GOAL_MIN}" max="${LEARN_GOAL_MAX}" step="1" value="${goal}" aria-label="自定义词数" />
          </div>
          <span class="hint">建议 20–30 词，支持 ${LEARN_GOAL_MIN}–${LEARN_GOAL_MAX} 词</span>
        </div>

        ${
          hasSavedLearn
            ? `<div class="fc-entry-actions">
                <button type="button" class="btn btn-primary fc-start-btn" id="btn-resume-session">继续今日学习（还剩 ${saved.queue.length} 词）</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-discard-session">放弃并重开</button>
              </div>`
            : `<div class="fc-entry-actions">
                <button type="button" class="btn btn-primary fc-start-btn" id="btn-start-learn">今日学习</button>
              </div>`
        }

        ${firstBatchError ? `<div class="fc-entry-error">${EL.escapeHtml(firstBatchError)}</div>` : ""}
        ${
          needsApi
            ? `<div class="hint" style="color:var(--warn);margin-top:12px;">尚未配置接口，可先到「设置」填写，或在首页载入示例词体验。</div>`
            : ""
        }
      </div>
    `;
  }

  function renderReview() {
    if (activeSession && activeSession.kind === "review") {
      return renderFlashcardView(activeSession);
    }

    const allCount = EL.Store.getAllWords().length;
    const dueCount = EL.Store.getDueWords().length;
    const saved = loadSavedSession();
    const hasSavedReview = saved && saved.kind === "review" && saved.queue.length > 0;

    if (!allCount) {
      return `
        <div class="card empty-state">
          <div>词库还是空的，先去「学新词」或去首页载入示例词。</div>
          <button type="button" class="btn btn-primary" style="margin-top:12px;" data-jump-subtab="learn">去学新词</button>
        </div>
      `;
    }

    return `
      <div class="card fc-entry">
        <div class="fc-entry-badge">
          <span class="tag">${dueCount > 0 ? `待复习 ${dueCount} 词` : "暂无到期词"}</span>
        </div>
        <h2 class="fc-entry-title">${dueCount > 0 ? "复习单词" : "今天暂无到期复习"}</h2>
        <p class="hint">词库共 ${allCount} 词，记不住的词会回到单词池再练</p>

        ${
          hasSavedReview
            ? `<div class="fc-entry-actions">
                <button type="button" class="btn btn-primary fc-start-btn" id="btn-resume-session">继续复习（还剩 ${saved.queue.length} 词）</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-discard-session">放弃并重开</button>
              </div>`
            : `<div class="fc-entry-actions">
                ${
                  dueCount > 0
                    ? `<button type="button" class="btn btn-primary fc-start-btn" id="btn-start-review-due">开始复习</button>
                       <button type="button" class="btn btn-ghost btn-sm" id="btn-start-review-free">自由抽查（最多 30 词）</button>`
                    : `<button type="button" class="btn btn-primary fc-start-btn" id="btn-start-review-free">自由复习</button>`
                }
              </div>`
        }
      </div>
    `;
  }

  function bindFlashcardKeys() {
    cleanupFlashcardKeys();
    const session = activeSession;
    if (
      !session ||
      session.settledSummary ||
      session.kind !== activeSubTab ||
      isLoadingFirstBatch ||
      !session.currentKey
    ) {
      return;
    }

    flashcardKeyHandler = (e) => {
      if (activeSession !== session || session.settledSummary || session.kind !== activeSubTab) return;
      const modal = document.getElementById("modal-root");
      if (modal && !modal.hidden) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        const w = session.words.find((item) => item.key === session.currentKey);
        if (w) EL.Speech.speakWord(w.word);
        return;
      }

      if (!session.revealed && !session.recallMode && /^[1-4]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const opt = session.currentOptions[idx];
        if (opt) {
          e.preventDefault();
          submitFlashcardAnswer(opt.key, false);
        }
        return;
      }

      if (session.revealed && (e.key === "Enter" || e.key === " ")) {
        const nextBtn = rootEl && rootEl.querySelector("#btn-fc-next");
        if (document.activeElement && document.activeElement === nextBtn) return;
        e.preventDefault();
        advanceFlashcard();
      }
    };
    document.addEventListener("keydown", flashcardKeyHandler);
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
          <div>词库为空，先去学新词或载入示例词。</div>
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
              ${settings.accent === "en-GB" ? "英音 UK" : "美音 US"}
            </button>
          </div>
        </div>

        ${
          !dictQueue.length
            ? `<div class="empty-state">
                <div>${
                  dictPool === "weak"
                    ? "暂无易错词记录"
                    : dictPool === "due"
                      ? "当前暂无到期复习词"
                      : dictPool === "today"
                        ? "今天还没有新学或答错的词"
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
                  <div>这一组听写已完成</div>
                  <button type="button" class="btn btn-primary" style="margin-top:12px;" id="btn-dict-restart">再听一轮</button>
                </div>`
              : `<div class="dictation-box">
                <div class="hint" style="margin-bottom:10px;">第 ${dictIndex + 1} / ${dictQueue.length} 词（按 R 重播）</div>
                <div class="row" style="justify-content:center;margin-bottom:14px;">
                  <button type="button" class="btn btn-primary" id="btn-dict-play">${ICON_SPEAKER} 播放发音</button>
                  <button type="button" class="btn btn-ghost" id="btn-dict-hint">
                    ${dictHintVisible ? "隐藏释义" : "显示释义"}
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
                    placeholder="输入听到的单词"
                    value="${dictSubmitted ? EL.escapeHtml(dictSubmitted.typed) : ""}"
                    ${dictSubmitted ? "readonly" : ""}
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="off"
                    spellcheck="false"
                  />
                  ${
                    !dictSubmitted
                      ? `<button type="submit" class="btn btn-success" style="min-width:180px;">核对 (Enter)</button>`
                      : ""
                  }
                </form>

                ${
                  dictSubmitted
                    ? `<div class="stack" style="margin-top:16px;text-align:left;">
                        <div style="text-align:center;">
                          <div style="margin-bottom:6px;font-weight:700;">
                            ${dictSubmitted.diff.exact ? "拼写正确" : "拼写有误，已标出差异并记入错题"}
                          </div>
                          <div class="diff-wrap">${dictSubmitted.diff.html}</div>
                          <div class="hint" style="margin-top:6px;">
                            正确拼写：<strong>${EL.escapeHtml(curWord.word)}</strong> · ${EL.escapeHtml(dictSubmitted.result.nextReviewText)} · 词汇分 ${dictSubmitted.result.scoreDelta >= 0 ? "+" : ""}${dictSubmitted.result.scoreDelta}
                          </div>
                        </div>
                        ${renderWordCard(curWord)}
                        <div style="text-align:center;">
                          <button type="button" class="btn btn-primary" id="btn-dict-next">下一词</button>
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
          <span>用今天学的词生成短文</span>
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
                : `<span class="hint">暂无可用词，先去学新词或载入示例词。</span>`
            }
          </div>

          <div class="row-between">
            <div class="chip-list">
              ${ARTICLE_STYLES.map(
                (st) => `<button type="button" class="chip ${articleStyle === st ? "is-selected" : ""}" data-art-style="${EL.escapeHtml(st)}">${EL.escapeHtml(st)}</button>`
              ).join("")}
            </div>

            <button type="button" class="btn btn-primary" id="btn-gen-article" ${isGeneratingArticle || !selectedArticleWords.length ? "disabled" : ""}>
              ${isGeneratingArticle ? '<span class="spinner"></span> 生成中...' : "生成短文"}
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
                  <span class="hint">${EL.escapeHtml(current.style || "短文")} · ${EL.escapeHtml(current.date || "")} · 点高亮词查义</span>
                </div>
                <div class="row">
                  <button type="button" class="btn btn-sm btn-soft" id="btn-read-article">
                    ${isReadingArticle ? "停止朗读" : `${ICON_SPEAKER} 朗读全文`}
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
                <span class="hint">读完可以顺手造句巩固。</span>
                <button type="button" class="btn btn-primary btn-sm" id="btn-art-to-sentence">用这些词造句</button>
              </div>
            </div>`
          : ""
      }

      ${
        articles.length > 1
          ? `<div class="card">
              <div class="card-title"><span>已保存短文</span></div>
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
                <button type="button" class="btn btn-sm btn-soft" data-send-sentence="${EL.escapeHtml(w.key)}">造句</button>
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
    if (activeSubTab !== "learn" && activeSubTab !== "review") cleanupFlashcardKeys();

    const subTabs = [
      { id: "learn", label: "学新词" },
      { id: "review", label: "复习" },
      { id: "dictation", label: "听写" },
      { id: "article", label: "短文" },
      { id: "wordbook", label: "词库" }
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
          <h1 class="page-title">单词</h1>
          <p class="page-sub">学新词、复习、听写与短文阅读</p>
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

    // Learn & Review entry handlers
    rootEl.querySelectorAll("[data-learn-goal]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const val = clampGoal(btn.getAttribute("data-learn-goal"), 30);
        await EL.Store.updateSettings({ dailyNewGoal: val });
        renderCurrent();
      });
    });

    const learnGoalInput = rootEl.querySelector("#learn-goal-input");
    if (learnGoalInput) {
      learnGoalInput.addEventListener("change", async (e) => {
        const val = clampGoal(e.target.value, 30);
        e.target.value = String(val);
        await EL.Store.updateSettings({ dailyNewGoal: val });
        renderCurrent();
      });
    }

    const startLearnBtn = rootEl.querySelector("#btn-start-learn");
    if (startLearnBtn) {
      startLearnBtn.addEventListener("click", startNewLearnSession);
    }

    const cancelLoadBtn = rootEl.querySelector("#btn-fc-cancel-loading");
    if (cancelLoadBtn) {
      cancelLoadBtn.addEventListener("click", () => {
        activeSessionRunId += 1;
        isLoadingFirstBatch = false;
        firstBatchError = "";
        renderCurrent();
      });
    }

    const startReviewDueBtn = rootEl.querySelector("#btn-start-review-due");
    if (startReviewDueBtn) {
      startReviewDueBtn.addEventListener("click", () => startReviewSession(false));
    }

    const startReviewFreeBtn = rootEl.querySelector("#btn-start-review-free");
    if (startReviewFreeBtn) {
      startReviewFreeBtn.addEventListener("click", () => startReviewSession(true));
    }

    const resumeBtn = rootEl.querySelector("#btn-resume-session");
    if (resumeBtn) {
      resumeBtn.addEventListener("click", () => resumeSavedSession(activeSubTab));
    }

    const discardBtn = rootEl.querySelector("#btn-discard-session");
    if (discardBtn) {
      discardBtn.addEventListener("click", discardSavedSession);
    }

    // Active flashcard handlers
    const earlySettleBtn = rootEl.querySelector("#btn-fc-early-settle");
    if (earlySettleBtn) {
      earlySettleBtn.addEventListener("click", () => {
        if (activeSession) settleSession(activeSession, true);
      });
    }

    const retryBatchBtn = rootEl.querySelector("#btn-fc-retry-batch");
    if (retryBatchBtn) {
      retryBatchBtn.addEventListener("click", () => {
        if (activeSession && !activeSession.loadingBatch) {
          loadRemainingBatches(activeSession, ++activeSessionRunId);
        }
      });
    }

    const retryWaitingBtn = rootEl.querySelector("#btn-fc-retry-waiting");
    if (retryWaitingBtn) {
      retryWaitingBtn.addEventListener("click", () => {
        if (activeSession && !activeSession.loadingBatch) {
          loadRemainingBatches(activeSession, ++activeSessionRunId);
        }
      });
    }

    const finishNowBtn = rootEl.querySelector("#btn-fc-finish-now");
    if (finishNowBtn) {
      finishNowBtn.addEventListener("click", () => {
        if (activeSession) settleSession(activeSession, false);
      });
    }

    rootEl.querySelectorAll("[data-fc-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        submitFlashcardAnswer(btn.getAttribute("data-fc-opt"), false);
      });
    });

    const recallKnowBtn = rootEl.querySelector("#btn-fc-recall-know");
    if (recallKnowBtn) {
      recallKnowBtn.addEventListener("click", () => {
        if (activeSession && activeSession.currentKey) {
          submitFlashcardAnswer(activeSession.currentKey, false);
        }
      });
    }

    const dontKnowBtn = rootEl.querySelector("#btn-fc-dont-know");
    if (dontKnowBtn) {
      dontKnowBtn.addEventListener("click", () => {
        submitFlashcardAnswer(null, true);
      });
    }

    const fcNextBtn = rootEl.querySelector("#btn-fc-next");
    if (fcNextBtn) {
      fcNextBtn.addEventListener("click", advanceFlashcard);
      fcNextBtn.focus();
    }

    // Summary card handlers
    const retryMissedBtn = rootEl.querySelector("#btn-fc-retry-missed");
    if (retryMissedBtn) {
      retryMissedBtn.addEventListener("click", () => {
        const missed = activeSession && activeSession.settledSummary && activeSession.settledSummary.missedWords;
        if (!missed || !missed.length) return;
        startReviewSession(true, missed.map((m) => m.key));
      });
    }

    const fcToArtBtn = rootEl.querySelector("#btn-fc-to-article");
    if (fcToArtBtn) {
      fcToArtBtn.addEventListener("click", () => {
        const keys = (activeSession && activeSession.settledSummary && activeSession.settledSummary.settledKeys) || lastGeneratedKeys;
        const words = keys.map((k) => {
          const w = EL.Store.getWord(k);
          return w ? w.word : "";
        }).filter(Boolean).slice(0, 8);
        activeSession = null;
        EL.Speech.stop();
        cleanupFlashcardKeys();
        isReadingArticle = false;
        activeSubTab = "article";
        selectedArticleWords = words;
        if (!selectedArticleWords.length) ensureArticleWordSelection();
        renderCurrent();
      });
    }

    const fcToSentBtn = rootEl.querySelector("#btn-fc-to-sentence");
    if (fcToSentBtn) {
      fcToSentBtn.addEventListener("click", () => {
        const keys = (activeSession && activeSession.settledSummary && activeSession.settledSummary.settledKeys) || lastGeneratedKeys;
        EL.Sentence.launchWithWords(keys.slice(0, 3));
      });
    }

    const fcBackEntryBtn = rootEl.querySelector("#btn-fc-back-entry");
    if (fcBackEntryBtn) {
      fcBackEntryBtn.addEventListener("click", () => {
        activeSession = null;
        renderCurrent();
      });
    }

    if (activeSubTab === "learn" || activeSubTab === "review") {
      bindFlashcardKeys();
    } else {
      cleanupFlashcardKeys();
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
          EL.App.toast("短文已保存", "success");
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
      if (activeSubTab === "dictation" && !dictQueue.length) buildDictationQueue();
      renderCurrent();
    },

    openSubTab(tab) {
      EL.Speech.stop();
      cleanupFlashcardKeys();
      isReadingArticle = false;
      activeSubTab = tab || "learn";
      if (activeSession && activeSession.settledSummary && activeSession.kind !== activeSubTab) {
        activeSession = null;
      }
      if (activeSubTab === "dictation") buildDictationQueue();
      if (activeSubTab === "article") {
        selectedArticleWords = [];
        ensureArticleWordSelection();
      }
      renderCurrent();
    },

    onLeave() {
      cleanupDictationKeys();
      cleanupFlashcardKeys();
      EL.Speech.stop();
      isReadingArticle = false;
    }
  };
})(window);
