(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const ICON_SPEAKER =
    '<svg class="ico-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';

  const GRAMMAR_MAP = [
    { id: "core_present_perfect", category: "时态与语态", title: "现在完成时 vs 一般过去时", formula: "have/has + done  vs  did", cefr: "B1" },
    { id: "core_past_continuous", category: "时态与语态", title: "过去进行时（背景动作）", formula: "was/were + doing when did", cefr: "A2" },
    { id: "core_future_will_going", category: "时态与语态", title: "will vs be going to", formula: "临时决定 will  vs  已有计划 going to", cefr: "A2" },
    { id: "core_passive_daily", category: "时态与语态", title: "被动语态日常用法", formula: "be / get + done", cefr: "B1" },

    { id: "core_prep_in_on_at", category: "介词与冠词", title: "时间/地点介词 in / on / at", formula: "大范围 in · 具体某天 on · 点 at", cefr: "A2" },
    { id: "core_articles_a_the", category: "介词与冠词", title: "冠词 a / an / the 与零冠词", formula: "泛指 a/an · 特指 the · 抽象/复数泛指不加", cefr: "A2" },
    { id: "core_prep_for_since", category: "介词与冠词", title: "for / since / during 区分", formula: "for + 时长 · since + 起点 · during + 事件", cefr: "B1" },
    { id: "core_prep_to_for", category: "介词与冠词", title: "动词后 to vs for", formula: "对象/方向 to · 目的/受益 for", cefr: "B1" },

    { id: "core_to_vs_doing", category: "非谓语动词", title: "to do vs doing 常见搭配", formula: "计划/未来 to do · 享受/经历 doing", cefr: "B1" },
    { id: "core_ing_ed_adj", category: "非谓语动词", title: "-ing vs -ed 形容词", formula: "令人… -ing · 感到… -ed", cefr: "A2" },
    { id: "core_causative_make", category: "非谓语动词", title: "使役动词 make / let / have", formula: "make/let/have + sb + do", cefr: "B1" },

    { id: "core_relative_clause", category: "常用从句", title: "定语从句 that / which / who", formula: "名词 + that/which/who + 修饰句", cefr: "B1" },
    { id: "core_noun_clause_order", category: "常用从句", title: "宾语从句与陈述语序", formula: "know/ask + 引导词 + 主语 + 谓语", cefr: "B1" },
    { id: "core_conditionals", category: "常用从句", title: "条件句：真实 vs 虚拟", formula: "If do, will  vs  If did, would", cefr: "B2" },
    { id: "core_concession", category: "常用从句", title: "让步与转折 although / despite", formula: "although + 句子  vs  despite + 名词", cefr: "B2" },

    { id: "core_polite_request", category: "口语高频结构", title: "委婉请求 Could / Would you...", formula: "Would you mind + doing?", cefr: "A2" },
    { id: "core_modals_guess", category: "口语高频结构", title: "情态动词表推测", formula: "must 肯定 · might 可能 · can't 不可能", cefr: "B1" },
    { id: "core_the_more", category: "口语高频结构", title: "比较级联动结构", formula: "The + 比较级..., the + 比较级...", cefr: "B2" }
  ];

  let rootEl = null;
  let isActiveView = false;
  let currentArticle = null; // article object passed from Vocab or picked from saved articles
  let currentArticleFromStore = false;
  let articleTargetWords = [];
  let extractDroppedCount = 0;
  let isExtracting = false;
  let extractError = "";
  let extractRunId = 0;

  let activePoint = null; // { id, title, formula, source, sourceSentence, usageZh, mistakeZh, fixedZh, template, cefr, category }
  let activeLesson = null;
  let isLoadingLesson = false;
  let lessonError = "";
  let lessonRunId = 0;
  const lessonCache = new Map();

  let quizQuestions = [];
  let quizIdx = 0;
  let quizSelected = null;
  let quizLastMeta = null;
  let isLoadingQuiz = false;
  let quizError = "";
  let quizRunId = 0;

  function resetAllState() {
    extractRunId += 1;
    lessonRunId += 1;
    quizRunId += 1;
    currentArticle = null;
    currentArticleFromStore = false;
    articleTargetWords = [];
    extractDroppedCount = 0;
    isExtracting = false;
    extractError = "";
    activePoint = null;
    activeLesson = null;
    isLoadingLesson = false;
    lessonError = "";
    lessonCache.clear();
    quizQuestions = [];
    quizIdx = 0;
    quizSelected = null;
    quizLastMeta = null;
    isLoadingQuiz = false;
    quizError = "";
  }

  if (typeof global.addEventListener === "function") {
    global.addEventListener("wordnote:cleared", resetAllState);
  }

  function getProgress(id) {
    const map = EL.Store.getState().grammarProgress || {};
    return map[id] || null;
  }

  function renderStatusTag(progress) {
    if (!progress || !progress.reps) return `<span class="tag">待学</span>`;
    if (progress.status === "mastered") return `<span class="tag tag-success">已掌握</span>`;
    return `<span class="tag tag-warn">已练 ${EL.escapeHtml(progress.reps)} 次</span>`;
  }

  function ensureDefaultArticle() {
    const savedList = EL.Store.getState().articles || [];
    if (currentArticle) {
      const saved = savedList.find((a) => a.id === currentArticle.id);
      if (saved) {
        currentArticle = saved;
        currentArticleFromStore = true;
        return;
      }
      if (currentArticleFromStore) {
        currentArticle = null;
        currentArticleFromStore = false;
        articleTargetWords = [];
      } else {
        return;
      }
    }
    if (savedList.length) {
      currentArticle = savedList[0];
      currentArticleFromStore = true;
      articleTargetWords = Array.isArray(savedList[0].targetWords) ? savedList[0].targetWords.slice() : [];
    }
  }

  async function runExtractForArticle(article) {
    if (!article || isExtracting) return;
    const myRun = ++extractRunId;
    isExtracting = true;
    extractError = "";
    extractDroppedCount = 0;
    if (isActiveView) renderCurrent();

    try {
      const res = await EL.LLM.extractGrammarFromArticle({
        articleTitle: article.title || "",
        articleContent: article.content || ""
      });
      if (myRun !== extractRunId) return;
      article.grammarPoints = res.points;
      article.updatedAt = Date.now();
      extractDroppedCount = res.droppedCount || 0;

      // Persist only if this article is already favorited in EL.Store (respect v1.3.2 rule)
      const savedMatch = (EL.Store.getState().articles || []).find((a) => a.id === article.id);
      if (savedMatch) {
        savedMatch.grammarPoints = res.points;
        savedMatch.updatedAt = article.updatedAt;
        await EL.Store.save();
      }
      if (myRun !== extractRunId) return;
      if (isActiveView) {
        EL.App.toast(
          res.droppedCount > 0
            ? `已抽取 ${res.points.length} 个语法点（过滤 ${res.droppedCount} 条未匹配原文项）`
            : `已从短文抽取 ${res.points.length} 个语法点`,
          "success"
        );
      }
    } catch (err) {
      if (myRun !== extractRunId) return;
      extractError = (err && err.message) || "语法抽取失败";
      if (isActiveView) EL.App.toast(extractError, "danger");
    } finally {
      if (myRun === extractRunId) {
        isExtracting = false;
        if (isActiveView) renderCurrent();
      }
    }
  }

  async function loadLessonForActive(forceRefresh) {
    if (!activePoint || isLoadingLesson) return;
    const cacheKey = `${activePoint.id}||${activePoint.sourceSentence || ""}`;
    if (!forceRefresh && lessonCache.has(cacheKey)) {
      activeLesson = lessonCache.get(cacheKey);
      lessonError = "";
      if (isActiveView) renderCurrent();
      return;
    }

    const myRun = ++lessonRunId;
    isLoadingLesson = true;
    lessonError = "";
    if (isActiveView) renderCurrent();

    try {
      const lesson = await EL.LLM.generateGrammarLesson({
        title: activePoint.title,
        formula: activePoint.formula,
        sourceSentence: activePoint.sourceSentence || "",
        category: activePoint.category || ""
      });
      if (myRun !== lessonRunId) return;
      lessonCache.set(cacheKey, lesson);
      activeLesson = lesson;
      lessonError = "";
    } catch (err) {
      if (myRun !== lessonRunId) return;
      lessonError = (err && err.message) || "讲义生成失败";
    } finally {
      if (myRun === lessonRunId) {
        isLoadingLesson = false;
        if (isActiveView) renderCurrent();
      }
    }
  }

  async function loadQuizForActive() {
    if (!activePoint || isLoadingQuiz) return;
    const myRun = ++quizRunId;
    isLoadingQuiz = true;
    quizError = "";
    quizQuestions = [];
    quizIdx = 0;
    quizSelected = null;
    quizLastMeta = null;
    if (isActiveView) renderCurrent();

    try {
      const res = await EL.LLM.generateGrammarQuiz({
        title: activePoint.title,
        formula: activePoint.formula,
        sourceSentence: activePoint.sourceSentence || ""
      });
      if (myRun !== quizRunId) return;
      quizQuestions = res.questions;
      quizError = "";
    } catch (err) {
      if (myRun !== quizRunId) return;
      quizError = (err && err.message) || "测验生成失败";
    } finally {
      if (myRun === quizRunId) {
        isLoadingQuiz = false;
        if (isActiveView) renderCurrent();
      }
    }
  }

  function openPoint(pt, autoLoadLesson) {
    lessonRunId += 1;
    quizRunId += 1;
    activePoint = pt;
    const cacheKey = `${pt.id}||${pt.sourceSentence || ""}`;
    activeLesson = lessonCache.has(cacheKey) ? lessonCache.get(cacheKey) : null;
    lessonError = "";
    isLoadingLesson = false;
    quizQuestions = [];
    quizIdx = 0;
    quizSelected = null;
    quizLastMeta = null;
    quizError = "";
    isLoadingQuiz = false;
    renderCurrent();
    if (autoLoadLesson && !activeLesson) {
      loadLessonForActive(false);
    }
  }

  function launchSentenceWithActive() {
    if (!activePoint) return;
    const words =
      articleTargetWords && articleTargetWords.length
        ? articleTargetWords.slice(0, 3)
        : EL.Store.getTodayWords().slice(0, 3).map((w) => w.key);
    EL.Sentence.launchWithGrammar(
      {
        id: activePoint.id,
        title: activePoint.title,
        formula: (activeLesson && activeLesson.formula) || activePoint.formula || "",
        template:
          (activeLesson && activeLesson.templates && activeLesson.templates[0] && activeLesson.templates[0].pattern) ||
          activePoint.template ||
          "",
        sourceSentence: activePoint.sourceSentence || ""
      },
      words
    );
  }

  function renderOverview() {
    ensureDefaultArticle();
    const gramCefr = EL.Adaptive.scoreToCEFR(EL.Store.getState().profile.grammarScore);
    const savedArticles = EL.Store.getState().articles || [];
    const points = (currentArticle && Array.isArray(currentArticle.grammarPoints)) ? currentArticle.grammarPoints : [];

    const categories = [];
    GRAMMAR_MAP.forEach((item) => {
      if (!categories.includes(item.category)) categories.push(item.category);
    });

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">语法</h1>
          <p class="page-sub">从短文原句学实用结构，练完直接去造句</p>
        </div>
        <span class="cefr-badge">语法 ${EL.escapeHtml(gramCefr.level)} (${gramCefr.score})</span>
      </div>

      <div class="card">
        <div class="card-title">
          <span>从短文抽取语法</span>
          ${
            currentArticle
              ? `<button type="button" class="btn btn-primary btn-sm" id="btn-gram-extract" ${isExtracting ? "disabled" : ""}>
                  ${isExtracting ? '<span class="spinner"></span> 抽取中...' : (points.length ? "重新抽取" : "抽取本篇语法")}
                </button>`
              : `<button type="button" class="btn btn-soft btn-sm" id="btn-gram-go-article">去读短文</button>`
          }
        </div>

        ${
          currentArticle
            ? `<div class="stack">
                <div class="row-between">
                  <div>
                    <strong>${EL.escapeHtml(currentArticle.title || "当前短文")}</strong>
                    <div class="hint">${EL.escapeHtml(currentArticle.style || "短文")} · ${points.length ? `已缓存 ${points.length} 个语法点（重开不耗 token）` : "点击按钮从原文中真实抽取 2–4 个实用语法"}</div>
                  </div>
                  ${
                    savedArticles.length > 1
                      ? `<select id="gram-article-select" class="select" style="width:auto;min-height:34px;font-size:12px;">
                          ${
                            !savedArticles.some((a) => a.id === currentArticle.id)
                              ? `<option value="${EL.escapeHtml(currentArticle.id)}" selected>当前未收藏：${EL.escapeHtml(currentArticle.title || "短文")}</option>`
                              : ""
                          }
                          ${savedArticles
                            .map((a) => `<option value="${EL.escapeHtml(a.id)}" ${a.id === currentArticle.id ? "selected" : ""}>${EL.escapeHtml(a.title || "短文")} (${EL.escapeHtml(a.date || "")})</option>`)
                            .join("")}
                        </select>`
                      : ""
                  }
                </div>

                ${extractError ? `<div class="fc-entry-error">${EL.escapeHtml(extractError)}</div>` : ""}
                ${
                  extractDroppedCount > 0
                    ? `<div class="coverage-warn">已自动过滤 ${extractDroppedCount} 条未在原文中找到对应句子的结果。</div>`
                    : ""
                }

                ${
                  points.length
                    ? `<div class="grammar-grid">
                        ${points
                          .map((p) => {
                            const prog = getProgress(p.id);
                            return `
                              <div class="grammar-card">
                                <div class="row-between">
                                  <strong>${EL.escapeHtml(p.title)}</strong>
                                  <div class="row">
                                    ${p.cefr ? `<span class="cefr-badge">${EL.escapeHtml(p.cefr)}</span>` : ""}
                                    ${renderStatusTag(prog)}
                                  </div>
                                </div>
                                <div class="grammar-formula">${EL.escapeHtml(p.formula)}</div>
                                <div class="grammar-source">原句：${EL.escapeHtml(p.sourceSentence)}</div>
                                ${p.usageZh ? `<div class="hint">${EL.escapeHtml(p.usageZh)}</div>` : ""}
                                <div class="row-between" style="margin-top:4px;">
                                  <button type="button" class="btn btn-sm btn-soft" data-open-art-gram="${EL.escapeHtml(p.id)}">学讲练</button>
                                  <button type="button" class="btn btn-sm btn-ghost" data-sent-art-gram="${EL.escapeHtml(p.id)}">带入造句</button>
                                </div>
                              </div>
                            `;
                          })
                          .join("")}
                      </div>`
                    : ""
                }
              </div>`
            : `<div class="empty-state" style="padding:18px 12px;">
                <div>还没有可抽取的短文。去「单词 → 短文」生成一篇，或直接从下方常用语法清单开始学。</div>
              </div>`
        }
      </div>

      <div class="card">
        <div class="card-title">
          <span>常用实用语法清单（${GRAMMAR_MAP.length} 项）</span>
          <span class="hint">按需调用 AI 讲练</span>
        </div>
        <div class="stack" style="gap:14px;">
          ${categories
            .map((cat) => {
              const items = GRAMMAR_MAP.filter((g) => g.category === cat);
              return `
                <div>
                  <div class="field-label" style="margin-bottom:8px;">${EL.escapeHtml(cat)}</div>
                  <div class="grammar-grid">
                    ${items
                      .map((g) => {
                        const prog = getProgress(g.id);
                        return `
                          <button type="button" class="grammar-map-item" data-open-map-gram="${EL.escapeHtml(g.id)}">
                            <div class="row-between" style="width:100%;">
                              <strong>${EL.escapeHtml(g.title)}</strong>
                              ${renderStatusTag(prog)}
                            </div>
                            <span class="hint" style="text-align:left;">${EL.escapeHtml(g.formula)}</span>
                          </button>
                        `;
                      })
                      .join("")}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function renderQuizSection() {
    if (isLoadingQuiz) {
      return `
        <div class="card">
          <div class="row">
            <span class="spinner"></span>
            <span class="hint">正在生成语境微测验...</span>
          </div>
        </div>
      `;
    }
    if (quizError) {
      return `
        <div class="card">
          <div class="fc-entry-error">测验生成失败：${EL.escapeHtml(quizError)}</div>
          <button type="button" class="btn btn-sm btn-soft" id="btn-gram-retry-quiz" style="margin-top:8px;">重试出题</button>
        </div>
      `;
    }
    if (!quizQuestions.length) return "";

    if (quizIdx >= quizQuestions.length) {
      return `
        <div class="card">
          <strong>微测验已完成</strong>
          <p class="hint">现在把「${EL.escapeHtml(activePoint.title)}」直接用进造句里巩固。</p>
          <div class="row" style="margin-top:8px;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-gram-quiz-to-sent">带入造句</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-gram-quiz-again">再练一组</button>
          </div>
        </div>
      `;
    }

    const q = quizQuestions[quizIdx];
    const answered = quizSelected !== null;
    const isCorrect = answered && quizSelected.toLowerCase() === q.answer.toLowerCase();

    return `
      <div class="card">
        <div class="row-between" style="margin-bottom:8px;">
          <strong>微测验 ${quizIdx + 1} / ${quizQuestions.length}</strong>
          ${
            answered && quizLastMeta
              ? `<span class="tag ${isCorrect ? "tag-success" : "tag-danger"}">
                  语法 ${quizLastMeta.scoreDelta >= 0 ? "+" : ""}${quizLastMeta.scoreDelta}
                </span>`
              : ""
          }
        </div>
        <div style="font-size:15px;font-weight:600;margin-bottom:10px;">${EL.escapeHtml(q.prompt)}</div>
        <div class="quiz-options">
          ${q.options
            .map((opt, idx) => {
              let cls = "quiz-opt";
              if (answered) {
                if (opt.toLowerCase() === q.answer.toLowerCase()) cls += " is-correct";
                else if (opt === quizSelected) cls += " is-wrong";
              }
              return `<button type="button" class="${cls}" data-gram-quiz-opt="${idx}" ${answered ? "disabled" : ""}>${EL.escapeHtml(opt)}</button>`;
            })
            .join("")}
        </div>
        ${
          answered
            ? `<div class="example-box" style="margin-top:10px;">
                <div><strong>${isCorrect ? "回答正确" : "答错了，已记入常错点"}</strong></div>
                ${q.explanationZh ? `<div class="hint" style="margin-top:4px;">${EL.escapeHtml(q.explanationZh)}</div>` : ""}
                <button type="button" class="btn btn-primary btn-sm" id="btn-gram-quiz-next" style="margin-top:10px;">
                  ${quizIdx + 1 < quizQuestions.length ? "下一题" : "完成测验"}
                </button>
              </div>`
            : ""
        }
      </div>
    `;
  }

  function renderDetail() {
    const p = activePoint;
    const prog = getProgress(p.id);
    const l = activeLesson;

    return `
      <div class="page-head">
        <div>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-gram-back" style="margin-bottom:6px;">← 返回语法列表</button>
          <h1 class="page-title">${EL.escapeHtml(p.title)}</h1>
          <p class="page-sub">${EL.escapeHtml((l && l.formula) || p.formula || "")}</p>
        </div>
        <div class="row">
          ${renderStatusTag(prog)}
          <button type="button" class="btn btn-primary btn-sm" id="btn-gram-to-sentence">带入造句</button>
        </div>
      </div>

      ${
        p.sourceSentence
          ? `<div class="card">
              <div class="row-between">
                <div>
                  <div class="field-label" style="margin-bottom:4px;">短文原句</div>
                  <div style="font-size:15px;font-weight:600;">${EL.escapeHtml(p.sourceSentence)}</div>
                </div>
                <button type="button" class="audio-btn" data-gram-speak="${EL.escapeHtml(p.sourceSentence)}">${ICON_SPEAKER} 读原句</button>
              </div>
              ${p.usageZh ? `<div class="hint" style="margin-top:6px;">用法：${EL.escapeHtml(p.usageZh)}</div>` : ""}
              ${
                p.mistakeZh && p.fixedZh
                  ? `<div class="correction-item" style="margin-top:10px;">
                      <span style="text-decoration:line-through;color:var(--danger);">${EL.escapeHtml(p.mistakeZh)}</span>
                      →
                      <strong style="color:var(--success);">${EL.escapeHtml(p.fixedZh)}</strong>
                    </div>`
                  : ""
              }
              ${p.template ? `<div class="grammar-formula" style="margin-top:10px;">套用模板：${EL.escapeHtml(p.template)}</div>` : ""}
            </div>`
          : ""
      }

      <div class="card">
        <div class="card-title">
          <span>实用讲义</span>
          <div class="row">
            <button type="button" class="btn btn-sm btn-soft" id="btn-gram-load-lesson" ${isLoadingLesson ? "disabled" : ""}>
              ${isLoadingLesson ? '<span class="spinner"></span> 生成中...' : (l ? "刷新讲义" : "生成详细讲义")}
            </button>
            <button type="button" class="btn btn-sm btn-primary" id="btn-gram-start-quiz" ${isLoadingQuiz ? "disabled" : ""}>
              ${isLoadingQuiz ? '<span class="spinner"></span> 出题中...' : "开始微测验"}
            </button>
          </div>
        </div>

        ${lessonError ? `<div class="fc-entry-error">${EL.escapeHtml(lessonError)}</div>` : ""}

        ${
          l
            ? `<div class="stack" style="gap:12px;">
                <div class="popup-context-meaning"><strong>核心规则：</strong>${EL.escapeHtml(l.coreRuleZh)}</div>
                ${
                  l.breakdown && l.breakdown.length
                    ? `<div class="stack" style="gap:6px;">
                        <div class="field-label">结构拆解</div>
                        ${l.breakdown
                          .map((b) => `<div class="example-box"><strong>${EL.escapeHtml(b.piece)}</strong>：${EL.escapeHtml(b.note)}</div>`)
                          .join("")}
                      </div>`
                    : ""
                }
                ${
                  l.chinglish && l.chinglish.length
                    ? `<div class="stack" style="gap:6px;">
                        <div class="field-label">中式误区 vs 地道表达</div>
                        ${l.chinglish
                          .map(
                            (c) => `<div class="correction-item">
                              <div>
                                <span style="text-decoration:line-through;color:var(--danger);">${EL.escapeHtml(c.wrong)}</span>
                                →
                                <strong style="color:var(--success);">${EL.escapeHtml(c.right)}</strong>
                              </div>
                              ${c.why ? `<div class="hint" style="margin-top:4px;">${EL.escapeHtml(c.why)}</div>` : ""}
                            </div>`
                          )
                          .join("")}
                      </div>`
                    : ""
                }
                ${
                  l.templates && l.templates.length
                    ? `<div class="stack" style="gap:6px;">
                        <div class="field-label">可直接套用的句型</div>
                        ${l.templates
                          .map(
                            (t) => `<div class="tier-card">
                              <span class="tier-label">${EL.escapeHtml(t.pattern)}</span>
                              <div class="row-between">
                                <span class="tier-text">${EL.escapeHtml(t.example)}</span>
                                <button type="button" class="audio-btn" data-gram-speak="${EL.escapeHtml(t.example)}">${ICON_SPEAKER} 跟读</button>
                              </div>
                              ${t.exampleZh ? `<div class="hint">${EL.escapeHtml(t.exampleZh)}</div>` : ""}
                            </div>`
                          )
                          .join("")}
                      </div>`
                    : ""
                }
              </div>`
            : !isLoadingLesson && !lessonError
              ? `<div class="hint">点击「生成详细讲义」查看结构拆解、中式对比与句型模板；或直接点「开始微测验」。</div>`
              : ""
        }
      </div>

      ${renderQuizSection()}
    `;
  }

  function renderCurrent() {
    if (!rootEl || !isActiveView) return;
    rootEl.innerHTML = activePoint ? renderDetail() : renderOverview();
    bindEvents();
  }

  function bindEvents() {
    if (!rootEl) return;

    rootEl.querySelectorAll("[data-gram-speak]").forEach((btn) => {
      btn.addEventListener("click", () => {
        EL.Speech.speakText(btn.getAttribute("data-gram-speak"));
      });
    });

    const goArtBtn = rootEl.querySelector("#btn-gram-go-article");
    if (goArtBtn) {
      goArtBtn.addEventListener("click", () => {
        EL.App.navigate("vocab");
        EL.Vocab.openSubTab("article");
      });
    }

    const extractBtn = rootEl.querySelector("#btn-gram-extract");
    if (extractBtn && currentArticle) {
      extractBtn.addEventListener("click", () => runExtractForArticle(currentArticle));
    }

    const artSelect = rootEl.querySelector("#gram-article-select");
    if (artSelect) {
      artSelect.addEventListener("change", (e) => {
        const id = e.target.value;
        const found = (EL.Store.getState().articles || []).find((a) => a.id === id);
        if (found) {
          extractRunId += 1;
          isExtracting = false;
          currentArticle = found;
          currentArticleFromStore = true;
          articleTargetWords = Array.isArray(found.targetWords) ? found.targetWords.slice() : [];
          extractError = "";
          extractDroppedCount = 0;
          renderCurrent();
        }
      });
    }

    rootEl.querySelectorAll("[data-open-art-gram]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-open-art-gram");
        const pts = (currentArticle && currentArticle.grammarPoints) || [];
        const hit = pts.find((p) => p.id === id);
        if (hit) openPoint(Object.assign({}, hit, { source: "article" }), false);
      });
    });

    rootEl.querySelectorAll("[data-sent-art-gram]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-sent-art-gram");
        const pts = (currentArticle && currentArticle.grammarPoints) || [];
        const hit = pts.find((p) => p.id === id);
        if (hit) {
          activePoint = Object.assign({}, hit, { source: "article" });
          launchSentenceWithActive();
        }
      });
    });

    rootEl.querySelectorAll("[data-open-map-gram]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-open-map-gram");
        const hit = GRAMMAR_MAP.find((g) => g.id === id);
        if (hit) openPoint(Object.assign({}, hit, { source: "map", sourceSentence: "" }), true);
      });
    });

    const backBtn = rootEl.querySelector("#btn-gram-back");
    if (backBtn) {
      backBtn.addEventListener("click", () => {
        lessonRunId += 1;
        quizRunId += 1;
        activePoint = null;
        activeLesson = null;
        quizQuestions = [];
        renderCurrent();
      });
    }

    const toSentBtn = rootEl.querySelector("#btn-gram-to-sentence");
    if (toSentBtn) toSentBtn.addEventListener("click", launchSentenceWithActive);

    const loadLessonBtn = rootEl.querySelector("#btn-gram-load-lesson");
    if (loadLessonBtn) {
      loadLessonBtn.addEventListener("click", () => loadLessonForActive(Boolean(activeLesson)));
    }

    const startQuizBtn = rootEl.querySelector("#btn-gram-start-quiz");
    if (startQuizBtn) startQuizBtn.addEventListener("click", loadQuizForActive);

    const retryQuizBtn = rootEl.querySelector("#btn-gram-retry-quiz");
    if (retryQuizBtn) retryQuizBtn.addEventListener("click", loadQuizForActive);

    const quizToSentBtn = rootEl.querySelector("#btn-gram-quiz-to-sent");
    if (quizToSentBtn) quizToSentBtn.addEventListener("click", launchSentenceWithActive);

    const quizAgainBtn = rootEl.querySelector("#btn-gram-quiz-again");
    if (quizAgainBtn) quizAgainBtn.addEventListener("click", loadQuizForActive);

    rootEl.querySelectorAll("[data-gram-quiz-opt]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (quizSelected !== null || !quizQuestions[quizIdx]) return;
        const optIdx = Number(btn.getAttribute("data-gram-quiz-opt"));
        const q = quizQuestions[quizIdx];
        const chosen = q.options[optIdx];
        if (chosen === undefined) return;
        quizSelected = chosen;
        const isCorrect = chosen.toLowerCase() === q.answer.toLowerCase();
        try {
          quizLastMeta = await EL.Adaptive.recordGrammarResult(activePoint.id, isCorrect, {
            title: activePoint.title,
            formula: activePoint.formula,
            source: activePoint.source,
            example: q.prompt
          });
          EL.App.updateChrome();
        } catch (err) {
          EL.App.toast((err && err.message) || "语法记录保存失败", "danger");
        }
        renderCurrent();
      });
    });

    const nextQuizBtn = rootEl.querySelector("#btn-gram-quiz-next");
    if (nextQuizBtn) {
      nextQuizBtn.addEventListener("click", () => {
        quizIdx += 1;
        quizSelected = null;
        quizLastMeta = null;
        renderCurrent();
      });
    }
  }

  EL.Grammar = {
    render(container) {
      rootEl = container;
      isActiveView = true;
      renderCurrent();
    },

    openFromArticle(articleObj, opts) {
      const options = opts || {};
      extractRunId += 1;
      lessonRunId += 1;
      quizRunId += 1;
      isExtracting = false;
      isLoadingLesson = false;
      isLoadingQuiz = false;
      currentArticle = articleObj || null;
      const savedList = EL.Store.getState().articles || [];
      currentArticleFromStore = Boolean(
        currentArticle && currentArticle.id && savedList.some((a) => a.id === currentArticle.id)
      );
      articleTargetWords =
        articleObj && Array.isArray(articleObj.targetWords)
          ? articleObj.targetWords.slice()
          : [];
      activePoint = null;
      activeLesson = null;
      lessonError = "";
      quizQuestions = [];
      quizError = "";
      extractError = "";
      extractDroppedCount = 0;
      EL.App.navigate("grammar");
      if (isActiveView && options.autoExtract && currentArticle && (!Array.isArray(currentArticle.grammarPoints) || !currentArticle.grammarPoints.length)) {
        runExtractForArticle(currentArticle);
      }
    },

    getGrammarList() {
      return GRAMMAR_MAP.slice();
    },

    onLeave() {
      isActiveView = false;
      extractRunId += 1;
      lessonRunId += 1;
      quizRunId += 1;
      isExtracting = false;
      isLoadingLesson = false;
      isLoadingQuiz = false;
      if (EL.Speech && typeof EL.Speech.stop === "function") {
        EL.Speech.stop();
      }
    }
  };
})(window);
