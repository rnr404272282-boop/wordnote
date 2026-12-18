(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  let currentView = "dashboard"; // "dashboard" | "vocab" | "sentence" | "settings"
  let isTestingApi = false;
  let apiTestMessage = "";
  let showApiKey = false;

  const VIEW_TITLES = {
    dashboard: "今日学习",
    vocab: "单词与短文",
    sentence: "造句实战",
    settings: "记忆与设置"
  };

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
  }

  function updateChrome() {
    const state = EL.Store.getState();
    const vocabCefr = EL.Adaptive.scoreToCEFR(state.profile.vocabScore);
    const outCefr = EL.Adaptive.scoreToCEFR(state.profile.outputScore);

    const sbVocab = document.getElementById("sb-vocab-cefr");
    const sbOut = document.getElementById("sb-output-cefr");
    if (sbVocab) sbVocab.textContent = vocabCefr.level;
    if (sbOut) sbOut.textContent = outCefr.level;

    const isUK = state.settings.accent === "en-GB";
    const sbAcc = document.getElementById("sb-accent-label");
    const tbAcc = document.getElementById("tb-accent-label");
    if (sbAcc) sbAcc.textContent = isUK ? "🇬🇧 英式" : "🇺🇸 美式";
    if (tbAcc) tbAcc.textContent = isUK ? "🇬🇧 UK" : "🇺🇸 US";

    const tbTitle = document.getElementById("topbar-title");
    if (tbTitle) tbTitle.textContent = VIEW_TITLES[currentView] || "LexiFlow";

    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-nav") === currentView);
    });
  }

  function toast(message, type) {
    const root = document.getElementById("toast-root");
    if (!root) return;
    const el = document.createElement("div");
    el.className = `toast ${type ? "toast-" + type : ""}`;
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3200);
  }

  function openModal(html) {
    const modalRoot = document.getElementById("modal-root");
    if (!modalRoot) return;
    modalRoot.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true">${html}</div>`;
    modalRoot.hidden = false;
  }

  function closeModal() {
    const modalRoot = document.getElementById("modal-root");
    if (!modalRoot) return;
    modalRoot.hidden = true;
    modalRoot.innerHTML = "";
  }

  /* ---------------- DASHBOARD VIEW ---------------- */
  function renderDashboard(container) {
    const state = EL.Store.getState();
    const settings = state.settings;
    const profile = state.profile;
    const vocabCefr = EL.Adaptive.scoreToCEFR(profile.vocabScore);
    const outCefr = EL.Adaptive.scoreToCEFR(profile.outputScore);

    const allWords = EL.Store.getAllWords();
    const todayWords = EL.Store.getTodayWords();
    const dueWords = EL.Store.getDueWords();
    const topWeak = EL.Adaptive.getTopWeakTags(4);
    const notes = profile.memoryNotes || [];
    const needsApi = !settings.apiKey && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(settings.apiBaseUrl || "");

    container.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">今日学习闭环</h1>
          <p class="page-sub">学新词 → 复习听写 → 今日词阅读 → 造句实战</p>
        </div>
        <span class="tag tag-success">🔥 连续学习 ${EL.escapeHtml(profile.streakDays || 0)} 天</span>
      </div>

      ${
        needsApi
          ? `<div class="banner banner-warn">
              <div>
                <strong>接入你的 OpenAI 兼容 API 即可开始智能出词与造句批改</strong>
                <div class="hint">密钥仅保存在你当前设备的本地浏览器中，不经过任何第三方中转。</div>
              </div>
              <div class="row">
                ${!allWords.length ? `<button type="button" class="btn btn-sm btn-ghost" id="btn-dash-sample">载入离线示例体验</button>` : ""}
                <button type="button" class="btn btn-sm btn-primary" id="btn-dash-go-api">去配置 API →</button>
              </div>
            </div>`
          : ""
      }

      <div class="grid-2" style="margin-bottom:14px;">
        <div class="card">
          <div class="row-between" style="margin-bottom:8px;">
            <strong>📚 词汇动态难度</strong>
            <span class="cefr-badge">${EL.escapeHtml(vocabCefr.label)}</span>
          </div>
          <div class="progress-track" style="margin-bottom:6px;">
            <div class="progress-fill" style="width:${vocabCefr.score}%"></div>
          </div>
          <div class="row-between hint">
            <span>能力值 ${vocabCefr.score}/100</span>
            <span>词库 ${allWords.length} 词 · 待复习 ${dueWords.length} 词</span>
          </div>
        </div>

        <div class="card">
          <div class="row-between" style="margin-bottom:8px;">
            <strong>💬 输出造句难度</strong>
            <span class="cefr-badge cefr-badge-alt">${EL.escapeHtml(outCefr.label)}</span>
          </div>
          <div class="progress-track" style="margin-bottom:6px;">
            <div class="progress-fill progress-fill-success" style="width:${outCefr.score}%"></div>
          </div>
          <div class="row-between hint">
            <span>能力值 ${outCefr.score}/100</span>
            <span>今日已学 ${todayWords.length} 词 · 累计造句 ${state.sentenceLogs.length} 次</span>
          </div>
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:14px;">
        <button type="button" class="action-card" data-dash-vocab="learn">
          <span class="action-step">Step 1 · 输入</span>
          <span class="action-title">✨ 学习今日新词</span>
          <span class="action-desc">按场景与实时水平批量出词</span>
        </button>
        <button type="button" class="action-card" data-dash-vocab="review">
          <span class="action-step">Step 2 · 巩固</span>
          <span class="action-title">🧠 复习 (${dueWords.length}) & 听写</span>
          <span class="action-desc">零 Token 间隔重复与拼写纠错</span>
        </button>
        <button type="button" class="action-card" data-dash-vocab="article">
          <span class="action-step">Step 3 · 消化</span>
          <span class="action-title">📰 生成今日短文</span>
          <span class="action-desc">今日单词串成地道短文高亮阅读</span>
        </button>
        <button type="button" class="action-card" data-dash-nav="sentence">
          <span class="action-step">Step 4 · 输出</span>
          <span class="action-title">💬 造句实战</span>
          <span class="action-desc">拒绝哑巴英语，AI 三档地道润色</span>
        </button>
      </div>

      <div class="card">
        <div class="card-title">
          <span>🧠 个人易错点与记忆画像</span>
          <button type="button" class="btn btn-sm btn-ghost" data-dash-nav="settings">管理记忆</button>
        </div>
        <div class="grid-2">
          <div>
            <div class="field-label" style="margin-bottom:6px;">高频薄弱标签</div>
            <div class="chip-list">
              ${
                topWeak.length
                  ? topWeak
                      .map((t) => `<span class="tag tag-danger">${EL.escapeHtml(t.label)} (${EL.escapeHtml(t.count)})</span>`)
                      .join("")
                  : `<span class="hint">暂无易错记录，练习后会自动沉淀。</span>`
              }
            </div>
          </div>
          <div>
            <div class="field-label" style="margin-bottom:6px;">AI 私教长期备忘</div>
            ${
              notes.length
                ? `<div class="stack" style="gap:4px;">
                    ${notes
                      .slice(-3)
                      .map((n) => `<div class="hint">• ${EL.escapeHtml(n)}</div>`)
                      .join("")}
                  </div>`
                : `<div class="hint">造句批改时会自动记录你的典型表达习惯。</div>`
            }
          </div>
        </div>
      </div>

      ${
        !allWords.length && !needsApi
          ? `<div style="text-align:center;margin-top:14px;">
              <button type="button" class="btn btn-sm btn-ghost" id="btn-dash-sample">想先离线体验？点击加载 6 个高频示例词</button>
            </div>`
          : ""
      }
    `;

    container.querySelectorAll("[data-dash-vocab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sub = btn.getAttribute("data-dash-vocab");
        currentView = "vocab";
        updateChrome();
        EL.Vocab.render(document.getElementById("view-root"), sub);
      });
    });

    container.querySelectorAll("[data-dash-nav]").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.getAttribute("data-dash-nav")));
    });

    const goApiBtn = container.querySelector("#btn-dash-go-api");
    if (goApiBtn) goApiBtn.addEventListener("click", () => navigate("settings"));

    const sampleBtn = container.querySelector("#btn-dash-sample");
    if (sampleBtn) {
      sampleBtn.addEventListener("click", async () => {
        const n = await EL.Store.loadSampleData();
        updateChrome();
        toast(`已加载 ${n} 个示例词与 1 篇示例短文，现在即可体验复习/听写/阅读/造句！`, "success");
        renderDashboard(container);
      });
    }
  }

  /* ---------------- SETTINGS & MEMORY VIEW ---------------- */
  function renderSettings(container) {
    const state = EL.Store.getState();
    const s = state.settings;
    const p = state.profile;
    const vocabCefr = EL.Adaptive.scoreToCEFR(p.vocabScore);
    const weakEntries = Object.entries(p.weakTags || {});
    const diag = EL.Speech.getVoiceDiagnostics();

    container.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">记忆与设置</h1>
          <p class="page-sub">API 接口、英/美发音偏好、易错点记忆管理、本地导入导出</p>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>🔌 OpenAI 兼容 API 配置</span></div>
        <div class="stack">
          <div class="field">
            <span class="field-label">快捷预设（点击自动填入端点与推荐模型）</span>
            <div class="chip-list">
              ${EL.LLM.API_PRESETS.map(
                (pr) => `<button type="button" class="chip" data-preset="${EL.escapeHtml(pr.id)}" title="${EL.escapeHtml(pr.note)}">${EL.escapeHtml(pr.name)}</button>`
              ).join("")}
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label class="field-label" for="set-baseurl">Base URL</label>
              <input id="set-baseurl" class="input" type="url" value="${EL.escapeHtml(s.apiBaseUrl)}" placeholder="https://api.openai.com/v1" />
            </div>
            <div class="field">
              <label class="field-label" for="set-model">模型名称 (Model)</label>
              <input id="set-model" class="input" type="text" value="${EL.escapeHtml(s.model)}" placeholder="gpt-4o-mini" />
            </div>
          </div>

          <div class="code-preview" id="resolved-endpoint-preview">
            实际请求端点：${EL.escapeHtml(EL.LLM.resolveEndpoint(s.apiBaseUrl))}
          </div>

          <div class="field">
            <label class="field-label" for="set-apikey">API Key（仅存本机浏览器）</label>
            <div class="row">
              <input id="set-apikey" class="input" type="${showApiKey ? "text" : "password"}" value="${EL.escapeHtml(s.apiKey)}" placeholder="sk-..." style="flex:1;" />
              <button type="button" class="btn btn-ghost" id="btn-toggle-key">${showApiKey ? "隐藏" : "显示"}</button>
            </div>
          </div>

          <div class="row-between">
            <button type="button" class="btn btn-primary" id="btn-save-api">保存接口配置</button>
            <button type="button" class="btn btn-soft" id="btn-test-api" ${isTestingApi ? "disabled" : ""}>
              ${isTestingApi ? '<span class="spinner"></span> 测试连接中...' : "🧪 测试连通性"}
            </button>
          </div>
          ${apiTestMessage ? `<div class="hint">${EL.escapeHtml(apiTestMessage)}</div>` : ""}
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>🔊 英式 / 美式发音设置</span></div>
        <div class="stack">
          <div class="row-between">
            <span>默认发音口音</span>
            <div class="chip-list">
              <button type="button" class="chip ${s.accent === "en-US" ? "is-selected" : ""}" data-set-accent="en-US">🇺🇸 美式英语 (US)</button>
              <button type="button" class="chip ${s.accent === "en-GB" ? "is-selected" : ""}" data-set-accent="en-GB">🇬🇧 英式英语 (UK)</button>
            </div>
          </div>

          <div class="row-between">
            <span>朗读语速：<strong id="rate-val">${Number(s.speechRate || 1).toFixed(1)}x</strong></span>
            <input id="set-rate" type="range" min="0.7" max="1.2" step="0.1" value="${Number(s.speechRate || 1)}" style="width:200px;" />
          </div>

          <div class="row">
            <button type="button" class="btn btn-sm btn-ghost" id="btn-test-us">🔊 试听美音 (schedule)</button>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-test-uk">🔊 试听英音 (schedule)</button>
          </div>

          <div class="hint">
            整句 TTS 声线诊断：美音 [${EL.escapeHtml(diag.usVoice)}] · 英音 [${EL.escapeHtml(diag.gbVoice)}]
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>🧠 个人能力校准与易错记忆管理</span>
          <span class="cefr-badge">当前 ${EL.escapeHtml(vocabCefr.level)}</span>
        </div>
        <div class="stack">
          <div class="row-between">
            <span class="hint">觉得起始难度偏低或偏高？可手动校准基础 CEFR 起点：</span>
            <div class="row">
              <select id="set-cefr-seed" class="select" style="width:auto;min-height:36px;">
                ${["A1", "A2", "B1", "B2", "C1"]
                  .map((lv) => `<option value="${lv}" ${vocabCefr.level === lv ? "selected" : ""}>${lv}</option>`)
                  .join("")}
              </select>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-apply-cefr">校准起点</button>
            </div>
          </div>

          <div>
            <div class="field-label" style="margin-bottom:6px;">易错点标签（点击 × 可清理已克服的弱项）</div>
            <div class="chip-list">
              ${
                weakEntries.length
                  ? weakEntries
                      .map(
                        ([k, v]) => `<span class="tag tag-danger">${EL.escapeHtml(v.label || k)} (${EL.escapeHtml(v.count)}) <button type="button" style="border:0;background:none;padding:0 2px;font-weight:800;" data-del-weak="${EL.escapeHtml(k)}">×</button></span>`
                      )
                      .join("")
                  : `<span class="hint">暂无易错标签</span>`
              }
            </div>
          </div>

          <div>
            <div class="field-label" style="margin-bottom:6px;">AI 私教长期记忆备忘（最多 8 条，每次出题自动携带）</div>
            <div class="stack" style="gap:6px;">
              ${(p.memoryNotes || [])
                .map(
                  (note, i) => `<div class="row-between example-box" style="padding:8px 10px;">
                    <span>${EL.escapeHtml(note)}</span>
                    <button type="button" class="btn btn-sm btn-ghost" data-del-note="${i}">删除</button>
                  </div>`
                )
                .join("")}
              <div class="row">
                <input id="new-note-input" class="input" type="text" placeholder="手动记一条注意事项，如：少用 very，多用 really/pretty..." style="flex:1;" />
                <button type="button" class="btn btn-sm btn-soft" id="btn-add-note">添加记忆</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>💾 本地备份 & 多端迁移（Phase 3 云同步预留）</span></div>
        <div class="stack">
          <label class="row" style="font-size:13px;">
            <input type="checkbox" id="chk-export-key" />
            <span>导出 JSON 时包含 API Key（默认不勾选，分享或备份更安全）</span>
          </label>
          <div class="row">
            <button type="button" class="btn btn-primary" id="btn-export-json">⬇ 导出学习数据 (.json)</button>
            <label class="btn btn-ghost" for="file-import-json" style="margin:0;">⬆ 导入并合并数据</label>
            <input id="file-import-json" type="file" accept=".json,application/json" hidden />
            <button type="button" class="btn btn-danger" id="btn-clear-data">清空本地数据</button>
          </div>
          <div class="hint">
            当前采用本地优先存储（IndexedDB + 自动回退）与时间戳合并机制；Phase 3 将直接接入免费的 GitHub Gist 跨端自动云同步。
          </div>
        </div>
      </div>
    `;

    // Bind Settings Events
    const saveApiFormToStore = async () => {
      const apiBaseUrl = container.querySelector("#set-baseurl").value.trim() || "https://api.openai.com/v1";
      const model = container.querySelector("#set-model").value.trim() || "gpt-4o-mini";
      const apiKey = container.querySelector("#set-apikey").value.trim();
      await EL.Store.updateSettings({ apiBaseUrl, model, apiKey });
    };

    container.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pId = btn.getAttribute("data-preset");
        const preset = EL.LLM.API_PRESETS.find((x) => x.id === pId);
        if (!preset) return;
        container.querySelector("#set-baseurl").value = preset.baseUrl;
        container.querySelector("#set-model").value = preset.model;
        container.querySelector("#resolved-endpoint-preview").textContent =
          "实际请求端点：" + EL.LLM.resolveEndpoint(preset.baseUrl);
        await saveApiFormToStore();
        toast(`已应用并保存 ${preset.name} 预设，填写 API Key 后即可使用`, "success");
      });
    });

    const baseInput = container.querySelector("#set-baseurl");
    baseInput.addEventListener("input", () => {
      container.querySelector("#resolved-endpoint-preview").textContent =
        "实际请求端点：" + EL.LLM.resolveEndpoint(baseInput.value);
    });

    container.querySelector("#btn-toggle-key").addEventListener("click", async () => {
      await saveApiFormToStore();
      showApiKey = !showApiKey;
      renderSettings(container);
    });

    container.querySelector("#btn-save-api").addEventListener("click", async () => {
      await saveApiFormToStore();
      toast("API 接口配置已保存到本地", "success");
    });

    container.querySelector("#btn-test-api").addEventListener("click", async () => {
      await saveApiFormToStore();
      isTestingApi = true;
      apiTestMessage = "";
      renderSettings(container);
      try {
        const res = await EL.LLM.testConnection();
        if (!res || !res.ok) throw new Error("模型返回格式未通过连通性校验");
        apiTestMessage = `✅ 连接成功！模型：${res.model} · 延迟：${res.latencyMs} ms`;
        toast("API 连接测试成功！", "success");
      } catch (err) {
        apiTestMessage = `❌ 测试失败：${err.message}`;
        toast("API 连接失败，请检查配置", "danger");
      } finally {
        isTestingApi = false;
        renderSettings(container);
      }
    });

    container.querySelectorAll("[data-set-accent]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await saveApiFormToStore();
        await EL.Store.updateSettings({ accent: btn.getAttribute("data-set-accent") });
        updateChrome();
        renderSettings(container);
      });
    });

    const rateSlider = container.querySelector("#set-rate");
    rateSlider.addEventListener("input", async (e) => {
      const val = Number(e.target.value) || 1.0;
      container.querySelector("#rate-val").textContent = val.toFixed(1) + "x";
      await EL.Store.updateSettings({ speechRate: val });
    });

    container.querySelector("#btn-test-us").addEventListener("click", () => EL.Speech.speakWord("schedule", "en-US"));
    container.querySelector("#btn-test-uk").addEventListener("click", () => EL.Speech.speakWord("schedule", "en-GB"));

    container.querySelector("#btn-apply-cefr").addEventListener("click", async () => {
      const lv = container.querySelector("#set-cefr-seed").value;
      const seed = EL.Adaptive.cefrToSeedScore(lv);
      const prof = EL.Store.getState().profile;
      prof.vocabScore = seed;
      prof.outputScore = seed;
      await EL.Store.save();
      updateChrome();
      toast(`已将当前起点校准为 ${lv}`, "success");
      renderSettings(container);
    });

    container.querySelectorAll("[data-del-weak]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await EL.Adaptive.removeWeakTag(btn.getAttribute("data-del-weak"));
        renderSettings(container);
      });
    });

    container.querySelectorAll("[data-del-note]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await EL.Adaptive.removeMemoryNote(Number(btn.getAttribute("data-del-note")));
        renderSettings(container);
      });
    });

    container.querySelector("#btn-add-note").addEventListener("click", async () => {
      const val = container.querySelector("#new-note-input").value.trim();
      if (!val) return;
      EL.Adaptive.addMemoryNote(val);
      renderSettings(container);
    });

    container.querySelector("#btn-export-json").addEventListener("click", () => {
      const includeKey = Boolean(container.querySelector("#chk-export-key").checked);
      const jsonStr = EL.Store.exportJSON(includeKey);
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lexiflow-backup-${EL.todayStr()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("备份文件已导出", "success");
    });

    container.querySelector("#file-import-json").addEventListener("change", (e) => {
      const inputEl = e.target;
      const file = inputEl.files && inputEl.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const info = await EL.Store.importJSON(String(reader.result || ""), "merge");
          updateChrome();
          toast(`导入并合并成功！当前词库共 ${info.wordCount} 词`, "success");
          renderSettings(container);
        } catch (err) {
          toast(err.message || "导入失败", "danger");
        } finally {
          inputEl.value = "";
        }
      };
      reader.readAsText(file);
    });

    container.querySelector("#btn-clear-data").addEventListener("click", async () => {
      if (!window.confirm("确定要清空本地所有单词、短文、造句记录与记忆吗？建议先导出备份。")) return;
      await EL.Store.clearAll();
      updateChrome();
      toast("已清空本地数据", "success");
      renderSettings(container);
    });
  }

  function navigate(view) {
    if (currentView === "vocab" && view !== "vocab" && EL.Vocab.onLeave) {
      EL.Vocab.onLeave();
    }
    currentView = VIEW_TITLES[view] ? view : "dashboard";
    updateChrome();

    const root = document.getElementById("view-root");
    if (!root) return;
    if (currentView === "dashboard") renderDashboard(root);
    else if (currentView === "vocab") EL.Vocab.render(root);
    else if (currentView === "sentence") EL.Sentence.render(root);
    else if (currentView === "settings") renderSettings(root);
  }

  EL.App = {
    navigate,
    updateChrome,
    toast,
    openModal,
    closeModal
  };

  async function bootstrap() {
    await EL.Store.init();
    const state = EL.Store.getState();
    applyTheme(state.settings.theme);

    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.getAttribute("data-nav")));
    });

    const toggleAccent = async () => {
      const cur = EL.Store.getState().settings.accent;
      const next = cur === "en-GB" ? "en-US" : "en-GB";
      await EL.Store.updateSettings({ accent: next });
      updateChrome();
      toast(`已切换默认发音为：${next === "en-GB" ? "英式英语 (UK)" : "美式英语 (US)"}`, "success");
    };

    const toggleTheme = async () => {
      const cur = EL.Store.getState().settings.theme;
      const next = cur === "dark" ? "light" : "dark";
      await EL.Store.updateSettings({ theme: next });
      applyTheme(next);
    };

    const sbAcc = document.getElementById("sb-accent-btn");
    const tbAcc = document.getElementById("tb-accent-btn");
    if (sbAcc) sbAcc.addEventListener("click", toggleAccent);
    if (tbAcc) tbAcc.addEventListener("click", toggleAccent);

    const sbTheme = document.getElementById("sb-theme-btn");
    const tbTheme = document.getElementById("tb-theme-btn");
    if (sbTheme) sbTheme.addEventListener("click", toggleTheme);
    if (tbTheme) tbTheme.addEventListener("click", toggleTheme);

    const modalRoot = document.getElementById("modal-root");
    if (modalRoot) {
      modalRoot.addEventListener("click", (e) => {
        if (e.target === modalRoot) closeModal();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modalRoot && !modalRoot.hidden) {
        closeModal();
      }
    });

    navigate("dashboard");
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})(window);
