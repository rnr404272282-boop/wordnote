(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const BUILTIN_SCENARIOS = [
    {
      mode: "free",
      title: "向同事改约会议时间",
      promptZh: "临时有紧急事项，请礼貌发消息说明想把原定会议改期。",
      partnerLine: "",
      hintZh: "可尝试结合 reschedule / clarify / appreciate 等词。"
    },
    {
      mode: "free",
      title: "咖啡店顺便邀约朋友",
      promptZh: "快下班了，用轻松口语约同事或朋友去喝杯咖啡聊两句。",
      partnerLine: "",
      hintZh: "越口语越自然，不用像书面作文。"
    },
    {
      mode: "free",
      title: "解释为什么没及时回复",
      promptZh: "昨天太忙漏看了消息，今天诚恳又自然地向对方致歉并说明情况。",
      partnerLine: "",
      hintZh: "可先致歉，再一句话说明原因并给出下一步。"
    },
    {
      mode: "free",
      title: "推荐一部喜欢的电影或书",
      promptZh: "向外国朋友安利一部最近看过的好片/好书，说明亮点。",
      partnerLine: "",
      hintZh: "多用具体的感受词，少用单一的 very good。"
    },
    {
      mode: "free",
      title: "酒店前台反馈小问题",
      promptZh: "入住酒店发现房间有点吵或空调声音大，礼貌沟通能否换一间。",
      partnerLine: "",
      hintZh: "礼貌开场：Excuse me, would it be possible to..."
    },
    {
      mode: "free",
      title: "周末计划临时调整",
      promptZh: "原本打算周末去郊游，但看天气预报有雨，发消息和同伴商量备选计划。",
      partnerLine: "",
      hintZh: "可以用 Since it looks like rain..."
    },
    {
      mode: "free",
      title: "向朋友表达感谢",
      promptZh: "朋友昨天帮你解决了一个麻烦，发一句真诚接地气的感谢信息。",
      partnerLine: "",
      hintZh: "试试 I really appreciate you..."
    },
    {
      mode: "free",
      title: "向老板同步项目进展",
      promptZh: "用 1-2 句简洁的话汇报：任务遇到点小卡点，但最终已经推进解决。",
      partnerLine: "",
      hintZh: "突出结果与时间点，语气专业自信。"
    },
    {
      mode: "dialogue",
      title: "朋友邀你晚饭但你在加班",
      promptZh: "对方问你今晚要不要一起吃饭，请自然地回应你的真实情况。",
      partnerLine: "Hey! A few of us are grabbing dinner at 7. Want to join?",
      hintZh: "如果去不了，先感谢邀请再提议改天。"
    },
    {
      mode: "dialogue",
      title: "同事确认截止日期",
      promptZh: "同事发来消息核对方案提交时间，请清晰回复并补充提示。",
      partnerLine: "Just checking — do we need to send the final draft by tomorrow noon?",
      hintZh: "可以用 Just to clarify... 或确认并给一句安心的回复。"
    },
    {
      mode: "dialogue",
      title: "餐厅点单被问忌口",
      promptZh: "服务员问你对食物有没有过敏或特别要求，请自然回答。",
      partnerLine: "Are there any allergies or dietary preferences I should know about?",
      hintZh: "如无忌口可说 Nothing really, I'm good with anything."
    },
    {
      mode: "dialogue",
      title: "老外夸你的英语/工作做得好",
      promptZh: "别只会说 No, no, my English is poor，试着大方得体地回应赞美。",
      partnerLine: "Your presentation was super clear! You explained the tricky part so well.",
      hintZh: "大方收下夸奖：Thanks! That means a lot..."
    },
    {
      mode: "dialogue",
      title: "客服/店员问是否需要帮忙",
      promptZh: "你在店里逛，店员过来询问是否需要协助，按需求回应。",
      partnerLine: "Hi there, let me know if you're looking for anything specific!",
      hintZh: "只是随便看看可以说 I'm just browsing, thanks!"
    },
    {
      mode: "dialogue",
      title: "朋友犹豫要不要换工作",
      promptZh: "朋友向你倾诉选择困难，请给出简短的鼓励或建议。",
      partnerLine: "I got an offer, but I'm honestly kind of nervous about starting over.",
      hintZh: "试试 It's totally normal to feel..., but..."
    },
    {
      mode: "dialogue",
      title: "旅行问路或确认乘车方向",
      promptZh: "你在地铁站拿不准方向，回应好心路人的询问。",
      partnerLine: "You look a bit lost — heading toward downtown or the airport?",
      hintZh: "先说谢谢，再简洁说明目的地。"
    }
  ];

  let rootEl = null;
  let mode = "free"; // "free" | "dialogue"
  let targetWords = [];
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
            <strong style="font-size:18px;">综合评分 ${EL.escapeHtml(fb.score)}</strong>
            <span class="tag tag-success">清晰度 ${EL.escapeHtml(clarityVal)}</span>
            <span class="tag">地道度 ${EL.escapeHtml(naturalnessVal)}</span>
          </div>
          <span class="cefr-badge cefr-badge-alt">
            输出能力 ${meta.scoreDelta >= 0 ? "+" : ""}${meta.scoreDelta} (${meta.cefr ? EL.escapeHtml(meta.cefr.level) : ""})
          </span>
        </div>

        ${
          meta.verifiedUsed && meta.verifiedUsed.length
            ? `<div class="banner" style="padding:10px 12px;margin-bottom:12px;">
                <span>🎯 成功实战应用目标词：<strong>${meta.verifiedUsed.map((w) => EL.escapeHtml(w)).join("、")}</strong>（已提升掌握度！）</span>
              </div>`
            : ""
        }

        ${
          corrections.length
            ? `<div class="stack" style="margin-bottom:14px;">
                <strong style="font-size:14px;">🔍 纠错与易错归档</strong>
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
            : `<div class="tag tag-success" style="margin-bottom:12px;">✅ 语法与搭配很准确，没有硬伤！</div>`
        }

        <div class="stack">
          <strong style="font-size:14px;">🚀 三档地道升级表达（点🔊跟读张嘴练）</strong>

          ${
            tiers.minimal
              ? `<div class="tier-card">
                  <div class="row-between">
                    <span class="tier-label">1. 最小纠错版（保留你的原句框架）</span>
                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(tiers.minimal)}">🔊 跟读</button>
                  </div>
                  <div class="tier-text">${EL.escapeHtml(tiers.minimal)}</div>
                </div>`
              : ""
          }

          ${
            tiers.casual
              ? `<div class="tier-card">
                  <div class="row-between">
                    <span class="tier-label">2. 地道口语版（Native Casual · 最推荐日常张嘴说）</span>
                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(tiers.casual)}">🔊 跟读</button>
                  </div>
                  <div class="tier-text">${EL.escapeHtml(tiers.casual)}</div>
                </div>`
              : ""
          }

          ${
            tiers.polished
              ? `<div class="tier-card">
                  <div class="row-between">
                    <span class="tier-label">3. 进阶得体版（Polished · 邮件/职场可用）</span>
                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(tiers.polished)}">🔊 跟读</button>
                  </div>
                  <div class="tier-text">${EL.escapeHtml(tiers.polished)}</div>
                </div>`
              : ""
          }
        </div>

        ${
          fb.nativeTip
            ? `<div class="example-box" style="margin-top:12px;">
                <strong>💡 老外思维点拨：</strong>${EL.escapeHtml(fb.nativeTip)}
              </div>`
            : ""
        }

        ${
          fb.memoryNote
            ? `<div class="hint" style="margin-top:8px;">🧠 已写入个人记忆本：${EL.escapeHtml(fb.memoryNote)}</div>`
            : ""
        }

        <div class="row-between" style="margin-top:14px;">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-retry-sentence">🔁 换个地道说法重写一次</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-next-sentence">下一题场景 →</button>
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
          <h1 class="page-title">造句实战 · 告别哑巴英语</h1>
          <p class="page-sub">把刚学的词直接放到真实情景里开口/写出来，AI 私教逐级润色</p>
        </div>
        <span class="cefr-badge cefr-badge-alt">输出能力 ${EL.escapeHtml(outCefr.level)} (${outCefr.score})</span>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
          <div class="chip-list">
            <button type="button" class="chip ${mode === "free" ? "is-selected" : ""}" data-sent-mode="free">✍️ 自由场景造句</button>
            <button type="button" class="chip ${mode === "dialogue" ? "is-selected" : ""}" data-sent-mode="dialogue">💬 情景对话回复</button>
          </div>
          <div class="row">
            <button type="button" class="btn btn-sm btn-ghost" id="btn-shuffle-words">🎲 换一组词</button>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-pick-sent-words">自选单词</button>
          </div>
        </div>

        <div class="field" style="margin-bottom:12px;">
          <span class="field-label">建议用上这些词（点击可听发音，不强求全用完）：</span>
          <div class="chip-list">
            ${
              targetWords.length
                ? targetWords
                    .map((w) => {
                      const rec = EL.Store.getWord(w);
                      return `<span class="tag">
                        <button type="button" style="border:0;background:none;padding:0;font-weight:700;" data-speak-target="${EL.escapeHtml(w)}">
                          🔊 ${EL.escapeHtml(w)}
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

        <div class="scenario-box">
          <div class="row-between">
            <strong>📌 ${EL.escapeHtml(scenario.title)}</strong>
            <div class="row">
              <button type="button" class="btn btn-sm btn-ghost" id="btn-next-builtin">换预设情景</button>
              <button type="button" class="btn btn-sm btn-soft" id="btn-ai-scenario" ${isGeneratingScenario ? "disabled" : ""}>
                ${isGeneratingScenario ? '<span class="spinner"></span>' : "✨ AI 定制情景"}
              </button>
            </div>
          </div>
          <div style="margin-top:6px;">${EL.escapeHtml(scenario.promptZh)}</div>
          ${
            scenario.partnerLine
              ? `<div class="example-box" style="margin-top:8px;">
                  <div class="row-between">
                    <span><strong>对方说：</strong>"${EL.escapeHtml(scenario.partnerLine)}"</span>
                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(scenario.partnerLine)}">🔊 听对方说</button>
                  </div>
                </div>`
              : ""
          }
          ${scenario.hintZh ? `<div class="hint" style="margin-top:6px;">💡 ${EL.escapeHtml(scenario.hintZh)}</div>` : ""}
        </div>

        <div class="stack" style="margin-top:12px;">
          <textarea
            id="sentence-input"
            class="textarea"
            placeholder="写出你想说的英文（1–2 句即可）。手机端可直接点键盘麦克风语音转文字「说」出来！"
          >${EL.escapeHtml(userText)}</textarea>
          <div class="row-between">
            <span class="hint">别怕犯错！语法、介词、中式直译都会被记进个人易错画像。</span>
            <button type="button" class="btn btn-primary" id="btn-submit-sentence" ${isEvaluating ? "disabled" : ""}>
              ${isEvaluating ? '<span class="spinner"></span> AI 私教批改中...' : "🚀 提交给 AI 批改 (Ctrl+Enter)"}
            </button>
          </div>
        </div>
      </div>

      ${renderFeedbackPanel()}

      ${
        logs.length
          ? `<div class="card" style="margin-top:14px;">
              <div class="row-between">
                <strong>📜 近期造句实战记录 (${logs.length})</strong>
                <button type="button" class="btn btn-sm btn-ghost" id="btn-toggle-history">${showHistory ? "收起" : "展开查看"}</button>
              </div>
              ${
                showHistory
                  ? `<div class="stack" style="margin-top:10px;">
                      ${logs
                        .slice(0, 10)
                        .map(
                          (l) => `<div class="example-box">
                            <div class="row-between">
                              <span class="tag">${EL.escapeHtml(l.scenarioTitle || "情景造句")} · ${EL.escapeHtml(l.score)}分</span>
                              <span class="hint">${EL.escapeHtml(EL.todayStr(new Date(l.createdAt)))}</span>
                            </div>
                            <div style="margin-top:6px;"><strong>你的表达：</strong>${EL.escapeHtml(l.userInput)}</div>
                            ${
                              l.casual
                                ? `<div class="row-between" style="margin-top:4px;">
                                    <span style="color:var(--success);"><strong>地道参考：</strong>${EL.escapeHtml(l.casual)}</span>
                                    <button type="button" class="audio-btn" data-speak-sentence="${EL.escapeHtml(l.casual)}">🔊</button>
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
          EL.App.toast("已生成专属场景", "success");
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
            mode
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
          EL.App.toast("批改完成，已同步更新个人记忆！", "success");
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
      lastFeedback = null;
      EL.App.navigate("sentence");
    }
  };
})(window);
