(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  let currentView = "dashboard"; // "dashboard" | "vocab" | "grammar" | "sentence" | "settings"
  let isTestingApi = false;
  let apiTestMessage = "";
  let showApiKey = false;
  let showVisionApiKey = false;
  let showSyncToken = false;
  let isTestingSync = false;
  let isSyncingNow = false;
  let syncFeedbackMsg = "";

  const VIEW_TITLES = {
    dashboard: "今日",
    vocab: "单词",
    grammar: "语法",
    sentence: "造句",
    settings: "设置"
  };

  const APP_VERSION = "v1.4.3";
  const APP_RELEASE_DATE = "2026-12-28";

  function formatSyncTime(ts) {
    if (!ts) return "尚未同步";
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${EL.todayStr(d)} ${hh}:${mm}:${ss}`;
  }

  function renderSyncStatusText() {
    const syncCfg = EL.Store.getState().settings.sync || {};
    const st = EL.Store.SyncAdapter.getStatus();
    if (syncFeedbackMsg) return syncFeedbackMsg;
    if (st.state === "syncing") return "同步中...";
    if (st.state === "error" && st.lastError) return `同步失败：${st.lastError}`;
    if (syncCfg.lastSyncAt) return `上次同步：${formatSyncTime(syncCfg.lastSyncAt)}`;
    return "尚未同步";
  }

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
  }

  function updateChrome() {
    const state = EL.Store.getState();
    const vocabCefr = EL.Adaptive.scoreToCEFR(state.profile.vocabScore);
    const gramCefr = EL.Adaptive.scoreToCEFR(state.profile.grammarScore);
    const outCefr = EL.Adaptive.scoreToCEFR(state.profile.outputScore);

    const sbVocab = document.getElementById("sb-vocab-cefr");
    const sbGram = document.getElementById("sb-grammar-cefr");
    const sbOut = document.getElementById("sb-output-cefr");
    if (sbVocab) sbVocab.textContent = vocabCefr.level;
    if (sbGram) sbGram.textContent = gramCefr.level;
    if (sbOut) sbOut.textContent = outCefr.level;

    const isUK = state.settings.accent === "en-GB";
    const sbAcc = document.getElementById("sb-accent-label");
    const tbAcc = document.getElementById("tb-accent-label");
    if (sbAcc) sbAcc.textContent = isUK ? "英音 UK" : "美音 US";
    if (tbAcc) tbAcc.textContent = isUK ? "UK" : "US";

    const tbTitle = document.getElementById("topbar-title");
    if (tbTitle) tbTitle.textContent = VIEW_TITLES[currentView] || "WordNote";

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
    const gramCefr = EL.Adaptive.scoreToCEFR(profile.grammarScore);
    const outCefr = EL.Adaptive.scoreToCEFR(profile.outputScore);
    const gramPracticed = Object.keys(state.grammarProgress || {}).length;

    const allWords = EL.Store.getAllWords();
    const todayWords = EL.Store.getTodayWords();
    const dueWords = EL.Store.getDueWords();
    const topWeak = EL.Adaptive.getTopWeakTags(4);
    const notes = profile.memoryNotes || [];
    const needsApi = !settings.apiKey && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(settings.apiBaseUrl || "");

    container.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">今日</h1>
          <p class="page-sub">学词、复习、读短文、造句</p>
        </div>
        <span class="tag tag-success">已连续学习 ${EL.escapeHtml(profile.streakDays || 0)} 天</span>
      </div>

      ${
        needsApi
          ? `<div class="banner banner-warn">
              <div>
                <strong>先配置接口即可生成新词和批改造句</strong>
                <div class="hint">API Key 仅保存在当前浏览器本地。</div>
              </div>
              <div class="row">
                ${!allWords.length ? `<button type="button" class="btn btn-sm btn-ghost" id="btn-dash-sample">载入示例</button>` : ""}
                <button type="button" class="btn btn-sm btn-primary" id="btn-dash-go-api">去设置</button>
              </div>
            </div>`
          : ""
      }

      <div class="grid-3" style="margin-bottom:14px;">
        <div class="card">
          <div class="row-between" style="margin-bottom:8px;">
            <strong>估算词汇等级</strong>
            <span class="cefr-badge">${EL.escapeHtml(vocabCefr.label)}</span>
          </div>
          <div class="progress-track" style="margin-bottom:6px;">
            <div class="progress-fill" style="width:${vocabCefr.score}%"></div>
          </div>
          <div class="row-between hint">
            <span>动态练习分 ${vocabCefr.score}/100</span>
            <span>已学 ${allWords.length} 词 · <button type="button" class="btn btn-sm btn-ghost" style="min-height:22px;padding:0 4px;font-size:12px;" data-dash-vocab="article">读短文</button></span>
          </div>
        </div>

        <div class="card">
          <div class="row-between" style="margin-bottom:8px;">
            <strong>估算语法等级</strong>
            <span class="cefr-badge">${EL.escapeHtml(gramCefr.label)}</span>
          </div>
          <div class="progress-track" style="margin-bottom:6px;">
            <div class="progress-fill" style="width:${gramCefr.score}%"></div>
          </div>
          <div class="row-between hint">
            <span>动态练习分 ${gramCefr.score}/100</span>
            <span>已练 ${gramPracticed} 项语法</span>
          </div>
        </div>

        <div class="card">
          <div class="row-between" style="margin-bottom:8px;">
            <strong>估算表达等级</strong>
            <span class="cefr-badge cefr-badge-alt">${EL.escapeHtml(outCefr.label)}</span>
          </div>
          <div class="progress-track" style="margin-bottom:6px;">
            <div class="progress-fill progress-fill-success" style="width:${outCefr.score}%"></div>
          </div>
          <div class="row-between hint">
            <span>动态练习分 ${outCefr.score}/100</span>
            <span>今日新增 ${todayWords.length} 词 · 累计造句 ${state.sentenceLogs.length} 次</span>
          </div>
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:14px;">
        <button type="button" class="action-card" data-dash-vocab="learn">
          <span class="action-step">01</span>
          <span class="action-title">学新词</span>
          <span class="action-desc">拍词、读短文再闪卡</span>
        </button>
        <button type="button" class="action-card" data-dash-vocab="review">
          <span class="action-step">02</span>
          <span class="action-title">复习与听写</span>
          <span class="action-desc">待复习 ${dueWords.length} 词</span>
        </button>
        <button type="button" class="action-card" data-dash-nav="grammar">
          <span class="action-step">03</span>
          <span class="action-title">学语法</span>
          <span class="action-desc">从短文抽真句，已练 ${gramPracticed} 项</span>
        </button>
        <button type="button" class="action-card" data-dash-nav="sentence">
          <span class="action-step">04</span>
          <span class="action-title">造句练习</span>
          <span class="action-desc">词与语法双目标实战造句</span>
        </button>
      </div>

      <div class="card">
        <div class="card-title">
          <span>常错与笔记</span>
          <button type="button" class="btn btn-sm btn-ghost" data-dash-nav="settings">管理</button>
        </div>
        <div class="grid-2">
          <div>
            <div class="field-label" style="margin-bottom:6px;">常错点</div>
            <div class="chip-list">
              ${
                topWeak.length
                  ? topWeak
                      .map((t) => `<span class="tag tag-danger">${EL.escapeHtml(t.label)} (${EL.escapeHtml(t.count)})</span>`)
                      .join("")
                  : `<span class="hint">练习后会自动汇总常错点。</span>`
              }
            </div>
          </div>
          <div>
            <div class="field-label" style="margin-bottom:6px;">学习备忘</div>
            ${
              notes.length
                ? `<div class="stack" style="gap:4px;">
                    ${notes
                      .slice(-3)
                      .map((n) => `<div class="hint">• ${EL.escapeHtml(n)}</div>`)
                      .join("")}
                  </div>`
                : `<div class="hint">批改造句时会记录常见表达习惯。</div>`
            }
          </div>
        </div>
      </div>

      ${
        !allWords.length && !needsApi
          ? `<div style="text-align:center;margin-top:14px;">
              <button type="button" class="btn btn-sm btn-ghost" id="btn-dash-sample">载入 6 个示例词先试用</button>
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
        toast(`已载入 ${n} 个示例词和 1 篇短文`, "success");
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
    const wordCount = EL.Store.getAllWords().length;
    const articleCount = (state.articles || []).length;
    const logCount = (state.sentenceLogs || []).length;

    container.innerHTML = `
      <div class="page-head">
        <div>
          <h1 class="page-title">设置</h1>
          <p class="page-sub">接口、发音、错题笔记、数据备份与版本信息</p>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>接口设置</span></div>
        <div class="stack">
          <div class="field">
            <span class="field-label">常用预设</span>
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
              <label class="field-label" for="set-model">模型名称</label>
              <input id="set-model" class="input" type="text" value="${EL.escapeHtml(s.model)}" placeholder="gpt-4o-mini" />
            </div>
          </div>

          <div class="code-preview" id="resolved-endpoint-preview">
            请求地址：${EL.escapeHtml(EL.LLM.resolveEndpoint(s.apiBaseUrl))}
          </div>

          <div class="field">
            <label class="field-label" for="set-apikey">API Key（仅保存在当前浏览器）</label>
            <div class="row">
              <input id="set-apikey" class="input" type="${showApiKey ? "text" : "password"}" value="${EL.escapeHtml(s.apiKey)}" placeholder="sk-..." style="flex:1;" />
              <button type="button" class="btn btn-ghost" id="btn-toggle-key">${showApiKey ? "隐藏" : "显示"}</button>
            </div>
          </div>

          <div class="row-between">
            <button type="button" class="btn btn-primary" id="btn-save-api">保存配置</button>
            <button type="button" class="btn btn-soft" id="btn-test-api" ${isTestingApi ? "disabled" : ""}>
              ${isTestingApi ? '<span class="spinner"></span> 测试中...' : "测试连接"}
            </button>
          </div>
          ${apiTestMessage ? `<div class="hint">${EL.escapeHtml(apiTestMessage)}</div>` : ""}

          <div class="settings-subbox">
            <div class="row-between">
              <strong>识图模型（可选 · 留空复用主接口）</strong>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-clear-vision">清空并复用主接口</button>
            </div>
            <div class="hint">纯文本模型（如 DeepSeek chat）不支持看图，拍照识词可单独配置免费视觉模型；原图仅用于识别，不会保存或上传至云同步。</div>
            <div class="chip-list">
              ${EL.LLM.VISION_PRESETS.map(
                (pr) => `<button type="button" class="chip" data-vision-preset="${EL.escapeHtml(pr.id)}" title="${EL.escapeHtml(pr.note)}">${EL.escapeHtml(pr.name)}</button>`
              ).join("")}
            </div>
            <div class="grid-2">
              <div class="field">
                <label class="field-label" for="set-vision-baseurl">识图 Base URL</label>
                <input id="set-vision-baseurl" class="input" type="url" value="${EL.escapeHtml(s.visionBaseUrl || "")}" placeholder="留空复用主接口" />
              </div>
              <div class="field">
                <label class="field-label" for="set-vision-model">识图模型名称</label>
                <input id="set-vision-model" class="input" type="text" value="${EL.escapeHtml(s.visionModel || "")}" placeholder="例如 glm-4v-flash" />
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="set-vision-apikey">识图 API Key（同域名留空可复用主 Key）</label>
              <div class="row">
                <input id="set-vision-apikey" class="input" type="${showVisionApiKey ? "text" : "password"}" value="${EL.escapeHtml(s.visionApiKey || "")}" placeholder="留空则同域名复用主 API Key" style="flex:1;" />
                <button type="button" class="btn btn-ghost" id="btn-toggle-vision-key">${showVisionApiKey ? "隐藏" : "显示"}</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>发音设置</span></div>
        <div class="stack">
          <div class="row-between">
            <span>默认口音</span>
            <div class="chip-list">
              <button type="button" class="chip ${s.accent === "en-US" ? "is-selected" : ""}" data-set-accent="en-US">美音 US</button>
              <button type="button" class="chip ${s.accent === "en-GB" ? "is-selected" : ""}" data-set-accent="en-GB">英音 UK</button>
            </div>
          </div>

          <div class="row-between">
            <span>语速：<strong id="rate-val">${Number(s.speechRate || 1).toFixed(1)}x</strong></span>
            <input id="set-rate" type="range" min="0.7" max="1.2" step="0.1" value="${Number(s.speechRate || 1)}" style="width:200px;" />
          </div>

          <div class="row">
            <button type="button" class="btn btn-sm btn-ghost" id="btn-test-us">试听美音 (schedule)</button>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-test-uk">试听英音 (schedule)</button>
            <button type="button" class="btn btn-sm btn-soft" id="btn-test-sentence">试听例句</button>
          </div>

          <div class="hint">
            系统朗读语音：美音 [${EL.escapeHtml(diag.usVoice)}] · 英音 [${EL.escapeHtml(diag.gbVoice)}]
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>水平与笔记</span>
          <span class="cefr-badge">当前 ${EL.escapeHtml(vocabCefr.level)}</span>
        </div>
        <div class="stack">
          <div class="row-between">
            <span class="hint">手动校准估算起点（参考认知词量，非真实词汇量测评）</span>
            <div class="row">
              <select id="set-cefr-seed" class="select" style="width:auto;min-height:36px;">
                ${[
                  { lv: "A1", desc: "A1（约 500–1k）" },
                  { lv: "A2", desc: "A2（约 1.5k–2k）" },
                  { lv: "B1", desc: "B1（约 3k–4k）" },
                  { lv: "B2", desc: "B2（约 5k–6.5k）" },
                  { lv: "C1", desc: "C1（约 8k–10k+）" },
                  { lv: "C2", desc: "C2（约 15k+）" }
                ]
                  .map((item) => `<option value="${item.lv}" ${vocabCefr.level === item.lv ? "selected" : ""}>${item.desc}</option>`)
                  .join("")}
              </select>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-apply-cefr">应用</button>
            </div>
          </div>

          <div>
            <div class="field-label" style="margin-bottom:6px;">常错点（点 × 移除）</div>
            <div class="chip-list">
              ${
                weakEntries.length
                  ? weakEntries
                      .map(
                        ([k, v]) => `<span class="tag tag-danger">${EL.escapeHtml(v.label || k)} (${EL.escapeHtml(v.count)}) <button type="button" style="border:0;background:none;padding:0 2px;font-weight:800;" data-del-weak="${EL.escapeHtml(k)}">×</button></span>`
                      )
                      .join("")
                  : `<span class="hint">暂无常错点</span>`
              }
            </div>
          </div>

          <div>
            <div class="field-label" style="margin-bottom:6px;">学习备忘（最多 8 条，出题时自动参考）</div>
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
                <input id="new-note-input" class="input" type="text" placeholder="记一条自己的注意点，如：少用 very，多用 really/pretty" style="flex:1;" />
                <button type="button" class="btn btn-sm btn-soft" id="btn-add-note">添加</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>云同步</span>
          <span class="tag">${s.sync && s.sync.provider === "webdav-proxy" ? "已启用" : "未启用"}</span>
        </div>
        <div class="stack">
          <div class="row-between">
            <span>同步方式</span>
            <select id="set-sync-provider" class="select" style="width:auto;min-height:38px;">
              <option value="none" ${!s.sync || s.sync.provider !== "webdav-proxy" ? "selected" : ""}>关闭（仅本机）</option>
              <option value="webdav-proxy" ${s.sync && s.sync.provider === "webdav-proxy" ? "selected" : ""}>坚果云（经代理）</option>
            </select>
          </div>

          <div class="field">
            <label class="field-label" for="set-sync-url">代理地址（Cloudflare Worker URL）</label>
            <input id="set-sync-url" class="input" type="url" value="${EL.escapeHtml((s.sync && s.sync.workerUrl) || "")}" placeholder="https://wordnote-sync.yourname.workers.dev" />
          </div>

          <div class="field">
            <label class="field-label" for="set-sync-token">同步口令（仅留在本机）</label>
            <div class="row">
              <input id="set-sync-token" class="input" type="${showSyncToken ? "text" : "password"}" value="${EL.escapeHtml((s.sync && s.sync.syncToken) || "")}" placeholder="与 Worker 中 SYNC_TOKEN 一致" style="flex:1;" />
              <button type="button" class="btn btn-ghost" id="btn-toggle-sync-token">${showSyncToken ? "隐藏" : "显示"}</button>
            </div>
          </div>

          <div class="row">
            <button type="button" class="btn btn-primary" id="btn-save-sync">保存同步配置</button>
            <button type="button" class="btn btn-ghost" id="btn-test-sync" ${isTestingSync ? "disabled" : ""}>
              ${isTestingSync ? '<span class="spinner"></span> 测试中...' : "测试连接"}
            </button>
            <button type="button" class="btn btn-soft" id="btn-sync-now" ${isSyncingNow ? "disabled" : ""}>
              ${isSyncingNow ? '<span class="spinner"></span> 同步中...' : "立即同步"}
            </button>
          </div>

          <div class="hint" id="sync-status-line">${EL.escapeHtml(renderSyncStatusText())}</div>

          <div class="hint">
            坚果云账号与应用密码配在 Cloudflare Worker 环境变量中，部署步骤见 sync-worker/DEPLOY.md。启用后，词库、成绩、常错点与接口配置（含 API Key）会同步至你的坚果云文件；代理地址与同步口令仅留在本机。
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>数据备份</span></div>
        <div class="stack">
          <label class="row" style="font-size:13px;">
            <input type="checkbox" id="chk-export-key" />
            <span>导出时包含 API Key（默认不包含）</span>
          </label>
          <div class="row">
            <button type="button" class="btn btn-primary" id="btn-export-json">导出 JSON</button>
            <label class="btn btn-ghost" for="file-import-json" style="margin:0;">导入并合并</label>
            <input id="file-import-json" type="file" accept=".json,application/json" hidden />
            <button type="button" class="btn btn-danger" id="btn-clear-data">清空数据</button>
          </div>
          <div class="hint">
            数据保存在本机浏览器中，可通过 JSON 文件导出备份或迁移到其他设备。
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>关于</span>
          <span class="tag">${EL.escapeHtml(APP_VERSION)}</span>
        </div>
        <div class="stack" style="gap:8px;">
          <div class="row-between">
            <span class="hint">应用</span>
            <span>WordNote · 英语笔记</span>
          </div>
          <div class="row-between">
            <span class="hint">版本</span>
            <span>${EL.escapeHtml(APP_VERSION)} · ${EL.escapeHtml(APP_RELEASE_DATE)}</span>
          </div>
          <div class="row-between">
            <span class="hint">数据格式</span>
            <span>Schema v${EL.escapeHtml(state.schemaVersion || 1)}</span>
          </div>
          <div class="row-between">
            <span class="hint">本地数据</span>
            <span>已学 ${wordCount} 词 · 短文 ${articleCount} 篇 · 造句 ${logCount} 条</span>
          </div>
          <div class="hint" style="padding-top:4px;border-top:1px solid var(--border);">
            纯静态运行；启用云同步时，词库、成绩与接口配置会经 HTTPS 同步至你的坚果云私有文件，代理地址与同步口令仅留在本机。版本记录见 CHANGELOG.md。
          </div>
        </div>
      </div>
    `;

    // Bind Settings Events
    const saveApiFormToStore = async () => {
      const apiBaseUrl = container.querySelector("#set-baseurl").value.trim() || "https://api.openai.com/v1";
      const model = container.querySelector("#set-model").value.trim() || "gpt-4o-mini";
      const apiKey = container.querySelector("#set-apikey").value.trim();
      const visionBaseUrl = container.querySelector("#set-vision-baseurl").value.trim();
      const visionModel = container.querySelector("#set-vision-model").value.trim();
      const visionApiKey = container.querySelector("#set-vision-apikey").value.trim();
      await EL.Store.updateSettings({ apiBaseUrl, model, apiKey, visionBaseUrl, visionModel, visionApiKey });
    };

    container.querySelectorAll("[data-vision-preset]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pId = btn.getAttribute("data-vision-preset");
        const preset = EL.LLM.VISION_PRESETS.find((x) => x.id === pId);
        if (!preset) return;
        container.querySelector("#set-vision-baseurl").value = preset.baseUrl;
        container.querySelector("#set-vision-model").value = preset.model;
        await saveApiFormToStore();
        toast(`已填入 ${preset.name}（${preset.note}）`, "success");
      });
    });

    container.querySelector("#btn-clear-vision").addEventListener("click", async () => {
      container.querySelector("#set-vision-baseurl").value = "";
      container.querySelector("#set-vision-model").value = "";
      container.querySelector("#set-vision-apikey").value = "";
      await saveApiFormToStore();
      toast("已清空识图独立配置，改为复用主接口", "success");
    });

    container.querySelector("#btn-toggle-vision-key").addEventListener("click", async () => {
      await saveApiFormToStore();
      showVisionApiKey = !showVisionApiKey;
      renderSettings(container);
    });

    container.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pId = btn.getAttribute("data-preset");
        const preset = EL.LLM.API_PRESETS.find((x) => x.id === pId);
        if (!preset) return;
        container.querySelector("#set-baseurl").value = preset.baseUrl;
        container.querySelector("#set-model").value = preset.model;
        container.querySelector("#resolved-endpoint-preview").textContent =
          "请求地址：" + EL.LLM.resolveEndpoint(preset.baseUrl);
        await saveApiFormToStore();
        toast(`已填入 ${preset.name} 预设，填写 API Key 后即可使用`, "success");
      });
    });

    const baseInput = container.querySelector("#set-baseurl");
    baseInput.addEventListener("input", () => {
      container.querySelector("#resolved-endpoint-preview").textContent =
        "请求地址：" + EL.LLM.resolveEndpoint(baseInput.value);
    });

    container.querySelector("#btn-toggle-key").addEventListener("click", async () => {
      await saveApiFormToStore();
      showApiKey = !showApiKey;
      renderSettings(container);
    });

    container.querySelector("#btn-save-api").addEventListener("click", async () => {
      await saveApiFormToStore();
      toast("接口配置已保存", "success");
    });

    container.querySelector("#btn-test-api").addEventListener("click", async () => {
      await saveApiFormToStore();
      isTestingApi = true;
      apiTestMessage = "";
      renderSettings(container);
      try {
        const res = await EL.LLM.testConnection();
        if (!res || !res.ok) throw new Error("模型返回格式未通过连通性校验");
        apiTestMessage = `连接正常 · ${res.model} · ${res.latencyMs} ms`;
        toast("连接成功", "success");
      } catch (err) {
        apiTestMessage = `连接失败：${err.message}`;
        toast("连接失败，请检查配置", "danger");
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
    container.querySelector("#btn-test-sentence").addEventListener("click", () => {
      EL.Speech.speakText("Let's check if English sentence reading sounds clear and natural.");
    });

    container.querySelector("#btn-apply-cefr").addEventListener("click", async () => {
      const lv = container.querySelector("#set-cefr-seed").value;
      const seed = EL.Adaptive.cefrToSeedScore(lv);
      const prof = EL.Store.getState().profile;
      prof.vocabScore = seed;
      prof.grammarScore = seed;
      prof.outputScore = seed;
      prof.scoresUpdatedAt = Date.now();
      await EL.Store.save();
      updateChrome();
      toast(`已将起点设为 ${lv}`, "success");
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

    const saveSyncFormToStore = async () => {
      const provider = container.querySelector("#set-sync-provider").value === "webdav-proxy" ? "webdav-proxy" : "none";
      const workerUrl = container.querySelector("#set-sync-url").value.trim();
      const syncToken = container.querySelector("#set-sync-token").value.trim();
      await EL.Store.updateSettings({ sync: { provider, workerUrl, syncToken } });
      return { provider, workerUrl, syncToken };
    };

    container.querySelector("#btn-toggle-sync-token").addEventListener("click", async () => {
      await saveApiFormToStore();
      await saveSyncFormToStore();
      showSyncToken = !showSyncToken;
      renderSettings(container);
    });

    container.querySelector("#btn-save-sync").addEventListener("click", async () => {
      await saveApiFormToStore();
      const cfg = await saveSyncFormToStore();
      syncFeedbackMsg = cfg.provider === "webdav-proxy" ? "同步配置已保存" : "已关闭云同步";
      toast(syncFeedbackMsg, "success");
      renderSettings(container);
    });

    container.querySelector("#btn-test-sync").addEventListener("click", async () => {
      await saveApiFormToStore();
      const cfg = await saveSyncFormToStore();
      isTestingSync = true;
      syncFeedbackMsg = "";
      renderSettings(container);
      try {
        const res = await EL.Store.SyncAdapter.testConnection(cfg);
        syncFeedbackMsg = `连接正常 · ${res.latencyMs} ms${res.remoteEmpty ? "（云端文件尚未创建，首次同步会自动写入）" : ""}`;
        toast("同步代理连接成功", "success");
      } catch (err) {
        syncFeedbackMsg = `连接失败：${err.message}`;
        toast("同步连接失败", "danger");
      } finally {
        isTestingSync = false;
        renderSettings(container);
      }
    });

    container.querySelector("#btn-sync-now").addEventListener("click", async () => {
      await saveApiFormToStore();
      await saveSyncFormToStore();
      isSyncingNow = true;
      syncFeedbackMsg = "";
      renderSettings(container);
      try {
        const res = await EL.Store.SyncAdapter.syncNow({ reason: "manual" });
        if (res && res.ok) {
          syncFeedbackMsg = `已同步 · ${formatSyncTime(res.lastSyncAt)} · 共 ${res.wordCount} 词`;
          updateChrome();
          toast("同步完成", "success");
        }
      } catch (err) {
        syncFeedbackMsg = `同步失败：${err.message}`;
        toast("同步失败", "danger");
      } finally {
        isSyncingNow = false;
        renderSettings(container);
      }
    });

    container.querySelector("#btn-export-json").addEventListener("click", () => {
      const includeKey = Boolean(container.querySelector("#chk-export-key").checked);
      const jsonStr = EL.Store.exportJSON(includeKey);
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `wordnote-backup-${EL.todayStr()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("已导出备份文件", "success");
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
          toast(`已导入，词库共 ${info.wordCount} 词`, "success");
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
      if (!window.confirm("确定清空所有单词、短文、造句记录和备忘吗？建议先导出备份。")) return;
      await EL.Store.clearAll();
      if (EL.Grammar && typeof EL.Grammar.onLeave === "function") {
        EL.Grammar.onLeave();
      }
      updateChrome();
      toast("已清空本地数据", "success");
      renderSettings(container);
    });
  }

  function navigate(view) {
    if (currentView === "vocab" && view !== "vocab" && EL.Vocab.onLeave) {
      EL.Vocab.onLeave();
    }
    if (currentView === "grammar" && view !== "grammar" && EL.Grammar && EL.Grammar.onLeave) {
      EL.Grammar.onLeave();
    }
    currentView = VIEW_TITLES[view] ? view : "dashboard";
    updateChrome();

    const root = document.getElementById("view-root");
    if (!root) return;
    if (currentView === "dashboard") renderDashboard(root);
    else if (currentView === "vocab") EL.Vocab.render(root);
    else if (currentView === "grammar") EL.Grammar.render(root);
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
      toast(`已切换为${next === "en-GB" ? "英音 UK" : "美音 US"}`, "success");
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

    window.addEventListener("wordnote:synced", (e) => {
      const detail = (e && e.detail) || {};
      updateChrome();
      const statusEl = document.getElementById("sync-status-line");
      if (statusEl) {
        statusEl.textContent = renderSyncStatusText();
      }
      const activeTag = document.activeElement && document.activeElement.tagName;
      const isTyping = activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT";
      if (detail.status === "ok" && detail.reason === "startup" && !isTyping) {
        applyTheme(EL.Store.getState().settings.theme);
        navigate(currentView);
        toast("已从云端同步最新进度", "success");
      }
    });

    navigate("dashboard");

    if (EL.Store.SyncAdapter.isConfigured()) {
      EL.Store.SyncAdapter.syncNow({ reason: "startup" }).catch((err) => {
        toast(`启动同步失败：${err.message}`, "danger");
      });
    }
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})(window);
