(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const ICON_SPEAKER =
    '<svg class="ico-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';

  const BUILTIN_SCENARIOS = [
    {
      mode: "free",
      title: "向同事改约会议时间",
      promptZh: "临时有事，礼貌发消息说明想把原定会议改期。",
      partnerLine: "",
      hintZh: "可尝试用 reschedule / clarify / appreciate 等词。"
    },
    {
      mode: "free",
      title: "下班约朋友喝咖啡",
      promptZh: "快下班了，用轻松口语约同事或朋友去喝杯咖啡。",
      partnerLine: "",
      hintZh: "尽量像日常聊天，不用写成书面语。"
    },
    {
      mode: "free",
      title: "解释为什么没及时回复",
      promptZh: "昨天太忙漏看了消息，自然地向对方致歉并说明情况。",
      partnerLine: "",
      hintZh: "先致歉，再一句话说明原因并给出下一步。"
    },
    {
      mode: "free",
      title: "推荐一部电影或书",
      promptZh: "向朋友推荐最近看过的电影或书，简单说明亮点。",
      partnerLine: "",
      hintZh: "用具体一点的形容词，少用 single very good。"
    },
    {
      mode: "free",
      title: "酒店前台沟通换房",
      promptZh: "入住后发现房间有点吵，礼貌沟通能否换一间。",
      partnerLine: "",
      hintZh: "可以用 Excuse me, would it be possible to..."
    },
    {
      mode: "free",
      title: "周末计划临时调整",
      promptZh: "原计划周末出门，但预报有雨，和同伴商量备选安排。",
      partnerLine: "",
      hintZh: "可以用 Since it looks like rain..."
    },
    {
      mode: "free",
      title: "向朋友道谢",
      promptZh: "朋友昨天帮了你一个忙，发一句自然的感谢消息。",
      partnerLine: "",
      hintZh: "可以试试 I really appreciate you..."
    },
    {
      mode: "free",
      title: "同步项目进展",
      promptZh: "用 1–2 句话汇报：任务遇到小卡点，但已经解决。",
      partnerLine: "",
      hintZh: "突出结果和时间点。"
    },
    {
      mode: "dialogue",
      title: "朋友约晚饭但你在加班",
      promptZh: "对方问你今晚要不要一起吃饭，按实际情况回复。",
      partnerLine: "Hey! A few of us are grabbing dinner at 7. Want to join?",
      hintZh: "去不了的话，先谢谢邀请再改约。"
    },
    {
      mode: "dialogue",
      title: "同事确认截止时间",
      promptZh: "同事发消息核对提交时间，清晰回复对方。",
      partnerLine: "Just checking — do we need to send the final draft by tomorrow noon?",
      hintZh: "可以用 Just to clarify... 或确认并补充一句。"
    },
    {
      mode: "dialogue",
      title: "餐厅点单被问忌口",
      promptZh: "服务员问你有没有食物过敏或忌口，自然作答。",
      partnerLine: "Are there any allergies or dietary preferences I should know about?",
      hintZh: "没有忌口可以说 Nothing really, I'm good with anything."
    },
    {
      mode: "dialogue",
      title: "回应别人的夸奖",
      promptZh: "对方夸你汇报做得很清楚，大方得体地回应。",
      partnerLine: "Your presentation was super clear! You explained the tricky part so well.",
      hintZh: "可以直接收下赞美：Thanks! That means a lot..."
    },
    {
      mode: "dialogue",
      title: "店员问是否需要帮忙",
      promptZh: "在店里逛时店员过来询问，按需回应即可。",
      partnerLine: "Hi there, let me know if you're looking for anything specific!",
      hintZh: "随便看看可以说 I'm just browsing, thanks."
    },
    {
      mode: "dialogue",
      title: "朋友犹豫要不要换工作",
      promptZh: "朋友在纠结新工作机会，给一句简短的看法或鼓励。",
      partnerLine: "I got an offer, but I'm honestly kind of nervous about starting over.",
      hintZh: "可以试试 It's totally normal to feel..., but..."
    },
    {
      mode: "dialogue",
      title: "地铁站确认方向",
      promptZh: "你在站台拿不准方向，回应路人的询问。",
      partnerLine: "You look a bit lost — heading toward downtown or the airport?",
      hintZh: "先道谢，再简单说明要去的地方。"
    }
  ];

  let rootEl = null;
  let mode = "free"; // "free" | "dialogue"
  let targetWords = [];
  let targetGrammar = null;
  let hasInitializedTargets = false;
  let scenarioIndex = 0;
  let customScenario = null;
  let userText = "";
  let isEvaluating = false;
  let isGeneratingScenario = false;
  let lastFeedback = null;
  let lastResultMeta = null;
  let showHistory = false;

  function pickDefaultTargetWords() {
    const today = EL.Store.getTodayWords();
    const weak = EL.Store.getWeakWords(6);
    const all = EL.Store.getAllWords();
    const pool = [];
    const seen = new Set();

    today.concat(weak).concat(all).forEach((w) => {
      if (w && !seen.has(w.key)) {
        seen.add(w.key);
        pool.push(w.word);
      }
    });

    targetWords = pool.slice(0, 3);
  }

  function getActiveScenario() {
    if (customScenario) return customScenario;
    const filtered = BUILTIN_SCENARIOS.filter((s) => s.mode === mode);
    const list = filtered.length ? filtered : BUILTIN_SCENARIOS;
    return list[scenarioIndex % list.length];
  }

  function shuffleScenario() {
    customScenario = null;
    const filtered = BUILTIN_SCENARIOS.filter((s) => s.mode === mode);
    scenarioIndex = (scenarioIndex + 1) % Math.max(1, filtered.length);
  }

  function openWordPickerModal() {
    const all = EL.Store.getAllWords();
    if (!all.length) {
      EL.App.toast("词库暂无单词，可直接自由输入造句！", "warn");
      return;
    }
    const chosen = new Set(targetWords.map((w) => w.toLowerCase()));
    EL.App.openModal(`
      <div class="stack">
        <div class="row-between">
          <h3 style="margin:0;">选择本次造句的目标单词（建议 1–3 个）</h3>
          <button type="button" class="btn btn-sm btn-ghost" id="sent-modal-close">关闭</button>
        </div>
        <div class="chip-list" style="max-height:50vh;overflow-y:auto;">
          ${all
            .map(
              (w) => `<button type="button" class="chip ${chosen.has(w.key) ? "is-selected" : ""}" data-sent-pick="${EL.escapeHtml(w.word)}">${EL.escapeHtml(w.word)} · ${EL.escapeHtml(w.meaning)}</button>`
            )
            .join("")}
        </div>
        <button type="button" class="btn btn-primary" id="sent-modal-confirm">确认使用</button>
      </div>
    `);
    const mr = document.getElementById("modal-root");
    mr.querySelectorAll("[data-sent-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = btn.getAttribute("data-sent-pick");
        if (chosen.has(w.toLowerCase())) {
          chosen.delete(w.toLowerCase());
          btn.classList.remove("is-selected");
        } else {
          chosen.add(w.toLowerCase());
          btn.classList.add("is-selected");
        }
      });
    });
    mr.querySelector("#sent-modal-close").addEventListener("click", () => EL.App.closeModal());
    mr.querySelector("#sent-modal-confirm").addEventListener("click", () => {
      targetWords = all.filter((w) => chosen.has(w.key)).map((w) => w.word).slice(0, 5);
      EL.App.closeModal();
      renderCurrent();
    });
  }

  function renderFeedbackPanel() {
    if (!lastFeedback) return "";
    const fb = lastFeedback;
    const meta = lastResultMeta || { scoreDelta: 0, verifiedUsed: [] };
    const corrections = Array.isArray(fb.corrections) ? fb.corrections : [];
    const tiers = fb.tiers || {};
    const clarityVal =
      typeof fb.clarity === "number" && Number.isFinite(fb.clarity) ? fb.clarity : fb.score;
    const naturalnessVal =
      typeof fb.naturalness === "number" && Number.isFinite(fb.naturalness) ? fb.naturalness : fb.score;

    return `
      <div class="card" style="border-color:var(--primary);">
        <div class="row-between" style="margin-bottom:12px;">
          <div class="row">
            <strong style="font-size:18px;">评分 ${EL.escapeHtml(fb.score)}</strong>
            <span class="tag tag-success">清晰度 ${EL.escapeHtml(clarityVal)}</span>
            <span class="tag">自然度 ${EL.escapeHtml(naturalnessVal)}</span>
          </div>
          <span class="cefr-badge cefr-badge-alt">
            表达 ${meta.scoreDelta >= 0 ? "+" : ""}${meta.scoreDelta} (${meta.cefr ? EL.escapeHtml(meta.cefr.level) : ""})
          </span>
        </div>

        ${
          meta.verifiedUsed && meta.verifiedUsed.length
            ? `<div class="banner" style="padding:10px 12px;margin-bottom:12px;">
                <span>用到了目标词：<strong>${meta.verifiedUsed.map((w) => EL.escapeHtml(w)).join("、")}</strong>（已提升熟练度）</span>
              </div>`
            : ""
        }

        ${
          corrections.length
            ? `<div class="stack" style="margin-bottom:14px;">
                <strong style="font-size:14px;">修改建议</strong>
                ${corrections
                  .map(
                    (c) => `<div class="correction-item">
                      <div>
                        <span style="text-decoration:line-through;color:var(--danger);">${EL.escapeHtml(c.original)}</span>
                        →
                        <strong style="color:var(--success);">${EL.escapeHtml(c.fixed)}</strong>
                        ${c.tagLabel ? `<span class="tag" style="margin-left:6px;">${EL.escapeHtml(c.tagLabel)}</span>` : ""}
                      </div>
                      <div class="hint" style="margin-top:4px;">${EL.escapeHtml(c.reason)}</div>
                    </div>`
                  )
                  .join("")}
              </div>`
            : `<div class="tag tag-success" style="margin-bottom:12px;">语法和搭配准确，没有明显问题</div>`
        }

        <div class="stack">
          <strong style="font-size:14px;">参考改写</strong>

          ${
            tiers.minimal
              ? `<div class="tier-card">
                  <div class="row-between">
                    <span class="tier-label">最小修改</span>
                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(tiers.minimal)}">${ICON_SPEAKER} 跟读</button>
                  </div>
                  <div class="tier-text">${EL.escapeHtml(tiers.minimal)}</div>
                </div>`
              : ""
          }

          ${
            tiers.casual
              ? `<div class="tier-card">
                  <div class="row-between">
                    <span class="tier-label">日常口语</span>
                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(tiers.casual)}">${ICON_SPEAKER} 跟读</button>
                  </div>
                  <div class="tier-text">${EL.escapeHtml(tiers.casual)}</div>
                </div>`
              : ""
          }

          ${
            tiers.polished
              ? `<div class="tier-card">
                  <div class="row-between">
                    <span class="tier-label">更正式</span>
                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(tiers.polished)}">${ICON_SPEAKER} 跟读</button>
                  </div>
                  <div class="tier-text">${EL.escapeHtml(tiers.polished)}</div>
                </div>`
              : ""
          }
        </div>

        ${
          fb.nativeTip
            ? `<div class="example-box" style="margin-top:12px;">
                <strong>表达差异：</strong>${EL.escapeHtml(fb.nativeTip)}
              </div>`
            : ""
        }

        ${
          fb.memoryNote
            ? `<div class="hint" style="margin-top:8px;">已记入备忘：${EL.escapeHtml(fb.memoryNote)}</div>`
            : ""
        }

        <div class="row-between" style="margin-top:14px;">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-retry-sentence">重写一次</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-next-sentence">换下一题</button>
        </div>
      </div>
    `;
  }

  function markPlayingBtn(btn) {
    document.querySelectorAll(".audio-btn.is-playing").forEach((b) => b.classList.remove("is-playing"));
    if (!btn) return () => {};
    btn.classList.add("is-playing");
    return () => btn.classList.remove("is-playing");
  }

  function renderCurrent() {
    if (!rootEl) return;
    if (EL.Store.getAllWords().length === 0) {
      targetWords = [];
      lastFeedback = null;
      lastResultMeta = null;
      hasInitializedTargets = false;
    } else if (!hasInitializedTargets) {
      hasInitializedTargets = true;
      if (!targetWords.length) pickDefaultTargetWords();
    } else {
      targetWords = targetWords.filter((w) => Boolean(EL.Store.getWord(w)));
    }

    const scenario = getActiveScenario();
    const outCefr = EL.Adaptive.scoreToCEFR(EL.Store.getState().profile.outputScore);
    const logs = EL.Store.getState().sentenceLogs || [];

    rootEl.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">造句</h1>
          <p class="page-sub">结合刚学的词在日常语境里练习表达</p>
        </div>
        <span class="cefr-badge cefr-badge-alt">表达 ${EL.escapeHtml(outCefr.level)} (${outCefr.score})</span>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
          <div class="chip-list">
            <button type="button" class="chip ${mode === "free" ? "is-selected" : ""}" data-sent-mode="free">情景造句</button>
            <button type="button" class="chip ${mode === "dialogue" ? "is-selected" : ""}" data-sent-mode="dialogue">对话回复</button>
          </div>
          <div class="row">
            <button type="button" class="btn btn-sm btn-ghost" id="btn-shuffle-words">换一组词</button>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-pick-sent-words">选词</button>
          </div>
        </div>

        <div class="field" style="margin-bottom:12px;">
          <span class="field-label">参考词（点击听发音，不必全用）</span>
          <div class="chip-list">
            ${
              targetWords.length
                ? targetWords
                    .map((w) => {
                      const rec = EL.Store.getWord(w);
                      return `<span class="tag">
                        <button type="button" style="border:0;background:none;padding:0;font-weight:700;display:inline-flex;align-items:center;gap:4px;" data-speak-target="${EL.escapeHtml(w)}">
                          ${ICON_SPEAKER} ${EL.escapeHtml(w)}
                        </button>
                        ${rec ? `<span class="hint">${EL.escapeHtml(rec.meaning)}</span>` : ""}
                        <button type="button" style="border:0;background:none;padding:0 2px;font-weight:800;" data-rm-sent-word="${EL.escapeHtml(w)}" aria-label="移除">×</button>
                      </span>`;
                    })
                    .join("")
                : `<span class="hint">自由发挥模式（未限定目标词）</span>`
            }
          </div>
        </div>

        ${
          targetGrammar && targetGrammar.title
            ? `<div class="grammar-target-box" style="margin-bottom:12px;">
                <div class="row-between">
                  <div>
                    <span class="tag tag-success" style="margin-right:6px;">目标语法</span>
                    <strong>${EL.escapeHtml(targetGrammar.title)}</strong>
                  </div>
                  <button type="button" class="btn btn-sm btn-ghost" id="btn-rm-sent-grammar" aria-label="移除目标语法">×</button>
                </div>
                ${targetGrammar.formula ? `<div class="hint" style="margin-top:4px;">公式：${EL.escapeHtml(targetGrammar.formula)}</div>` : ""}
                ${targetGrammar.template ? `<div class="hint" style="margin-top:2px;">模板：${EL.escapeHtml(targetGrammar.template)}</div>` : ""}
              </div>`
            : ""
        }

        <div class="scenario-box">
          <div class="row-between">
            <strong>${EL.escapeHtml(scenario.title)}</strong>
            <div class="row">
              <button type="button" class="btn btn-sm btn-ghost" id="btn-next-builtin">换一个</button>
              <button type="button" class="btn btn-sm btn-soft" id="btn-ai-scenario" ${isGeneratingScenario ? "disabled" : ""}>
                ${isGeneratingScenario ? '<span class="spinner"></span>' : "按词定制"}
              </button>
            </div>
          </div>
          <div style="margin-top:6px;">${EL.escapeHtml(scenario.promptZh)}</div>
          ${
            scenario.partnerLine
              ? `<div class="example-box" style="margin-top:8px;">
                  <div class="row-between">
                    <span><strong>对方说：</strong>"${EL.escapeHtml(scenario.partnerLine)}"</span>
                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(scenario.partnerLine)}">${ICON_SPEAKER} 听对方说</button>
                  </div>
                </div>`
              : ""
          }
          ${scenario.hintZh ? `<div class="hint" style="margin-top:6px;">提示：${EL.escapeHtml(scenario.hintZh)}</div>` : ""}
        </div>

        <div class="stack" style="margin-top:12px;">
          <textarea
            id="sentence-input"
            class="textarea"
            placeholder="用 1–2 句英文写下来（手机可直接语音输入）"
          >${EL.escapeHtml(userText)}</textarea>
          <div class="row-between">
            <span class="hint">提交后会自动记录常错的地方</span>
            <button type="button" class="btn btn-primary" id="btn-submit-sentence" ${isEvaluating ? "disabled" : ""}>
              ${isEvaluating ? '<span class="spinner"></span> 批改中...' : "提交批改 (Ctrl+Enter)"}
            </button>
          </div>
        </div>
      </div>

      ${renderFeedbackPanel()}

      ${
        logs.length
          ? `<div class="card" style="margin-top:14px;">
              <div class="row-between">
                <strong>历史记录 (${logs.length})</strong>
                <button type="button" class="btn btn-sm btn-ghost" id="btn-toggle-history">${showHistory ? "收起" : "展开"}</button>
              </div>
              ${
                showHistory
                  ? `<div class="stack" style="margin-top:10px;">
                      ${logs
                        .slice(0, 10)
                        .map(
                          (l) => `<div class="example-box">
                            <div class="row-between">
                              <span class="tag">${EL.escapeHtml(l.scenarioTitle || "造句")} · ${EL.escapeHtml(l.score)}分</span>
                              <span class="hint">${EL.escapeHtml(EL.todayStr(new Date(l.createdAt)))}</span>
                            </div>
                            <div style="margin-top:6px;"><strong>你的句子：</strong>${EL.escapeHtml(l.userInput)}</div>
                            ${
                              l.casual
                                ? `<div class="row-between" style="margin-top:4px;">
                                    <span style="color:var(--success);"><strong>口语参考：</strong>${EL.escapeHtml(l.casual)}</span>
                                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(l.casual)}">${ICON_SPEAKER}</button>
                                  </div>`
                                : ""
                            }
                          </div>`
                        )
                        .join("")}
                    </div>`
                  : ""
              }
            </div>`
          : ""
      }
    `;

    bindEvents();
  }

  function bindEvents() {
    if (!rootEl) return;

    rootEl.querySelectorAll("[data-speak-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const clear = markPlayingBtn(btn);
        EL.Speech.speakWord(btn.getAttribute("data-speak-target"), null, clear);
      });
    });

    rootEl.querySelectorAll("[data-speak-sentence]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const clear = markPlayingBtn(btn);
        EL.Speech.speakText(btn.getAttribute("data-speak-sentence"), null, clear);
      });
    });

    rootEl.querySelectorAll("[data-sent-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        mode = btn.getAttribute("data-sent-mode");
        customScenario = null;
        scenarioIndex = 0;
        lastFeedback = null;
        renderCurrent();
      });
    });

    rootEl.querySelectorAll("[data-rm-sent-word]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = btn.getAttribute("data-rm-sent-word");
        targetWords = targetWords.filter((item) => item !== w);
        renderCurrent();
      });
    });

    const shuffleBtn = rootEl.querySelector("#btn-shuffle-words");
    if (shuffleBtn) {
      shuffleBtn.addEventListener("click", () => {
        const all = EL.Store.getAllWords();
        if (!all.length) return EL.App.toast("词库暂无单词", "warn");
        const shuffled = all.slice().sort(() => Math.random() - 0.5);
        targetWords = shuffled.slice(0, 3).map((w) => w.word);
        renderCurrent();
      });
    }

    const pickBtn = rootEl.querySelector("#btn-pick-sent-words");
    if (pickBtn) pickBtn.addEventListener("click", openWordPickerModal);

    const rmGramBtn = rootEl.querySelector("#btn-rm-sent-grammar");
    if (rmGramBtn) {
      rmGramBtn.addEventListener("click", () => {
        targetGrammar = null;
        renderCurrent();
      });
    }

    const nextBuiltinBtn = rootEl.querySelector("#btn-next-builtin");
    if (nextBuiltinBtn) {
      nextBuiltinBtn.addEventListener("click", () => {
        shuffleScenario();
        lastFeedback = null;
        renderCurrent();
      });
    }

    const aiScenarioBtn = rootEl.querySelector("#btn-ai-scenario");
    if (aiScenarioBtn) {
      aiScenarioBtn.addEventListener("click", async () => {
        if (isGeneratingScenario) return;
        isGeneratingScenario = true;
        renderCurrent();
        try {
          customScenario = await EL.LLM.generateScenario({ targetWords, mode });
          lastFeedback = null;
          EL.App.toast("已生成新情景", "success");
        } catch (err) {
          EL.App.toast(err.message || "场景生成失败", "danger");
        } finally {
          isGeneratingScenario = false;
          renderCurrent();
        }
      });
    }

    const textarea = rootEl.querySelector("#sentence-input");
    if (textarea) {
      textarea.addEventListener("input", (e) => {
        userText = e.target.value;
      });
      textarea.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          const btn = rootEl.querySelector("#btn-submit-sentence");
          if (btn && !btn.disabled) btn.click();
        }
      });
    }

    const submitBtn = rootEl.querySelector("#btn-submit-sentence");
    if (submitBtn) {
      submitBtn.addEventListener("click", async () => {
        const text = (userText || "").trim();
        if (!text) {
          EL.App.toast("请先写一句英文再提交", "warn");
          return;
        }
        if (isEvaluating) return;
        isEvaluating = true;
        renderCurrent();
        try {
          const scenario = getActiveScenario();
          const feedback = await EL.LLM.evaluateSentence({
            userInput: text,
            targetWords,
            scenario,
            mode,
            targetGrammar
          });
          const meta = await EL.Adaptive.recordSentenceResult(feedback, targetWords);
          await EL.Store.addSentenceLog({
            mode,
            scenarioTitle: scenario.title,
            targetWords: targetWords.slice(),
            userInput: text,
            score: feedback.score,
            casual: feedback.tiers && feedback.tiers.casual
          });
          lastFeedback = feedback;
          lastResultMeta = meta;
          EL.App.updateChrome();
          EL.App.toast("批改完成", "success");
        } catch (err) {
          EL.App.toast(err.message || "批改失败", "danger");
        } finally {
          isEvaluating = false;
          renderCurrent();
        }
      });
    }

    const retryBtn = rootEl.querySelector("#btn-retry-sentence");
    if (retryBtn) {
      retryBtn.addEventListener("click", () => {
        userText = "";
        lastFeedback = null;
        renderCurrent();
        const ta = rootEl.querySelector("#sentence-input");
        if (ta) ta.focus();
      });
    }

    const nextSentBtn = rootEl.querySelector("#btn-next-sentence");
    if (nextSentBtn) {
      nextSentBtn.addEventListener("click", () => {
        userText = "";
        lastFeedback = null;
        shuffleScenario();
        renderCurrent();
      });
    }

    const histBtn = rootEl.querySelector("#btn-toggle-history");
    if (histBtn) {
      histBtn.addEventListener("click", () => {
        showHistory = !showHistory;
        renderCurrent();
      });
    }
  }

  EL.Sentence = {
    render(container) {
      rootEl = container;
      renderCurrent();
    },

    launchWithWords(wordKeys) {
      const resolved = (wordKeys || [])
        .map((k) => {
          const w = EL.Store.getWord(k);
          return w ? w.word : String(k || "").trim();
        })
        .filter(Boolean);
      hasInitializedTargets = true;
      if (resolved.length) {
        targetWords = resolved.slice(0, 4);
      }
      targetGrammar = null;
      lastFeedback = null;
      EL.App.navigate("sentence");
    },

    launchWithGrammar(grammarPoint, wordKeys) {
      const resolved = (wordKeys || [])
        .map((k) => {
          const w = EL.Store.getWord(k);
          return w ? w.word : String(k || "").trim();
        })
        .filter(Boolean);
      hasInitializedTargets = true;
      if (resolved.length) {
        targetWords = resolved.slice(0, 4);
      }
      targetGrammar = grammarPoint && grammarPoint.title
        ? {
            id: String(grammarPoint.id || "").trim(),
            title: String(grammarPoint.title).trim(),
            formula: String(grammarPoint.formula || "").trim(),
            template: String(grammarPoint.template || "").trim(),
            sourceSentence: String(grammarPoint.sourceSentence || "").trim()
          }
        : null;
      lastFeedback = null;
      EL.App.navigate("sentence");
    }
  };
})(window);
