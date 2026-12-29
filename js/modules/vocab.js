(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const ARTICLE_STYLES = ["日常故事", "对话", "工作邮件", "简讯"];
  const SESSION_LS_KEY = "wordnote_active_session_v1";
  const PHOTO_MAX_BYTES = 15 * 1024 * 1024;
  const PHOTO_MAX_WORDS = 36;
  const ICON_SPEAKER =
    '<svg class="ico-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';

  let rootEl = null;
  let activeSubTab = "learn";

  // Photo / Paste capture & confirmation state (in-memory only; images are never persisted)
  let scanStep = "entry"; // "entry" | "paste" | "confirm"
  let scanMode = "all"; // "all" | "marked"
  let scanSource = "photo"; // "photo" | "manual"
  let scanPreviewUrl = "";
  let scanItems = []; // [{ id, word, rawWord, pos, meaning, checked, inWordbook, certainty, locationHint, auditStatus, suggestedWord, suggestedMeaning, issueNote, auditDirty }]
  let scanTruncated = false;
  let scanTotalVisible = null;
  let scanUnreadableCount = 0;
  let scanError = "";
  let isScanningImage = false;
  let isAuditingWords = false;
  let scanAuditError = "";
  let scanAuditRunId = 0;
  let scanAppendMode = false;
  let pasteRawText = "";
  let scanRunId = 0;
  let pasteKeyHandler = null;

  // Multi-article batch state
  let activeBatch = null; // { batchId, source, wordKeys, groups, style, partStatuses, enriching, enrichDone, enrichError }
  let batchRunId = 0;

  // Shared flashcard session state (learn batch & review)
  let lastGeneratedKeys = [];
  let activeSession = null;
  let activeSessionRunId = 0;
  let isSettlingSession = false;
  let flashcardKeyHandler = null;

  // Dictation state
  let dictPool = "today"; // "today" | "weak" | "due" | "all"
  let dictMode = "audio"; // "audio" | "meaning"
  let dictQueue = [];
  let dictIndex = 0;
  let dictRoundTotal = 0;
  let dictRecords = {}; // { [key]: { attempts, wrongCount, firstTryCorrect, passed } }
  let dictHintVisible = false;
  let dictSubmitted = null; // null | { diff, result, typed, requeued }
  let dictKeyHandler = null;

  // Article state (generated articles stay in memory until explicitly favorited)
  const LOOKUP_CACHE_MAX = 100;
  const lookupCache = new Map();
  let lookupRunId = 0;
  let articleTokens = [];
  let selectedPhraseText = "";
  let selectedPhraseSentence = "";
  let selectionChangeHandler = null;
  let selectionDebounceTimer = null;
  let articleStyle = "日常故事";
  let selectedArticleWords = [];
  let tempArticles = [];
  let activeArticleId = null;
  let showTranslation = false;
  let isGeneratingArticle = false;
  let isReadingArticle = false;

  function findArticleById(id) {
    if (!id) return null;
    const saved = EL.Store.getState().articles || [];
    const hitSaved = saved.find((a) => a.id === id);
    if (hitSaved) return hitSaved;
    return tempArticles.find((a) => a.id === id) || null;
  }

  function isArticleSaved(id) {
    if (!id) return false;
    const saved = EL.Store.getState().articles || [];
    return saved.some((a) => a.id === id);
  }

  function getActiveArticle() {
    const saved = EL.Store.getState().articles || [];
    return findArticleById(activeArticleId) || tempArticles[0] || saved[0] || null;
  }

  function buildTempArticle(fields) {
    return Object.assign(
      {
        id: "art_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        sourceBatchId: "",
        partIndex: 1,
        partTotal: 1,
        missingWords: [],
        grammarPoints: [],
        date: EL.todayStr(),
        createdAt: Date.now(),
        updatedAt: Date.now()
      },
      fields
    );
  }

  // Wordbook state
  const WB_PAGE_SIZE = 30;
  let wbSearch = "";
  let wbFilter = "all"; // "all" | "today" | "weak" | "learning" | "mastered"
  let wbPage = 1;

  function isLocalApiUrl(url) {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(String(url || ""));
  }

  function hasMainApiConfigured() {
    const s = (EL.Store && EL.Store.getState().settings) || {};
    return Boolean(String(s.apiKey || "").trim()) || isLocalApiUrl(s.apiBaseUrl);
  }

  function getLatestBatchInfo() {
    if (!activeBatch) return null;
    return activeBatch;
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
    const size = Math.max(2, maxBatch || 10);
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

  function splitWordsIntoArticleGroups(words) {
    const clean = [];
    const seen = new Set();
    (words || []).forEach((w) => {
      const s = String(w || "").trim();
      const k = s.toLowerCase();
      if (!s || seen.has(k)) return;
      seen.add(k);
      clean.push(s);
    });
    if (!clean.length) return [];
    const total = clean.length;
    const groupCount = total <= 6 ? 1 : total <= 12 ? 2 : 3;
    const groups = [];
    const baseSize = Math.floor(total / groupCount);
    const rem = total % groupCount;
    let offset = 0;
    for (let i = 0; i < groupCount; i += 1) {
      const size = baseSize + (i < rem ? 1 : 0);
      groups.push(clean.slice(offset, offset + size));
      offset += size;
    }
    return groups;
  }

  function findMissingTargetWords(content, targetWords) {
    const text = String(content || "");
    const missing = [];
    (targetWords || []).forEach((raw) => {
      const word = String(raw || "").trim();
      if (!word) return;
      const branches = buildInflectionBranches(word.toLowerCase());
      const re = new RegExp(`\\b(?:${branches.join("|")})\\b`, "i");
      if (!re.test(text)) missing.push(word);
    });
    return missing;
  }

  function makeScanItem(raw, idx) {
    const r = raw && typeof raw === "object" ? raw : {};
    const word = String(r.word || "").trim();
    const isUnreadable = r.auditStatus === "unreadable";
    return {
      id: r.id || ("sc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6) + "_" + (idx || 0)),
      word,
      rawWord: r.rawWord !== undefined ? String(r.rawWord) : word,
      ipa: String(r.ipa || "").trim().slice(0, 48),
      pos: String(r.pos || "").trim().slice(0, 24),
      meaning: String(r.meaning || "").trim(),
      checked: typeof r.checked === "boolean" ? r.checked : !isUnreadable && Boolean(word),
      inWordbook: word ? Boolean(EL.Store.getWord(word)) : false,
      certainty: r.certainty === "low" ? "low" : "high",
      locationHint: String(r.locationHint || "").trim().slice(0, 24),
      auditStatus: r.auditStatus || "pending",
      suggestedWord: String(r.suggestedWord || "").trim(),
      suggestedMeaning: String(r.suggestedMeaning || "").trim(),
      issueNote: String(r.issueNote || "").trim(),
      auditDirty: Boolean(r.auditDirty)
    };
  }

  function resetScanState() {
    scanRunId += 1;
    scanAuditRunId += 1;
    scanPreviewUrl = "";
    scanItems = [];
    scanTruncated = false;
    scanTotalVisible = null;
    scanUnreadableCount = 0;
    scanError = "";
    isScanningImage = false;
    isAuditingWords = false;
    scanAuditError = "";
    scanAppendMode = false;
    pasteRawText = "";
    scanStep = "entry";
  }

  function applySuggestionToScanItem(it) {
    if (!it) return false;
    let changed = false;
    if (it.suggestedWord) {
      it.word = it.suggestedWord;
      it.inWordbook = Boolean(EL.Store.getWord(it.word));
      changed = true;
    }
    if (it.suggestedMeaning) {
      it.meaning = it.suggestedMeaning;
      changed = true;
    }
    it.checked = Boolean(String(it.word || "").trim());
    it.auditStatus = "ok";
    it.suggestedWord = "";
    it.suggestedMeaning = "";
    it.issueNote = "";
    it.auditDirty = false;
    return changed;
  }

  function openPhotoZoomModal() {
    if (!scanPreviewUrl) return;
    let zoomed = false;
    EL.App.openModal(`
      <div class="stack">
        <div class="row-between">
          <h3 style="margin:0;">原图对照</h3>
          <div class="row">
            <button type="button" class="btn btn-sm btn-soft" id="btn-photo-zoom-toggle">放大 1.8x</button>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-photo-zoom-close">关闭</button>
          </div>
        </div>
        <div class="hint">原图仅保留在当前页面内存，确认词单后立即释放。</div>
        <div class="photo-zoom-wrap" id="photo-zoom-wrap">
          <img src="${scanPreviewUrl}" alt="原图放大对照" class="photo-zoom-img" id="photo-zoom-img" />
        </div>
      </div>
    `);
    const modalRoot = document.getElementById("modal-root");
    const closeBtn = modalRoot && modalRoot.querySelector("#btn-photo-zoom-close");
    const toggleBtn = modalRoot && modalRoot.querySelector("#btn-photo-zoom-toggle");
    const wrapEl = modalRoot && modalRoot.querySelector("#photo-zoom-wrap");
    if (closeBtn) closeBtn.addEventListener("click", () => EL.App.closeModal());
    if (toggleBtn && wrapEl) {
      toggleBtn.addEventListener("click", () => {
        zoomed = !zoomed;
        wrapEl.classList.toggle("is-zoomed", zoomed);
        toggleBtn.textContent = zoomed ? "适应屏宽" : "放大 1.8x";
      });
    }
  }

  async function runScanAudit(targetIds) {
    if (!EL.LLM || typeof EL.LLM.auditWords !== "function") {
      scanAuditError = "核对模块不可用";
      isAuditingWords = false;
      if (scanStep === "confirm") renderCurrent();
      return;
    }
    const idSet = Array.isArray(targetIds) ? new Set(targetIds) : null;
    const targets = scanItems.filter((it) => {
      if (!String(it.word || "").trim()) return false;
      if (idSet) return idSet.has(it.id);
      return it.auditStatus !== "ignored";
    });
    if (!targets.length) {
      isAuditingWords = false;
      scanAuditError = "";
      if (scanStep === "confirm") renderCurrent();
      return;
    }

    const myAuditRun = ++scanAuditRunId;
    const snapshots = targets.map((it) => ({
      id: it.id,
      word: String(it.word || "").trim(),
      pos: String(it.pos || "").trim(),
      meaning: String(it.meaning || "").trim()
    }));

    isAuditingWords = true;
    scanAuditError = "";
    if (scanStep === "confirm") renderCurrent();

    try {
      const res = await EL.LLM.auditWords({ words: snapshots });
      if (myAuditRun !== scanAuditRunId || scanStep !== "confirm") return;
      const items = (res && Array.isArray(res.items)) ? res.items : [];
      snapshots.forEach((snap, idx) => {
        const cur = scanItems.find((x) => x.id === snap.id);
        const verdict = items[idx];
        if (!cur || !verdict) return;
        // Skip overwriting if user edited the word while audit was in flight
        if (String(cur.word || "").trim().toLowerCase() !== snap.word.toLowerCase()) return;
        cur.auditStatus = verdict.status || "uncertain";
        cur.suggestedWord = verdict.suggestedWord || "";
        cur.suggestedMeaning = verdict.suggestedMeaning || "";
        cur.issueNote = verdict.reason || "";
        cur.auditDirty = false;
        if (!cur.rawWord) cur.rawWord = snap.word;
      });
      scanAuditError = "";
    } catch (err) {
      if (myAuditRun !== scanAuditRunId || scanStep !== "confirm") return;
      scanAuditError = (err && err.message) || "自动拼写核对失败";
    } finally {
      if (myAuditRun === scanAuditRunId) {
        isAuditingWords = false;
        if (scanStep === "confirm") renderCurrent();
      }
    }
  }

  const PASTE_LINE_PREFIX_RE = /^(?:(?:\(\d+\)|（\d+）|\[\d+\]|【\d+】|\d+\s*[.、)\]:：]|[\u2460-\u2473])|[-*•·\u25aa\u25ab\u25cf\u25cb\u25c6\u25c7\u27a4\u25ba]+)\s*/;
  const PASTE_POS_ATOM = "(?:modal\\s+v|interj|prep|conj|pron|abbr|adj|adv|art|aux|det|int|num|phr|vt|vi|pl|ad|n|v|a)\\.";
  const PASTE_POS_COMPOUND = `(?:${PASTE_POS_ATOM}(?:\\s*[&/／]\\s*${PASTE_POS_ATOM})*)`;
  const PASTE_IPA_RE = /^([a-zA-Z][a-zA-Z0-9\s'\-\.]{0,56}?)\s+(\/[^\/\n]{1,44}\/|\[[^\]\n\u3400-\u9fff]{2,44}\])(?:\s+(.*)|$)/;
  const PASTE_POS_START_RE = new RegExp(
    `^(?:\\((${PASTE_POS_COMPOUND})\\)|（(${PASTE_POS_COMPOUND})）|(${PASTE_POS_COMPOUND}))(?=$|\\s|[:：\\-—–\\t\\u3400-\\u9fff])\\s*[:：\\-—–\\t]?\\s*(.*)$`,
    "i"
  );
  const PASTE_POS_LINE_RE = new RegExp(
    `^([a-zA-Z][a-zA-Z0-9\\s'\\-\\.]{0,56}?)(?:\\s*[:：\\-—–\\t]\\s*|\\s+)(?:\\((${PASTE_POS_COMPOUND})\\)|（(${PASTE_POS_COMPOUND})）|(${PASTE_POS_COMPOUND}))(?=$|\\s|[:：\\-—–\\t\\u3400-\\u9fff])\\s*[:：\\-—–\\t]?\\s*(.*)$`,
    "i"
  );

  function stripPasteLeadingMarkers(str) {
    let out = String(str || "").trim();
    let guard = 0;
    while (guard < 3 && PASTE_LINE_PREFIX_RE.test(out)) {
      out = out.replace(PASTE_LINE_PREFIX_RE, "").trim();
      guard += 1;
    }
    return out;
  }

  function cleanParsedWordToken(wordRaw) {
    let w = stripPasteLeadingMarkers(wordRaw).replace(/\s+/g, " ").trim();
    w = w.replace(/^[,;:!?'"()[\]（）、]+/, "").replace(/[,;:!?'"()[\]（）、]+$/, "").trim();
    // Preserve trailing period only for known abbreviations like sb. / sth. / a.m. / p.m.
    if (w.endsWith(".") && !/(?:sb|sth|a\.m|p\.m|etc|e\.g|i\.e)\.$/i.test(w)) {
      w = w.replace(/\.+$/, "").trim();
    }
    return w;
  }

  function looksLikeBracketIpa(bracketToken) {
    const inner = String(bracketToken || "").slice(1, -1).trim();
    if (inner.length < 2) return false;
    if (/^(?:u|c|u\/c|c\/u|pl\.?|sb\.?|sth\.?|doing|to\s+do|adj\.?|adv\.?|n\.?|v\.?)$/i.test(inner)) {
      return false;
    }
    return true;
  }

  function parsePastedWordText(rawText) {
    const text = String(rawText || "").replace(/\r\n/g, "\n").trim();
    if (!text) return [];
    const lines = text.split("\n");
    const items = [];
    const seen = new Set();
    const pushWord = (wordRaw, meaningRaw, posRaw, ipaRaw) => {
      const w = cleanParsedWordToken(wordRaw);
      if (!w || !/[a-zA-Z]/.test(w) || /[\u3400-\u9fff]/.test(w) || w.length > 64) return;
      const key = w.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const cleanPos = String(posRaw || "").replace(/\s+/g, " ").trim().slice(0, 24);
      const cleanIpa = String(ipaRaw || "").trim().slice(0, 48);
      const cleanMeaning = String(meaningRaw || "").replace(/^[:：\-—–\t\s]+/, "").trim().slice(0, 120);
      items.push(
        makeScanItem(
          {
            id: "sc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6) + "_" + items.length,
            word: w,
            ipa: cleanIpa,
            pos: cleanPos,
            meaning: cleanMeaning,
            checked: true
          },
          items.length
        )
      );
    };

    lines.forEach((line) => {
      const cleanLine = stripPasteLeadingMarkers(line);
      if (!cleanLine) return;

      // 1. Word/phrase + IPA (/.../ or [...]) + optional POS + optional meaning
      const ipaMatch = cleanLine.match(PASTE_IPA_RE);
      if (ipaMatch && (ipaMatch[2].startsWith("/") || looksLikeBracketIpa(ipaMatch[2]))) {
        const engPart = ipaMatch[1].trim();
        const ipaPart = ipaMatch[2].trim();
        const tail = String(ipaMatch[3] || "").trim();
        const tailPos = tail.match(PASTE_POS_START_RE);
        if (tailPos) {
          const posVal = (tailPos[1] || tailPos[2] || tailPos[3] || "").trim();
          pushWord(engPart, tailPos[4] || "", posVal, ipaPart);
        } else {
          pushWord(engPart, tail, "", ipaPart);
        }
        return;
      }

      // 2. Word/phrase + explicit POS marker + optional Chinese meaning (preserves Chinese commas/semicolons/brackets)
      const posMatch = cleanLine.match(PASTE_POS_LINE_RE);
      if (posMatch) {
        const posVal = (posMatch[2] || posMatch[3] || posMatch[4] || "").trim();
        pushWord(posMatch[1], posMatch[5] || "", posVal, "");
        return;
      }

      // 3. Word/phrase + Chinese meaning (without explicit POS); keep full Chinese punctuation intact
      const cjkIdx = cleanLine.search(/[\u3400-\u9fff]/);
      if (cjkIdx > 0) {
        let splitIdx = cjkIdx;
        const beforeCjk = cleanLine.slice(0, cjkIdx);
        const leadPrefix = beforeCjk.match(/(?:(?:\s+|[:：\-—–\t]\s*)((?:\[[UC]\]\s*|[（(【「『]+\s*)+))$/i);
        if (leadPrefix && leadPrefix[1]) {
          splitIdx = cjkIdx - leadPrefix[1].length;
        }
        const leftRaw = cleanLine.slice(0, splitIdx).replace(/[:：\-—–\t\s]+$/, "").trim();
        const rightRaw = cleanLine.slice(splitIdx).trim();
        if (leftRaw && /[a-zA-Z]/.test(leftRaw) && !/[\u3400-\u9fff]/.test(leftRaw)) {
          pushWord(leftRaw, rightRaw, "", "");
          return;
        }
      }

      // 4. Pure English line (no Chinese / IPA / POS): split only on explicit list delimiters or 7+ bare words
      if (/[,，;；、|\t/]/.test(cleanLine)) {
        cleanLine.split(/[,，;；、|\t/]+/).forEach((part) => {
          const trimmedPart = part.trim();
          if (trimmedPart) pushWord(trimmedPart, "", "", "");
        });
        return;
      }

      const spaceWords = cleanLine.split(/\s+/).filter(Boolean);
      if (spaceWords.length >= 7 && spaceWords.every((t) => /^[a-zA-Z'\-]+$/.test(t))) {
        spaceWords.forEach((t) => pushWord(t, "", "", ""));
      } else {
        pushWord(cleanLine, "", "", "");
      }
    });
    return items.slice(0, 40);
  }

  function compressImageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//i.test(file.type || "")) {
        reject(new Error("请选择有效的图片文件（JPG / PNG / WebP）"));
        return;
      }
      if (file.size > PHOTO_MAX_BYTES) {
        reject(new Error("图片超过 15MB，请裁切或换一张清晰小图"));
        return;
      }
      const encodeCanvas = (imgSource, srcW, srcH, maxSide, quality) => {
        const scale = Math.min(1, maxSide / Math.max(srcW, srcH, 1));
        const w = Math.max(1, Math.round(srcW * scale));
        const h = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("当前浏览器不支持图片压缩");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(imgSource, 0, 0, w, h);
        return { dataUrl: canvas.toDataURL("image/jpeg", quality), width: w, height: h };
      };
      const finish = (imgSource, srcW, srcH) => {
        try {
          let out = encodeCanvas(imgSource, srcW, srcH, 1920, 0.85);
          if (out.dataUrl.length > 1600000) {
            out = encodeCanvas(imgSource, srcW, srcH, 1600, 0.75);
          }
          const approxKB = Math.round((out.dataUrl.length * 0.75) / 1024);
          resolve({ dataUrl: out.dataUrl, width: out.width, height: out.height, approxKB });
        } catch (err) {
          reject(err);
        }
      };

      const reader = new FileReader();
      reader.onerror = () => reject(new Error("读取图片失败，请重试"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("无法解析该图片，请换一张 JPG/PNG 图片"));
        img.onload = () => finish(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  function getVisionStatusInfo() {
    const s = EL.Store.getState().settings || {};
    const mainBase = String(s.apiBaseUrl || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
    const visBase = String(s.visionBaseUrl || "").trim().replace(/\/+$/, "");
    const visModel = String(s.visionModel || "").trim();
    const visKey = String(s.visionApiKey || "").trim();
    const sameHost = !visBase || visBase.toLowerCase() === mainBase.toLowerCase();
    const activeBase = visBase || mainBase;
    const activeModel = visModel || String(s.model || "gpt-4o-mini").trim();
    const activeKey = visKey || (sameHost ? String(s.apiKey || "").trim() : "");
    const isCustom = Boolean(visBase || visModel || visKey);
    const missingKey = !activeKey && !isLocalApiUrl(activeBase);
    return { activeBase, activeModel, isCustom, missingKey };
  }

  function cleanupPasteListener() {
    if (pasteKeyHandler) {
      document.removeEventListener("paste", pasteKeyHandler);
      pasteKeyHandler = null;
    }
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
      cefr: String(item.cefr || "").trim(),
      topic: String(item.topic || "拍照采集").trim(),
      source: item.source === "photo" || item.source === "manual" || item.source === "ai" ? item.source : "ai",
      batchId: String(item.batchId || "").trim()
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
        batchSize: 10,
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
        batchSize: session.batchSize || 10,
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

    if (activeBatch && Array.isArray(activeBatch.wordKeys)) {
      activeBatch.wordKeys = activeBatch.wordKeys.filter((k) => Boolean(EL.Store.getWord(k)));
      if (!activeBatch.wordKeys.length && !activeBatch.partStatuses.some((p) => p.status === "loading")) {
        activeBatch = null;
      }
    }

    dictQueue = dictQueue.filter((k) => Boolean(EL.Store.getWord(k)));
    Object.keys(dictRecords).forEach((k) => {
      if (!EL.Store.getWord(k)) delete dictRecords[k];
    });
    if (!dictQueue.length) {
      dictIndex = 0;
      dictRoundTotal = 0;
    }
    if (dictIndex >= dictQueue.length || (dictSubmitted && (!dictQueue[dictIndex] || !EL.Store.getWord(dictQueue[dictIndex])))) {
      dictSubmitted = null;
      dictHintVisible = false;
    }
    if (activeArticleId && !findArticleById(activeArticleId)) {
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

  function renderIpaLineHtml(usIpa, ukIpa, cls) {
    const us = String(usIpa || "").trim();
    const uk = String(ukIpa || "").trim();
    const parts = [];
    if (us) parts.push(`US ${EL.escapeHtml(us)}`);
    if (uk) parts.push(`UK ${EL.escapeHtml(uk)}`);
    if (!parts.length) return "";
    return `<div class="${cls || "word-ipa"}">${parts.join(" &nbsp;·&nbsp; ")}</div>`;
  }

  function openConfirmModal(opts) {
    const cfg = opts || {};
    const title = String(cfg.title || "请确认");
    const message = String(cfg.message || "");
    const confirmText = String(cfg.confirmText || "确认");
    const cancelText = String(cfg.cancelText || "取消");
    const btnCls = cfg.danger ? "btn btn-danger" : "btn btn-primary";
    EL.App.openModal(`
      <div class="stack confirm-modal-body">
        <div class="row-between">
          <h3 style="margin:0;">${EL.escapeHtml(title)}</h3>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-confirm-close" aria-label="关闭">×</button>
        </div>
        <p class="confirm-modal-msg">${EL.escapeHtml(message)}</p>
        <div class="row confirm-modal-actions">
          <button type="button" class="btn btn-ghost" id="btn-confirm-cancel">${EL.escapeHtml(cancelText)}</button>
          <button type="button" class="${btnCls}" id="btn-confirm-ok">${EL.escapeHtml(confirmText)}</button>
        </div>
      </div>
    `);
    const mr = document.getElementById("modal-root");
    if (!mr) return;
    const cancel = () => {
      EL.App.closeModal();
      if (typeof cfg.onCancel === "function") cfg.onCancel();
    };
    const closeBtn = mr.querySelector("#btn-confirm-close");
    const cancelBtn = mr.querySelector("#btn-confirm-cancel");
    const okBtn = mr.querySelector("#btn-confirm-ok");
    if (closeBtn) closeBtn.addEventListener("click", cancel);
    if (cancelBtn) cancelBtn.addEventListener("click", cancel);
    if (okBtn) {
      okBtn.addEventListener("click", () => {
        EL.App.closeModal();
        if (typeof cfg.onConfirm === "function") cfg.onConfirm();
      });
      okBtn.focus();
    }
  }

  function emitSubTabSync() {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
      try {
        window.dispatchEvent(new CustomEvent("wordnote:subtab", { detail: { subtab: activeSubTab } }));
      } catch (_) {}
    }
  }

  function renderWordCard(w, opts) {
    const options = opts || {};
    const isMastered = w.status === "mastered";
    const collocs = (w.collocations || [])
      .map((c) => String(c || "").trim())
      .filter(Boolean)
      .map((c) => `<span class="tag">${EL.escapeHtml(c)}</span>`)
      .join("");
    const hideMastered = Boolean(options.hideMastered);
    const meaningText = String(w.meaning || "").trim();
    const exampleText = String(w.example || "").trim();
    const exampleZhText = String(w.exampleZh || "").trim();
    const tipText = String(w.tip || "").trim();
    const ipaHtml = renderIpaLineHtml(w.usIpa, w.ukIpa, "word-ipa");

    return `
      <div class="word-card">
        <div class="word-head">
          <div>
            <span class="word-term">${EL.escapeHtml(w.word)}</span>
            ${w.pos ? `<span class="tag">${EL.escapeHtml(w.pos)}</span>` : ""}
            ${w.cefr ? `<span class="cefr-badge">${EL.escapeHtml(w.cefr)}</span>` : ""}
          </div>
          ${renderAudioButtons(w.word)}
        </div>

        ${ipaHtml}

        ${meaningText ? `<div><strong>释义：</strong>${EL.escapeHtml(meaningText)}</div>` : ""}

        ${collocs ? `<div class="chip-list">${collocs}</div>` : ""}

        ${
          exampleText
            ? `<div class="example-box">
                <div class="row-between">
                  <span>${EL.escapeHtml(exampleText)}</span>
                  <button type="button" class="audio-btn" data-speak-text="${EL.escapeHtml(exampleText)}">${ICON_SPEAKER} 读例句</button>
                </div>
                ${exampleZhText ? `<div class="hint" style="margin-top:4px;">${EL.escapeHtml(exampleZhText)}</div>` : ""}
              </div>`
            : ""
        }

        ${tipText ? `<div class="hint">助记：${EL.escapeHtml(tipText)}</div>` : ""}

        ${
          options.showActions !== false
            ? `<div class="row-between" style="margin-top:4px;">
                ${
                  hideMastered
                    ? `<span></span>`
                    : `<button type="button" class="btn btn-sm ${isMastered ? "btn-success" : "btn-ghost"}" data-toggle-mastered="${EL.escapeHtml(w.key)}">
                        ${isMastered ? "已掌握（恢复学习）" : "已认识（跳过）"}
                      </button>`
                }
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
      batchSize: 10,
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
  }

  function updateBatchArticleDom() {
    if (!rootEl || activeSubTab !== "article") return;
    renderCurrent();
  }

  function mergeEnrichedIntoWord(existing, enriched) {
    if (!existing || !enriched) return existing;
    const pick = (cur, next) => {
      const c = String(cur || "").trim();
      const n = String(next || "").trim();
      return c || n;
    };
    return Object.assign({}, existing, {
      ukIpa: pick(existing.ukIpa, enriched.ukIpa),
      usIpa: pick(existing.usIpa, enriched.usIpa),
      pos: pick(existing.pos, enriched.pos),
      meaning: pick(existing.meaning, enriched.meaning),
      collocations:
        Array.isArray(existing.collocations) && existing.collocations.length
          ? existing.collocations
          : Array.isArray(enriched.collocations)
            ? enriched.collocations.slice(0, 4).map((c) => String(c || "").trim()).filter(Boolean)
            : [],
      example: pick(existing.example, enriched.example),
      exampleZh: pick(existing.exampleZh, enriched.exampleZh),
      tip: pick(existing.tip, enriched.tip),
      cefr: pick(existing.cefr, enriched.cefr),
      updatedAt: Date.now()
    });
  }

  async function runBatchEnrich(batch, runId) {
    if (!batch || !batch.wordKeys.length) return;
    const toEnrich = batch.wordKeys
      .map((k) => EL.Store.getWord(k))
      .filter((w) => w && (!w.example || !w.usIpa || !w.meaning || !w.cefr));
    if (!toEnrich.length) {
      batch.enriching = false;
      batch.enrichDone = true;
      batch.enrichError = "";
      return;
    }

    batch.enriching = true;
    batch.enrichError = "";
    batch.enrichDone = false;
    const chunkSizes = splitBatches(toEnrich.length, 10);
    let offset = 0;

    try {
      for (let i = 0; i < chunkSizes.length; i += 1) {
        if (runId !== batchRunId || activeBatch !== batch) return;
        const slice = toEnrich.slice(offset, offset + chunkSizes[i]);
        offset += chunkSizes[i];
        const enrichedList = await EL.LLM.enrichWords({
          words: slice.map((w) => ({ word: w.word, pos: w.pos, meaning: w.meaning }))
        });
        if (runId !== batchRunId || activeBatch !== batch) return;
        const byKey = new Map();
        enrichedList.forEach((e) => {
          if (e && e.word) byKey.set(String(e.word).trim().toLowerCase(), e);
        });
        for (let j = 0; j < slice.length; j += 1) {
          const orig = EL.Store.getWord(slice[j].key);
          const match = byKey.get(slice[j].key);
          if (orig && match) {
            await EL.Store.upsertWord(mergeEnrichedIntoWord(orig, match), { deferSave: true });
            // Keep active flashcard session updated smoothly if user already launched it
            if (activeSession && activeSession.kind === "learn" && !activeSession.settledSummary) {
              const sWord = activeSession.words.find((sw) => sw.key === orig.key);
              const updated = EL.Store.getWord(orig.key);
              if (sWord && updated) {
                Object.assign(sWord, sanitizeWordForSession(updated));
              }
            }
          }
        }
        await EL.Store.save();
      }
      if (runId !== batchRunId || activeBatch !== batch) return;
      batch.enriching = false;
      batch.enrichDone = true;
      batch.enrichError = "";
      if (activeSession && activeSession.kind === "learn" && !activeSession.settledSummary) {
        saveSessionToStorage(activeSession);
      }
      updateBatchArticleDom();
    } catch (err) {
      if (runId !== batchRunId || activeBatch !== batch) return;
      batch.enriching = false;
      batch.enrichError = (err && err.message) || "词卡详情补全失败";
      updateBatchArticleDom();
    }
  }

  async function generateSingleBatchPart(batch, partIdx, runId) {
    const groupWords = batch.groups[partIdx];
    const partState = batch.partStatuses[partIdx];
    if (!groupWords || !partState) return;

    partState.status = "loading";
    partState.error = "";
    updateBatchArticleDom();

    const prevTitles = [];
    for (let i = 0; i < batch.partStatuses.length; i += 1) {
      if (i === partIdx) continue;
      const aid = batch.partStatuses[i].articleId;
      const art = aid ? findArticleById(aid) : null;
      if (art && art.title) prevTitles.push(art.title);
    }

    try {
      const generated = await EL.LLM.generateArticle({
        targetWords: groupWords,
        style: batch.style || articleStyle,
        partIndex: partIdx + 1,
        partTotal: batch.groups.length,
        avoidTopicHint: prevTitles.join("; "),
        themeZh: (batch.themes && batch.themes[partIdx]) || ""
      });
      if (runId !== batchRunId || activeBatch !== batch) return;
      const missingWords = findMissingTargetWords(generated.content, groupWords);
      const oldArticleId = partState.articleId;
      const tempItem = buildTempArticle({
        title: generated.title || `Part ${partIdx + 1} Reading`,
        style: batch.style || articleStyle,
        targetWords: groupWords.slice(),
        content: generated.content,
        translation: generated.translation || "",
        sourceBatchId: batch.batchId,
        partIndex: partIdx + 1,
        partTotal: batch.groups.length,
        missingWords,
        grammarPoints: []
      });
      if (oldArticleId) {
        tempArticles = tempArticles.filter((a) => a.id !== oldArticleId);
      }
      tempArticles.unshift(tempItem);
      partState.status = "done";
      partState.articleId = tempItem.id;
      partState.error = "";
      if (partIdx === 0 || !activeArticleId || activeArticleId === oldArticleId) {
        activeArticleId = tempItem.id;
        showTranslation = false;
      }
      updateBatchArticleDom();
    } catch (err) {
      if (runId !== batchRunId || activeBatch !== batch) return;
      partState.status = "error";
      partState.error = (err && err.message) || "生成失败";
      updateBatchArticleDom();
    }
  }

  async function runBatchArticles(batch, runId) {
    for (let i = 0; i < batch.groups.length; i += 1) {
      if (runId !== batchRunId || activeBatch !== batch) return;
      if (batch.partStatuses[i].status === "done") continue;
      await generateSingleBatchPart(batch, i, runId);
    }
  }

  async function handlePhotoFile(file, isAppend) {
    if (isScanningImage || !file) return;
    const appendMode = Boolean(isAppend && scanStep === "confirm" && scanItems.length);
    const prevPreviewUrl = scanPreviewUrl;
    const prevSource = scanSource;
    const prevStep = scanStep;
    const myRun = ++scanRunId;
    let succeeded = false;
    scanAuditRunId += 1;
    isAuditingWords = false;
    scanAppendMode = appendMode;
    isScanningImage = true;
    scanError = "";
    if (!appendMode) {
      scanSource = "photo";
      scanPreviewUrl = "";
    }
    renderCurrent();

    try {
      const compressed = await compressImageToDataUrl(file);
      if (myRun !== scanRunId) return;
      const existing = EL.Store.getAllWords().map((w) => w.word).slice(0, 80);
      const res = await EL.LLM.extractWordsFromImage({
        imageDataUrl: compressed.dataUrl,
        scanMode,
        existingWords: existing
      });
      if (myRun !== scanRunId) return;

      const unreadableArr = Array.isArray(res.unreadable) ? res.unreadable : [];
      const baseTs = Date.now();
      const wordEntries = res.words.map((item, idx) =>
        makeScanItem(
          {
            id: "sc_" + baseTs + "_" + idx,
            word: item.word,
            rawWord: item.word,
            pos: item.pos || "",
            meaning: item.meaning || "",
            checked: true,
            certainty: item.certainty || "high",
            locationHint: item.locationHint || "",
            auditStatus: "pending"
          },
          idx
        )
      );
      const unreadableEntries = unreadableArr.map((u, idx) =>
        makeScanItem(
          {
            id: "sc_u_" + baseTs + "_" + idx,
            word: "",
            rawWord: u.rawGuess || "",
            pos: "",
            meaning: "",
            checked: false,
            certainty: "low",
            locationHint: u.locationHint || "",
            auditStatus: "unreadable",
            issueNote: u.reason || "字迹模糊，请对照原图补填"
          },
          idx
        )
      );

      let idsToAudit = [];
      if (appendMode) {
        const existingKeys = new Set(
          scanItems
            .map((it) => String(it.word || "").trim().toLowerCase())
            .filter(Boolean)
        );
        const newWords = [];
        wordEntries.forEach((entry) => {
          const k = entry.word.toLowerCase();
          if (existingKeys.has(k)) return;
          existingKeys.add(k);
          newWords.push(entry);
        });
        scanItems = scanItems.concat(newWords, unreadableEntries);
        idsToAudit = newWords.map((it) => it.id);
        scanPreviewUrl = compressed.dataUrl;
        scanSource = "photo";
        scanTruncated = scanTruncated || Boolean(res.truncated);
        if (typeof res.totalVisible === "number" && typeof scanTotalVisible === "number") {
          scanTotalVisible += res.totalVisible;
        } else {
          scanTotalVisible = null;
        }
        scanUnreadableCount += unreadableEntries.length;
        const msg = newWords.length || unreadableEntries.length
          ? `已追加 ${newWords.length} 词${unreadableEntries.length ? `，另标出 ${unreadableEntries.length} 处模糊项` : ""}`
          : "未发现新的未录入词";
        EL.App.toast(msg, "success");
      } else {
        scanPreviewUrl = compressed.dataUrl;
        scanSource = "photo";
        scanTruncated = Boolean(res.truncated);
        scanTotalVisible = typeof res.totalVisible === "number" ? res.totalVisible : null;
        scanUnreadableCount = unreadableEntries.length;
        scanItems = wordEntries.concat(unreadableEntries);
        idsToAudit = wordEntries.map((it) => it.id);
      }

      scanStep = "confirm";
      scanError = "";
      scanAuditError = "";
      isScanningImage = false;
      scanAppendMode = false;
      succeeded = true;
      renderCurrent();

      if (idsToAudit.length) {
        runScanAudit(idsToAudit);
      }
      return;
    } catch (err) {
      if (myRun !== scanRunId) return;
      const errMsg = (err && err.message) || "识别失败，请重试或改用「贴词录入」";
      if (appendMode) {
        scanPreviewUrl = prevPreviewUrl;
        scanSource = prevSource;
        scanStep = prevStep;
        EL.App.toast(`追加识图失败：${errMsg}`, "danger");
      } else {
        scanPreviewUrl = "";
        scanError = errMsg;
        EL.App.toast(scanError, "danger");
        scanStep = "entry";
      }
    } finally {
      if (myRun === scanRunId && !succeeded) {
        isScanningImage = false;
        scanAppendMode = false;
        renderCurrent();
      }
    }
  }

  function handlePasteTextConfirm() {
    const parsed = parsePastedWordText(pasteRawText);
    if (!parsed.length) {
      EL.App.toast("未解析到英文单词，请检查粘贴内容", "warn");
      return;
    }
    scanAuditRunId += 1;
    scanSource = "manual";
    scanPreviewUrl = "";
    scanTruncated = false;
    scanTotalVisible = null;
    scanUnreadableCount = 0;
    scanError = "";
    scanAuditError = "";
    scanAppendMode = false;
    scanItems = parsed;
    scanStep = "confirm";
    renderCurrent();
    runScanAudit(parsed.map((it) => it.id));
  }

  function applyBatchPlan(batch, groups, themes, uncoveredAttached, isManualSplit, runId) {
    batch.groups = groups;
    batch.themes = themes;
    batch.uncoveredAttached = uncoveredAttached || 0;
    batch.manualSplit = Boolean(isManualSplit);
    batch.planning = false;
    batch.planError = "";
    batch.partStatuses = groups.map(() => ({ status: "pending", articleId: "", error: "" }));
    selectedArticleWords = (groups[0] || []).slice();
    updateBatchArticleDom();
    runBatchArticles(batch, runId);
  }

  async function runBatchPlan(batch, runId) {
    if (!batch) return;
    batch.planning = true;
    batch.planError = "";
    updateBatchArticleDom();
    try {
      const planRes = await EL.LLM.planArticleGroups({ words: batch.wordInputs });
      if (runId !== batchRunId || activeBatch !== batch) return;
      const groups = planRes.groups.map((g) => g.words);
      const themes = planRes.groups.map((g) => g.themeZh || "");
      applyBatchPlan(batch, groups, themes, planRes.uncoveredAttached || 0, false, runId);
    } catch (err) {
      if (runId !== batchRunId || activeBatch !== batch) return;
      batch.planning = false;
      batch.planError = (err && err.message) || "AI 分篇失败";
      updateBatchArticleDom();
    }
  }

  async function saveConfirmedScanItems() {
    const checked = scanItems
      .filter((item) => item.checked && String(item.word || "").trim().length > 0)
      .map((item) => ({
        word: String(item.word).trim(),
        ipa: String(item.ipa || "").trim(),
        pos: String(item.pos || "").trim(),
        meaning: String(item.meaning || "").trim()
      }));
    if (!checked.length) {
      EL.App.toast("请至少勾选 1 个单词", "warn");
      return null;
    }
    if (checked.length > PHOTO_MAX_WORDS) {
      EL.App.toast(`单批最多支持 ${PHOTO_MAX_WORDS} 词，请取消部分勾选后分批学习`, "warn");
      return null;
    }

    const unresolvedIssues = scanItems.filter(
      (item) =>
        item.checked &&
        String(item.word || "").trim().length > 0 &&
        (item.auditStatus === "typo" || item.auditStatus === "meaning_mismatch")
    );
    if (unresolvedIssues.length) {
      const sample = unresolvedIssues.slice(0, 3).map((x) => x.word).join("、");
      if (
        !window.confirm(
          `还有 ${unresolvedIssues.length} 个疑似拼错或释义不符的单词未处理（${sample}${unresolvedIssues.length > 3 ? " 等" : ""}），确定仍按当前拼写录入吗？`
        )
      ) {
        return null;
      }
    }

    const dedup = [];
    const seen = new Set();
    checked.forEach((item) => {
      const k = item.word.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      dedup.push(item);
    });

    const source = scanSource;
    const batchId = "batch_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    const savedKeys = [];
    for (let i = 0; i < dedup.length; i += 1) {
      const item = dedup[i];
      const existing = EL.Store.getWord(item.word);
      const rec = await EL.Store.upsertWord(
        {
          word: item.word,
          usIpa: (existing && existing.usIpa) || item.ipa || "",
          pos: item.pos || (existing && existing.pos) || "",
          meaning: item.meaning || (existing && existing.meaning) || "",
          cefr: (existing && existing.cefr) || "",
          topic: source === "photo" ? "拍照采集" : "手动录入",
          source,
          batchId,
          status: "learning"
        },
        { deferSave: true }
      );
      if (rec) savedKeys.push(rec.key);
    }
    await EL.Store.save();

    // Release raw preview image and transient audit state from memory right after confirmation.
    resetScanState();
    lastGeneratedKeys = savedKeys.slice();
    selectedArticleWords = dedup.map((d) => d.word).slice(0, 8);
    return { batchId, savedKeys, dedup, source };
  }

  async function confirmScanAndGenerateArticles() {
    const saved = await saveConfirmedScanItems();
    if (!saved) return;

    const runId = ++batchRunId;
    activeBatch = {
      batchId: saved.batchId,
      source: saved.source,
      wordKeys: saved.savedKeys,
      wordInputs: saved.dedup.map((d) => ({ word: d.word, meaning: d.meaning })),
      groups: [],
      themes: [],
      uncoveredAttached: 0,
      manualSplit: false,
      planning: true,
      planError: "",
      style: articleStyle,
      partStatuses: [],
      enriching: false,
      enrichDone: false,
      enrichError: ""
    };
    tempArticles = [];
    activeArticleId = null;
    showTranslation = false;
    EL.Speech.stop();
    cleanupFlashcardKeys();
    cleanupPasteListener();
    activeSubTab = "article";
    renderCurrent();

    // Run semantic grouping (then article generation) & background card enrichment concurrently
    runBatchPlan(activeBatch, runId);
    runBatchEnrich(activeBatch, runId);
  }

  async function confirmScanDirect(targetAction) {
    const saved = await saveConfirmedScanItems();
    if (!saved) return;

    const runId = ++batchRunId;
    activeBatch = {
      batchId: saved.batchId,
      source: saved.source,
      wordKeys: saved.savedKeys,
      wordInputs: saved.dedup.map((d) => ({ word: d.word, meaning: d.meaning })),
      groups: [],
      themes: [],
      uncoveredAttached: 0,
      manualSplit: false,
      planning: false,
      planError: "",
      style: articleStyle,
      partStatuses: [],
      enriching: false,
      enrichDone: false,
      enrichError: ""
    };
    cleanupPasteListener();

    // Only trigger background card enrichment when main API is configured (no doomed error when offline/keyless)
    if (hasMainApiConfigured()) {
      runBatchEnrich(activeBatch, runId);
    }

    if (targetAction === "dictation") {
      dictPool = "today";
      buildDictationQueue(saved.savedKeys);
      EL.Speech.stop();
      cleanupFlashcardKeys();
      activeSubTab = "dictation";
      EL.App.toast(`已入库 ${saved.savedKeys.length} 词，开始听写`, "success");
      renderCurrent();
      autoSpeakDictationWordIfAudio();
    } else {
      const started = startBatchFlashcard(activeBatch);
      EL.App.toast(
        started ? `已入库 ${saved.savedKeys.length} 词，开始闪卡学习` : `已入库 ${saved.savedKeys.length} 词`,
        "success"
      );
    }
  }

  function startBatchFlashcard(batch) {
    if (!batch || !batch.wordKeys.length) {
      EL.App.toast("本批没有可背的单词", "warn");
      return false;
    }
    const saved = loadSavedSession();
    if (saved && saved.queue.length > 0) {
      if (!window.confirm("你有一组未结算的闪卡进度，开启本批闪卡会覆盖它，确定继续吗？")) return false;
    }
    const words = batch.wordKeys
      .map((k) => {
        const w = EL.Store.getWord(k);
        if (!w) return null;
        return Object.assign({}, w, { meaning: w.meaning || "待补全释义" });
      })
      .filter(Boolean);
    if (!words.length) {
      EL.App.toast("本批单词已从词库移除", "warn");
      return false;
    }
    activeSessionRunId += 1;
    const session = createSessionObject("learn", words, words.length, false);
    activeSession = session;
    saveSessionToStorage(session);
    EL.Speech.stop();
    activeSubTab = "learn";
    renderCurrent();
    return true;
  }

  function startReviewSession(forceFreePractice, customKeys) {
    const saved = loadSavedSession();
    if (saved && saved.kind !== "review" && saved.queue.length > 0) {
      if (!window.confirm("你有一组未结算的学习进度，开始复习会覆盖它，确定继续吗？")) return;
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
    if (!activeSession.currentKey && activeSession.queue.length > 0) {
      prepareCurrentCard(activeSession);
    }
    saveSessionToStorage(activeSession);
    renderCurrent();
  }

  function discardSavedSession() {
    const saved = loadSavedSession();
    const stats = saved ? getSessionStats(saved) : { answered: 0 };
    if (stats.answered > 0) {
      if (!window.confirm(`确定放弃未结算的 ${stats.answered} 词进度吗？`)) return;
    }
    activeSessionRunId += 1;
    activeSession = null;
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

  async function executeSettleSession(session, answeredKeys) {
    if (!session || isSettlingSession || session.settledSummary) return;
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
          const existingInStore = EL.Store.getWord(wordObj.key);
          const payloadWord = existingInStore
            ? Object.assign({}, existingInStore, {
                status: existingInStore.status || "learning"
              })
            : Object.assign({}, wordObj, {
                topic: wordObj.topic || "拍照采集",
                status: "learning"
              });
          const saved = await EL.Store.upsertWord(payloadWord, { deferSave: true });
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

  async function settleSession(session, isEarly) {
    if (!session || isSettlingSession || session.settledSummary) return;
    const answeredKeys = Object.keys(session.records || {}).filter((k) => {
      const r = session.records[k];
      return r && r.attempts > 0;
    });

    if (isEarly) {
      if (!answeredKeys.length) {
        openConfirmModal({
          title: "退出本轮练习",
          message: "本轮还没有作答，确定退出吗？",
          confirmText: "确定退出",
          cancelText: "继续练习",
          onConfirm: () => {
            activeSessionRunId += 1;
            activeSession = null;
            clearSavedSession();
            renderCurrent();
          }
        });
        return;
      }
      const stillPending = session.queue.length > 0 || session.loadingBatch || session.words.length < session.targetCount;
      if (stillPending) {
        openConfirmModal({
          title: "提前结算本轮",
          message: `已完成 ${answeredKeys.length} 词，确定现在提前结算成绩并结束本轮吗？`,
          confirmText: "提前结算",
          cancelText: "继续答题",
          onConfirm: () => {
            executeSettleSession(session, answeredKeys);
          }
        });
        return;
      }
    }

    await executeSettleSession(session, answeredKeys);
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

    const fcIpaHtml = renderIpaLineHtml(w.usIpa, w.ukIpa, "fc-ipa");

    return `
      <div class="card fc-card">
        ${topBar}
        <div class="fc-hero">
          ${!session.revealed && statusTag ? `<div style="margin-bottom:6px;">${statusTag}</div>` : ""}
          <div class="fc-word">${EL.escapeHtml(w.word)}</div>
          ${fcIpaHtml}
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

    const saved = loadSavedSession();
    const hasSavedLearn = saved && saved.kind === "learn" && saved.queue.length > 0;
    const vis = getVisionStatusInfo();

    if (isScanningImage) {
      return `
        <div class="card fc-entry">
          <div class="spinner" style="width:24px;height:24px;margin:0 auto 12px;"></div>
          <h2 class="fc-entry-title">${scanAppendMode ? "正在追加识别新图片" : "正在识别图片中的单词"}</h2>
          <p class="hint">已高清压缩后发送至 ${EL.escapeHtml(vis.activeModel)}，原图不会保存</p>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-scan-cancel-loading" style="margin-top:16px;">取消</button>
        </div>
      `;
    }

    if (scanStep === "paste") {
      return `
        <div class="card photo-card">
          <div class="card-title">
            <span>贴词录入</span>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-scan-back-entry">返回</button>
          </div>
          <p class="hint" style="margin:0 0 10px;">
            支持教材/笔记格式（含序号、音标、词性、多词短语与完整中文释义），也支持逗号或换行分隔。
          </p>
          <textarea id="paste-words-input" class="textarea" rows="7" placeholder="1. encourage v. 鼓励&#10;2. look forward to 期待，盼望&#10;3. advice n. 建议（不可数）&#10;4. get on well with">${EL.escapeHtml(pasteRawText)}</textarea>
          <div class="row-between" style="margin-top:12px;">
            <span class="hint">最多支持 ${PHOTO_MAX_WORDS} 词/批，解析后可继续增删勾选</span>
            <button type="button" class="btn btn-primary" id="btn-paste-parse">解析词表</button>
          </div>
        </div>
      `;
    }

    if (scanStep === "confirm") {
      const wordItems = scanItems.filter((it) => String(it.word || "").trim().length > 0);
      const checkedCount = scanItems.filter((it) => it.checked && String(it.word || "").trim()).length;
      const dupCount = wordItems.filter((it) => it.inWordbook).length;
      const issueItems = wordItems.filter((it) => it.auditStatus === "typo" || it.auditStatus === "meaning_mismatch");
      const fixableCount = issueItems.filter((it) => it.suggestedWord || it.suggestedMeaning).length;
      const uncertainCount = wordItems.filter((it) => it.auditStatus === "uncertain").length;
      const pendingCount = wordItems.filter((it) => it.auditStatus === "pending").length;
      const dirtyItems = wordItems.filter((it) => it.auditDirty);
      const unreadableRows = scanItems.filter((it) => it.auditStatus === "unreadable" && !String(it.word || "").trim());
      const showOmissionWarn =
        (typeof scanTotalVisible === "number" && scanTotalVisible > wordItems.length) ||
        unreadableRows.length > 0;

      let auditBarHtml = "";
      if (isAuditingWords) {
        auditBarHtml = `
          <div class="scan-audit-bar is-loading">
            <div class="row">
              <span class="spinner"></span>
              <span>正在用主模型核对拼写与中文释义...</span>
            </div>
          </div>
        `;
      } else if (scanAuditError) {
        auditBarHtml = `
          <div class="scan-audit-bar is-error">
            <span>自动拼写核对失败：${EL.escapeHtml(scanAuditError)}（当前词单尚未检错）</span>
            <button type="button" class="btn btn-sm btn-soft" id="btn-scan-retry-audit">重试核对</button>
          </div>
        `;
      } else if (issueItems.length > 0 || uncertainCount > 0) {
        const parts = [];
        if (issueItems.length > 0) parts.push(`发现 ${issueItems.length} 处疑似拼写/释义问题`);
        if (uncertainCount > 0) parts.push(`${uncertainCount} 处待人工确认`);
        auditBarHtml = `
          <div class="scan-audit-bar is-warn">
            <span>${parts.join(" · ")}</span>
            <div class="row">
              ${fixableCount > 0 ? `<button type="button" class="btn btn-sm btn-primary" id="btn-scan-apply-all">一键采纳全部建议 (${fixableCount})</button>` : ""}
              ${dirtyItems.length > 0 ? `<button type="button" class="btn btn-sm btn-soft" id="btn-scan-reaudit-dirty">重新核对修改项 (${dirtyItems.length})</button>` : ""}
            </div>
          </div>
        `;
      } else if (dirtyItems.length > 0) {
        auditBarHtml = `
          <div class="scan-audit-bar">
            <span>有 ${dirtyItems.length} 个词已修改或手动新增，尚未核对拼写</span>
            <button type="button" class="btn btn-sm btn-soft" id="btn-scan-reaudit-dirty">核对修改项</button>
          </div>
        `;
      } else if (wordItems.length > 0 && pendingCount === 0) {
        auditBarHtml = `
          <div class="scan-audit-bar is-ok">
            <span>已完成拼写与释义核对，未发现明显异常</span>
          </div>
        `;
      }

      const omissionHtml = showOmissionWarn
        ? `<div class="coverage-warn" style="margin-top:10px;">
            <span>
              疑似漏词提醒：${
                typeof scanTotalVisible === "number"
                  ? `原图估算约 ${scanTotalVisible} 处词条，当前识别 ${wordItems.length} 处`
                  : `当前识别 ${wordItems.length} 处`
              }${unreadableRows.length > 0 ? `，另有 ${unreadableRows.length} 处字迹模糊待补填` : ""}。请点原图放大对照，或补拍追加。
            </span>
          </div>`
        : "";

      const renderScanRow = (it) => {
        const isUnreadablePlaceholder = it.auditStatus === "unreadable" && !String(it.word || "").trim();
        const isIssue = !isUnreadablePlaceholder && (it.auditStatus === "typo" || it.auditStatus === "meaning_mismatch");
        const isUncertain = !isUnreadablePlaceholder && it.auditStatus === "uncertain";
        const rowCls = [
          "scan-row",
          !it.checked ? "is-unchecked" : "",
          isUnreadablePlaceholder ? "is-unreadable" : "",
          isIssue ? "is-typo" : "",
          isUncertain ? "is-uncertain" : ""
        ].filter(Boolean).join(" ");

        const badges = [];
        if (it.ipa) badges.push(`<span class="tag scan-ipa-tag">${EL.escapeHtml(it.ipa)}</span>`);
        if (it.locationHint) badges.push(`<span class="tag scan-loc-tag">${EL.escapeHtml(it.locationHint)}</span>`);
        if (!isUnreadablePlaceholder && it.inWordbook) badges.push(`<span class="tag tag-warn scan-dup-tag">已有</span>`);
        if (!isUnreadablePlaceholder && it.certainty === "low") badges.push(`<span class="tag tag-warn scan-dup-tag">偏模糊</span>`);

        let noteHtml = "";
        if (isUnreadablePlaceholder) {
          const guessTxt = it.rawWord ? `猜测：${EL.escapeHtml(it.rawWord)} · ` : "";
          noteHtml = `
            <div class="scan-suggestion is-unreadable">
              <span class="scan-suggestion-text">${guessTxt}${EL.escapeHtml(it.issueNote || "字迹模糊，请对照原图补填")}</span>
            </div>
          `;
        } else if (isIssue) {
          const sugParts = [];
          if (it.suggestedWord) sugParts.push(`建议拼写：<strong>${EL.escapeHtml(it.suggestedWord)}</strong>`);
          if (it.suggestedMeaning) sugParts.push(`建议释义：<strong>${EL.escapeHtml(it.suggestedMeaning)}</strong>`);
          const canApply = Boolean(it.suggestedWord || it.suggestedMeaning);
          const origDiff =
            it.rawWord && it.rawWord.toLowerCase() !== String(it.word || "").toLowerCase()
              ? `原识别 ${EL.escapeHtml(it.rawWord)} · `
              : "";
          noteHtml = `
            <div class="scan-suggestion">
              <div class="scan-suggestion-text">
                ${origDiff}${sugParts.join(" / ")}${sugParts.length && it.issueNote ? " · " : ""}${EL.escapeHtml(it.issueNote || "")}
              </div>
              <div class="row scan-suggestion-actions">
                ${canApply ? `<button type="button" class="btn btn-sm btn-primary" data-scan-apply="${EL.escapeHtml(it.id)}">采纳</button>` : ""}
                <button type="button" class="btn btn-sm btn-ghost" data-scan-ignore="${EL.escapeHtml(it.id)}">忽略</button>
              </div>
            </div>
          `;
        } else if (isUncertain) {
          noteHtml = `
            <div class="scan-suggestion is-uncertain">
              <span class="scan-suggestion-text">${EL.escapeHtml(it.issueNote || "请人工确认该词拼写与含义")}</span>
              <div class="row scan-suggestion-actions">
                <button type="button" class="btn btn-sm btn-ghost" data-scan-ignore="${EL.escapeHtml(it.id)}">忽略</button>
              </div>
            </div>
          `;
        }

        const placeholderWord = isUnreadablePlaceholder
          ? (it.rawWord ? `补填单词（原图似 ${it.rawWord}）` : "补填此位置单词")
          : "英文单词";

        return `
          <div class="${rowCls}">
            <div class="scan-row-main">
              <input type="checkbox" class="scan-check" data-scan-toggle="${EL.escapeHtml(it.id)}" ${it.checked ? "checked" : ""} aria-label="选中 ${EL.escapeHtml(it.word || it.locationHint || "单词")}" />
              <input type="text" class="input scan-word-input" data-scan-word="${EL.escapeHtml(it.id)}" value="${EL.escapeHtml(it.word)}" placeholder="${EL.escapeHtml(placeholderWord)}" />
              <input type="text" class="input scan-pos-input" data-scan-pos="${EL.escapeHtml(it.id)}" value="${EL.escapeHtml(it.pos || "")}" placeholder="词性" aria-label="词性" />
              <input type="text" class="input scan-meaning-input" data-scan-meaning="${EL.escapeHtml(it.id)}" value="${EL.escapeHtml(it.meaning)}" placeholder="中文释义（可选）" />
              <button type="button" class="audio-btn scan-speak-btn" data-scan-speak="${EL.escapeHtml(it.id)}" title="发音试听" aria-label="发音试听">${ICON_SPEAKER}</button>
              ${badges.join("")}
              <button type="button" class="btn btn-sm btn-ghost scan-del-btn" data-scan-del="${EL.escapeHtml(it.id)}" aria-label="删除">×</button>
            </div>
            ${noteHtml}
          </div>
        `;
      };

      const confirmDisabled = checkedCount === 0 || checkedCount > PHOTO_MAX_WORDS;

      return `
        <div class="card photo-card">
          <div class="card-title">
            <span>确认单词（${checkedCount} / ${wordItems.length}${unreadableRows.length ? ` · 模糊 ${unreadableRows.length}` : ""}）</span>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-scan-back-entry">重拍 / 取消</button>
          </div>

          <div class="scan-head-row">
            ${
              scanPreviewUrl
                ? `<button type="button" class="photo-preview-btn" id="btn-scan-zoom-photo" aria-label="放大查看原图">
                    <img src="${scanPreviewUrl}" alt="拍照预览" class="photo-preview-thumb" />
                    <span class="photo-preview-hint">点图放大</span>
                  </button>`
                : ""
            }
            <div class="scan-head-meta">
              <div class="row">
                <span class="tag">${scanSource === "photo" ? "拍照识别" : "贴词解析"}</span>
                ${dupCount > 0 ? `<span class="tag tag-warn">词库已有 ${dupCount} 词</span>` : ""}
              </div>
              <div class="hint" style="margin-top:6px;">
                ${
                  checkedCount > PHOTO_MAX_WORDS
                    ? `已选超过 ${PHOTO_MAX_WORDS} 词，请取消部分勾选再生成短文。`
                    : checkedCount > 0
                      ? "确认后由 AI 按词义自动判断写 1 篇还是拆 2–3 篇，写成自然连贯的短故事。"
                      : "请至少勾选 1 个单词。"
                }
              </div>
              ${scanTruncated ? `<div class="hint" style="color:var(--warn);margin-top:4px;">图中词数较多，已截取前 40 词，请按需勾选。</div>` : ""}
              <div class="row" style="margin-top:8px;">
                <input id="scan-append-camera-input" type="file" accept="image/*" capture="environment" hidden />
                <input id="scan-append-file-input" type="file" accept="image/*" hidden />
                <button type="button" class="btn btn-sm btn-soft" id="btn-scan-append-camera">补拍追加</button>
                <button type="button" class="btn btn-sm btn-ghost" id="btn-scan-append-album">选图追加</button>
              </div>
            </div>
          </div>

          ${auditBarHtml}
          ${omissionHtml}

          <div class="row-between" style="margin:12px 0 8px;">
            <div class="row">
              <button type="button" class="btn btn-sm btn-ghost" id="btn-scan-select-all">全选</button>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-scan-select-none">全不选</button>
            </div>
            <span class="hint">可直接改错拼写或删掉杂词</span>
          </div>

          <div class="scan-list">
            ${scanItems.map(renderScanRow).join("")}
          </div>

          <div class="scan-add-row">
            <input type="text" id="scan-add-word" class="input" placeholder="手动补词（英文）" />
            <input type="text" id="scan-add-pos" class="input scan-pos-input" placeholder="词性" aria-label="补词词性" />
            <input type="text" id="scan-add-meaning" class="input" placeholder="释义（可选）" />
            <button type="button" class="btn btn-sm btn-soft" id="btn-scan-add">添加</button>
          </div>

          <div class="scan-confirm-footer">
            <button type="button" class="btn btn-primary fc-start-btn" id="btn-scan-confirm" ${confirmDisabled ? "disabled" : ""}>
              确认并由 AI 分篇成文
            </button>
            <div class="row scan-confirm-alt-row">
              <button type="button" class="btn btn-soft btn-sm" id="btn-scan-save-flashcard" ${confirmDisabled ? "disabled" : ""}>
                直接入库并去闪卡
              </button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-scan-save-dictation" ${confirmDisabled ? "disabled" : ""}>
                直接入库并去听写
              </button>
            </div>
          </div>
        </div>
      `;
    }

    const latestBatch = getLatestBatchInfo();
    return `
      <div class="card fc-entry photo-entry">
        ${
          hasSavedLearn
            ? `<div class="banner" style="width:100%;margin-bottom:14px;text-align:left;">
                <div>
                  <strong>有一组未完成的闪卡</strong>
                  <div class="hint">还剩 ${saved.queue.length} 词未通过</div>
                </div>
                <div class="row">
                  <button type="button" class="btn btn-primary btn-sm" id="btn-resume-session">继续本批闪卡</button>
                  <button type="button" class="btn btn-ghost btn-sm" id="btn-discard-session">放弃</button>
                </div>
              </div>`
            : ""
        }

        <h2 class="fc-entry-title">拍照识词</h2>
        <p class="hint">拍下书页、笔记或单词表 → 确认词单 → 自动拆 2–3 篇短文全覆盖 → 闪卡背词</p>

        <div class="scan-mode-row">
          <button type="button" class="chip ${scanMode === "all" ? "is-selected" : ""}" data-scan-mode="all">全部生词</button>
          <button type="button" class="chip ${scanMode === "marked" ? "is-selected" : ""}" data-scan-mode="marked">仅圈出/划线词</button>
        </div>

        <div id="photo-dropzone" class="photo-dropzone">
          <input id="photo-camera-input" type="file" accept="image/*" capture="environment" hidden />
          <input id="photo-file-input" type="file" accept="image/*" hidden />
          <button type="button" class="btn btn-primary fc-start-btn" id="btn-photo-camera">拍照识词</button>
          <div class="row" style="justify-content:center;margin-top:10px;">
            <button type="button" class="btn btn-soft btn-sm" id="btn-photo-album">从相册选图</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-open-paste">贴词录入</button>
          </div>
          <div class="hint" style="margin-top:10px;">电脑端支持拖入图片或直接按 Ctrl+V 粘贴截图；原图仅用于本次识别，不保存不上云。</div>
        </div>

        ${scanError ? `<div class="fc-entry-error">${EL.escapeHtml(scanError)}</div>` : ""}

        <div class="photo-channel-line">
          <span class="hint">当前识图：${EL.escapeHtml(vis.activeModel)}${vis.isCustom ? "（独立配置）" : "（复用主接口）"}</span>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-go-settings-vision">配置识图模型</button>
        </div>

        ${
          vis.missingKey
            ? `<div class="hint" style="color:var(--warn);">尚未配置识图 API Key，可先去「设置」配置免费视觉模型（如智谱 glm-4v-flash），或先用「贴词录入」。</div>`
            : ""
        }

        ${
          latestBatch && latestBatch.wordKeys.length
            ? `<div class="photo-recent-bar">
                <span class="hint">上一批已导入 ${latestBatch.wordKeys.length} 词</span>
                <div class="row">
                  <button type="button" class="btn btn-sm btn-ghost" data-jump-subtab="article">看批次短文</button>
                  <button type="button" class="btn btn-sm btn-soft" id="btn-batch-flashcard-from-learn">闪卡背这批词</button>
                </div>
              </div>`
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
  function formatWordHintText(w) {
    if (!w) return "暂无释义";
    const parts = [w.pos, w.meaning].map((s) => String(s || "").trim()).filter(Boolean);
    return parts.length ? parts.join(" · ") : "暂无释义";
  }

  function buildDictationQueue(customKeys) {
    let picked = [];
    if (Array.isArray(customKeys) && customKeys.length) {
      picked = customKeys.map((k) => EL.Store.getWord(k)).filter(Boolean);
    } else {
      const todayWords = EL.Store.getTodayWords();
      const weakWords = EL.Store.getWeakWords(20);
      const dueWords = EL.Store.getDueWords();
      const allWords = EL.Store.getAllWords();

      if (dictPool === "today") picked = todayWords;
      else if (dictPool === "weak") picked = weakWords;
      else if (dictPool === "due") picked = dueWords;
      else picked = allWords;
    }

    const seen = new Set();
    const keys = [];
    picked.forEach((w) => {
      if (w && !seen.has(w.key)) {
        seen.add(w.key);
        keys.push(w.key);
      }
    });

    dictQueue = keys;
    dictIndex = 0;
    dictRoundTotal = keys.length;
    dictRecords = {};
    keys.forEach((k) => {
      dictRecords[k] = { attempts: 0, wrongCount: 0, firstTryCorrect: false, passed: false };
    });
    dictHintVisible = false;
    dictSubmitted = null;
  }

  function autoSpeakDictationWordIfAudio() {
    if (activeSubTab !== "dictation" || dictMode !== "audio" || dictSubmitted) return;
    const w = dictQueue[dictIndex] ? EL.Store.getWord(dictQueue[dictIndex]) : null;
    if (w) EL.Speech.speakWord(w.word);
  }

  function advanceDictation() {
    dictIndex += 1;
    dictHintVisible = false;
    dictSubmitted = null;
    renderCurrent();
    autoSpeakDictationWordIfAudio();
  }

  function bindDictationKeys() {
    cleanupDictationKeys();
    dictKeyHandler = (e) => {
      if (activeSubTab !== "dictation") return;
      const modal = document.getElementById("modal-root");
      if (modal && !modal.hidden) return;
      const activeEl = document.activeElement;
      if ((e.key === "r" || e.key === "R") && (!activeEl || activeEl.id !== "dict-input")) {
        e.preventDefault();
        const w = EL.Store.getWord(dictQueue[dictIndex]);
        if (w) EL.Speech.speakWord(w.word);
      } else if (
        e.key === "Enter" &&
        dictSubmitted &&
        (!activeEl || (activeEl.id !== "dict-input" && activeEl.id !== "btn-dict-next" && activeEl.id !== "btn-dict-retry-now"))
      ) {
        e.preventDefault();
        advanceDictation();
      }
    };
    document.addEventListener("keydown", dictKeyHandler);
  }

  function renderDictationSummary() {
    const recKeys = Object.keys(dictRecords);
    const total = recKeys.length || dictRoundTotal;
    const firstCorrect = recKeys.filter((k) => dictRecords[k] && dictRecords[k].firstTryCorrect).length;
    const accuracy = total > 0 ? Math.round((firstCorrect / total) * 100) : 0;
    const missedEntries = recKeys
      .filter((k) => dictRecords[k] && dictRecords[k].wrongCount > 0)
      .map((k) => ({ key: k, wordObj: EL.Store.getWord(k), rec: dictRecords[k] }))
      .filter((x) => Boolean(x.wordObj));

    return `
      <div class="fc-summary" style="padding:12px 4px;">
        <div class="fc-entry-head">
          <h3 style="margin:0 0 4px;">本轮听写完成</h3>
          <div class="hint">${missedEntries.length ? `共有 ${missedEntries.length} 个易错词可一键重听巩固` : "全部拼写正确"}</div>
        </div>

        <div class="fc-summary-grid">
          <div class="fc-stat">
            <span class="fc-stat-val">${total}</span>
            <span class="fc-stat-label">听写词数</span>
          </div>
          <div class="fc-stat">
            <span class="fc-stat-val">${accuracy}%</span>
            <span class="fc-stat-label">首次正确率</span>
          </div>
          <div class="fc-stat">
            <span class="fc-stat-val">${missedEntries.length}</span>
            <span class="fc-stat-label">本轮错词</span>
          </div>
        </div>

        ${
          missedEntries.length
            ? `<div style="margin-top:16px;">
                <div class="hint" style="margin-bottom:8px;">错词清单</div>
                <div class="fc-missed-list">
                  ${missedEntries
                    .map(
                      ({ wordObj, rec }) => `
                        <div class="fc-missed-item">
                          <div class="fc-missed-info">
                            <strong>${EL.escapeHtml(wordObj.word)}</strong>
                            <span class="hint">${EL.escapeHtml(formatWordHintText(wordObj))} · 错 ${rec.wrongCount} 次</span>
                          </div>
                          ${renderAudioButtons(wordObj.word)}
                        </div>
                      `
                    )
                    .join("")}
                </div>
              </div>`
            : ""
        }

        <div class="fc-summary-actions">
          ${
            missedEntries.length
              ? `<button type="button" class="btn btn-primary" id="btn-dict-retry-missed">再听错词（${missedEntries.length} 词）</button>`
              : ""
          }
          <button type="button" class="btn ${missedEntries.length ? "btn-soft" : "btn-primary"}" id="btn-dict-restart">再听一轮</button>
          <button type="button" class="btn btn-ghost" id="btn-dict-to-sentence">去造句</button>
        </div>
      </div>
    `;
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
    const isSilent = dictMode === "meaning";
    const curRec = curWord && dictRecords[curWord.key];
    const isRequeueTurn = Boolean(curRec && curRec.wrongCount > 0 && !dictSubmitted);
    const wordCount = curWord ? String(curWord.word || "").trim().split(/\s+/).filter(Boolean).length : 0;
    const isPhrase = wordCount >= 2;
    const inputPlaceholder = isPhrase
      ? (isSilent ? `默写短语（共 ${wordCount} 词）` : `输入短语（共 ${wordCount} 词）`)
      : (isSilent ? "根据中文释义默写英文" : "输入听到的单词");

    return `
      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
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

        <div class="dict-mode-row">
          <button type="button" class="chip ${!isSilent ? "is-selected" : ""}" data-dict-mode="audio">听音拼写</button>
          <button type="button" class="chip ${isSilent ? "is-selected" : ""}" data-dict-mode="meaning">看义默写（静音）</button>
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
              ? renderDictationSummary()
              : `<div class="dictation-box">
                <div class="hint" style="margin-bottom:10px;">
                  第 ${dictIndex + 1} / ${dictQueue.length} 词${isRequeueTurn ? " · 错词回炉" : ""}${isSilent ? "（静音模式）" : "（按 R 重播）"}
                </div>

                ${
                  isSilent
                    ? `<div class="dict-meaning-prompt">${EL.escapeHtml(formatWordHintText(curWord))}</div>
                       <div class="row" style="justify-content:center;margin-bottom:12px;">
                         <button type="button" class="btn btn-sm btn-ghost" id="btn-dict-play">${ICON_SPEAKER} 需要时播音</button>
                       </div>`
                    : `<div class="row" style="justify-content:center;margin-bottom:14px;">
                         <button type="button" class="btn btn-primary" id="btn-dict-play">${ICON_SPEAKER} 播放发音</button>
                         <button type="button" class="btn btn-ghost" id="btn-dict-hint">
                           ${dictHintVisible ? "隐藏释义" : "显示释义"}
                         </button>
                       </div>
                       ${
                         dictHintVisible
                           ? `<div class="tag" style="margin-bottom:12px;">${EL.escapeHtml(formatWordHintText(curWord))}</div>`
                           : ""
                       }`
                }

                ${
                  isPhrase
                    ? `<div class="dict-phrase-hint"><span class="tag">短语 · 共 ${wordCount} 词</span></div>`
                    : ""
                }

                <form id="dict-form" class="stack" style="align-items:center;">
                  <input
                    id="dict-input"
                    class="input dictation-input"
                    type="text"
                    placeholder="${EL.escapeHtml(inputPlaceholder)}"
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
                          ${
                            !dictSubmitted.diff.exact && dictSubmitted.requeued
                              ? `<div class="dict-requeue-note">已自动加入本轮末尾回炉，也可以现在立即再拼一遍</div>`
                              : ""
                          }
                        </div>
                        ${renderWordCard(curWord, { showActions: true, hideMastered: !dictSubmitted.diff.exact })}
                        <div class="row" style="justify-content:center;">
                          ${
                            !dictSubmitted.diff.exact
                              ? `<button type="button" class="btn btn-soft" id="btn-dict-retry-now">立即再拼一遍</button>`
                              : ""
                          }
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
    if (!buildInflectionBranches._tables) {
      buildInflectionBranches._tables = {
        irregular: {
          arise: ["arose", "arisen"],
          awake: ["awoke", "awoken"],
          be: ["am", "is", "are", "was", "were", "been", "being"],
          bear: ["bore", "borne", "born"],
          beat: ["beaten"],
          become: ["became"],
          begin: ["began", "begun", "beginning"],
          bend: ["bent"],
          bet: ["betting"],
          bind: ["bound"],
          bite: ["bit", "bitten"],
          bleed: ["bled"],
          blow: ["blew", "blown"],
          break: ["broke", "broken"],
          breed: ["bred"],
          bring: ["brought"],
          broadcast: ["broadcasted"],
          build: ["built"],
          burn: ["burnt"],
          buy: ["bought"],
          can: ["could"],
          catch: ["caught"],
          choose: ["chose", "chosen"],
          come: ["came"],
          creep: ["crept"],
          cut: ["cutting"],
          deal: ["dealt"],
          dig: ["dug", "digging"],
          do: ["does", "did", "done", "doing"],
          draw: ["drew", "drawn"],
          dream: ["dreamt"],
          drink: ["drank", "drunk"],
          drive: ["drove", "driven"],
          eat: ["ate", "eaten"],
          fall: ["fell", "fallen"],
          feed: ["fed"],
          feel: ["felt"],
          fight: ["fought"],
          find: ["found"],
          flee: ["fled"],
          fly: ["flew", "flown"],
          forbid: ["forbade", "forbidden", "forbidding"],
          forget: ["forgot", "forgotten", "forgetting"],
          forgive: ["forgave", "forgiven"],
          freeze: ["froze", "frozen"],
          get: ["got", "gotten", "getting"],
          give: ["gave", "given"],
          go: ["goes", "went", "gone", "going"],
          grow: ["grew", "grown"],
          hang: ["hung"],
          have: ["has", "had", "having"],
          hear: ["heard"],
          hide: ["hid", "hidden"],
          hit: ["hitting"],
          hold: ["held"],
          keep: ["kept"],
          kneel: ["knelt"],
          know: ["knew", "known"],
          lay: ["laid", "laying"],
          lead: ["led"],
          lean: ["leant"],
          leap: ["leapt"],
          learn: ["learnt"],
          leave: ["left"],
          lend: ["lent"],
          let: ["letting"],
          lie: ["lay", "lain", "lying"],
          light: ["lit"],
          lose: ["lost"],
          make: ["made"],
          may: ["might"],
          mean: ["meant"],
          meet: ["met"],
          mistake: ["mistook", "mistaken"],
          overcome: ["overcame"],
          overtake: ["overtook", "overtaken"],
          pay: ["paid"],
          prove: ["proven"],
          put: ["putting"],
          quit: ["quitting"],
          ride: ["rode", "ridden"],
          ring: ["rang", "rung"],
          rise: ["rose", "risen"],
          run: ["ran", "running"],
          say: ["said"],
          see: ["saw", "seen"],
          seek: ["sought"],
          sell: ["sold"],
          send: ["sent"],
          set: ["setting"],
          sew: ["sewn"],
          shake: ["shook", "shaken"],
          shall: ["should"],
          shine: ["shone"],
          shoot: ["shot"],
          show: ["shown"],
          shrink: ["shrank", "shrunk"],
          shut: ["shutting"],
          sing: ["sang", "sung"],
          sink: ["sank", "sunk"],
          sit: ["sat", "sitting"],
          sleep: ["slept"],
          slide: ["slid"],
          smell: ["smelt"],
          sow: ["sown"],
          speak: ["spoke", "spoken"],
          speed: ["sped"],
          spell: ["spelt"],
          spend: ["spent"],
          spill: ["spilt"],
          spin: ["spun", "spinning"],
          spit: ["spat", "spitting"],
          split: ["splitting"],
          spoil: ["spoilt"],
          spring: ["sprang", "sprung"],
          stand: ["stood"],
          steal: ["stole", "stolen"],
          stick: ["stuck"],
          sting: ["stung"],
          stink: ["stank", "stunk"],
          strike: ["struck", "stricken"],
          swear: ["swore", "sworn"],
          sweep: ["swept"],
          swell: ["swollen"],
          swim: ["swam", "swum", "swimming"],
          swing: ["swung"],
          take: ["took", "taken"],
          teach: ["taught"],
          tear: ["tore", "torn"],
          tell: ["told"],
          think: ["thought"],
          throw: ["threw", "thrown"],
          tread: ["trod", "trodden"],
          undergo: ["underwent", "undergone"],
          understand: ["understood"],
          undertake: ["undertook", "undertaken"],
          upset: ["upsetting"],
          wake: ["woke", "woken"],
          wear: ["wore", "worn"],
          weave: ["wove", "woven"],
          weep: ["wept"],
          wet: ["wetting"],
          will: ["would"],
          win: ["won", "winning"],
          wind: ["wound"],
          withdraw: ["withdrew", "withdrawn"],
          withstand: ["withstood"],
          wring: ["wrung"],
          write: ["wrote", "written"],
          child: ["children"],
          man: ["men"],
          woman: ["women"],
          person: ["people"],
          foot: ["feet"],
          tooth: ["teeth"],
          mouse: ["mice"],
          leaf: ["leaves"],
          life: ["lives"],
          knife: ["knives"],
          wife: ["wives"],
          wolf: ["wolves"],
          shelf: ["shelves"],
          half: ["halves"],
          thief: ["thieves"],
          good: ["better", "best"],
          bad: ["worse", "worst"],
          far: ["farther", "further", "farthest", "furthest"],
          little: ["less", "least"],
          much: ["more", "most"],
          many: ["more", "most"]
        },
        separable: {
          up: 1, down: 1, out: 1, in: 1, on: 1, off: 1, away: 1,
          back: 1, over: 1, through: 1, around: 1, aside: 1, apart: 1
        }
      };
    }

    const tables = buildInflectionBranches._tables;
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const singleWordBranches = (wordLower) => {
      const w = String(wordLower || "").trim().toLowerCase();
      if (!w) return [];
      const branches = [`${esc(w)}(?:s|es|ed|d|ing|er|est|ly)?`];
      if (w.length >= 3 && w.endsWith("ie")) {
        branches.push(`${esc(w.slice(0, -2))}ying`);
      }
      if (w.length >= 3 && w.endsWith("e") && !w.endsWith("ee")) {
        branches.push(`${esc(w.slice(0, -1))}(?:ing|ed|er|est)`);
      }
      if (w.length >= 3 && /[bcdfghjklmnpqrstvwxyz]y$/.test(w)) {
        branches.push(`${esc(w.slice(0, -1))}(?:ies|ied|ier|iest|ily)`);
      }
      if (
        w.length >= 3 &&
        /^[a-z]*[bcdfghjklmnpqrstvwxyz][aeiou][bcdfghjklmnpqrstvz]$/.test(w)
      ) {
        branches.push(`${esc(w + w.slice(-1))}(?:ed|ing|er|est)`);
      }
      if (Object.prototype.hasOwnProperty.call(tables.irregular, w)) {
        tables.irregular[w].forEach((form) => {
          branches.push(esc(form));
        });
      }
      return branches;
    };

    const clean = String(lower || "").trim().toLowerCase();
    if (!clean) return [];
    if (!/\s/.test(clean)) {
      return singleWordBranches(clean);
    }
    const tokens = clean.split(/\s+/).filter(Boolean);
    if (tokens.length < 2) return singleWordBranches(tokens[0] || clean);

    const headGroup = `(?:${singleWordBranches(tokens[0]).join("|")})`;
    const tailJoin = tokens.slice(1).map(esc).join("\\s+");
    const branches = [`${headGroup}\\s+${tailJoin}`];

    // Allow object pronoun insertion for separable verb + adverb phrases (e.g. give it up / gave them up)
    if (tokens.length === 2 && Object.prototype.hasOwnProperty.call(tables.separable, tokens[1])) {
      branches.push(
        `${headGroup}\\s+(?:it|them|him|her|me|us|you|this|that|myself|yourself|himself|herself|ourselves|themselves)\\s+${esc(tokens[1])}`
      );
    }

    // Also allow noun-phrase last-word inflection (e.g. gold medal -> gold medals)
    const prefixJoin = tokens.slice(0, -1).map(esc).join("\\s+");
    const lastGroup = `(?:${singleWordBranches(tokens[tokens.length - 1]).join("|")})`;
    branches.push(`${prefixJoin}\\s+${lastGroup}`);

    return branches;
  }

  function findSentenceRange(text, start, end) {
    const src = String(text || "");
    const len = src.length;
    const isBoundaryAt = (idx) => {
      const ch = src[idx];
      if (ch === "\n" || ch === "!" || ch === "?") return true;
      if (ch === ".") {
        const tail4 = src.slice(Math.max(0, idx - 3), idx + 1).toLowerCase();
        if (/(?:a\.m|p\.m|mr|ms|mrs|dr|st)\.$/.test(tail4)) {
          return false;
        }
        const next = src[idx + 1] || "";
        return !next || /\s/.test(next) || /["'”’)\]]/.test(next);
      }
      return false;
    };

    let s = Math.max(0, start);
    while (s > 0) {
      if (src[s - 1] === "\n") break;
      if (isBoundaryAt(s - 1) && (s >= len || /\s/.test(src[s - 1]) || /\s/.test(src[s]))) break;
      if ((src[s - 1] === "!" || src[s - 1] === "?") && /\s/.test(src[s] || " ")) break;
      if (src[s - 1] === "." && isBoundaryAt(s - 1) && /\s/.test(src[s] || " ")) break;
      s -= 1;
    }
    while (s < len && /\s/.test(src[s])) s += 1;

    let e = Math.min(len, end);
    while (e < len) {
      if (src[e] === "\n") break;
      if (isBoundaryAt(e)) {
        e += 1;
        while (e < len && /["'”’)\]]/.test(src[e])) e += 1;
        break;
      }
      e += 1;
    }
    return {
      sentStart: s,
      sentEnd: e,
      sentence: src.slice(s, e).replace(/\s+/g, " ").trim().slice(0, 320)
    };
  }

  function highlightArticleContent(content, targetWords) {
    const text = String(content || "");
    articleTokens = [];
    if (!text) return "";

    const dedupMap = new Map();
    (targetWords || []).forEach((w) => {
      const clean = String(w || "").trim();
      if (clean && !dedupMap.has(clean.toLowerCase())) {
        dedupMap.set(clean.toLowerCase(), clean);
      }
    });
    const sortedTargets = Array.from(dedupMap.values()).sort((a, b) => b.length - a.length);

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

    const targetRegex = allPatterns.length
      ? new RegExp(`\\b(${allPatterns.join("|")})\\b`, "gi")
      : null;

    const pushTokenSpan = (rawWord, start, end, canonical, isTarget, trailingPunct) => {
      const sr = findSentenceRange(text, start, end);
      const tokIdx = articleTokens.length;
      articleTokens.push({
        text: rawWord,
        start,
        end,
        canonical: canonical || rawWord,
        isTarget: Boolean(isTarget),
        sentStart: sr.sentStart,
        sentEnd: sr.sentEnd
      });
      const cls = isTarget ? "art-word target-word-hl" : "art-word";
      const a11y = isTarget ? ' role="button" tabindex="0"' : "";
      const spanHtml = `<span class="${cls}" data-article-word="${EL.escapeHtml(canonical || rawWord)}" data-tok-idx="${tokIdx}"${a11y}>${EL.escapeHtml(rawWord)}</span>`;
      if (trailingPunct) {
        return `<span class="art-word-wrap">${spanHtml}${EL.escapeHtml(trailingPunct)}</span>`;
      }
      return spanHtml;
    };

    const wrapPlainSegment = (segment, segOffset) => {
      if (!segment) return "";
      const wordRe = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;
      let res = "";
      let cursor = 0;
      let wm;
      while ((wm = wordRe.exec(segment)) !== null) {
        if (wm.index > cursor) {
          res += EL.escapeHtml(segment.slice(cursor, wm.index));
        }
        const matched = wm[0];
        const absStart = segOffset + wm.index;
        const absEnd = absStart + matched.length;
        const afterLocal = segment.slice(wm.index + matched.length);
        const punctMatch = afterLocal.match(/^([.,;:!?”’)\]'"]+)/);
        const trailing = punctMatch ? punctMatch[1] : "";
        res += pushTokenSpan(matched, absStart, absEnd, matched, false, trailing);
        cursor = wm.index + matched.length + trailing.length;
        wordRe.lastIndex = cursor;
      }
      if (cursor < segment.length) {
        res += EL.escapeHtml(segment.slice(cursor));
      }
      return res;
    };

    if (!targetRegex) {
      return wrapPlainSegment(text, 0);
    }

    let out = "";
    let lastIndex = 0;
    let match;
    while ((match = targetRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        out += wrapPlainSegment(text.slice(lastIndex, match.index), lastIndex);
      }
      const matchedText = match[0];
      const lowerMatched = matchedText.toLowerCase();
      let canonical = dedupMap.get(lowerMatched);
      if (!canonical) {
        const hit = matchers.find((m) => m.re.test(matchedText));
        if (hit) canonical = hit.word;
      }
      const absStart = match.index;
      const absEnd = absStart + matchedText.length;
      const afterText = text.slice(absEnd);
      const punctMatch = afterText.match(/^([.,;:!?”’)\]'"]+)/);
      const trailing = punctMatch ? punctMatch[1] : "";
      out += pushTokenSpan(matchedText, absStart, absEnd, canonical || matchedText, true, trailing);
      lastIndex = absEnd + trailing.length;
      targetRegex.lastIndex = lastIndex;
    }

    if (lastIndex < text.length) {
      out += wrapPlainSegment(text.slice(lastIndex), lastIndex);
    }
    return out;
  }

  function lookupCacheKey(term, sentence) {
    return `${String(term || "").trim().toLowerCase()}||${String(sentence || "").replace(/\s+/g, " ").trim().slice(0, 120)}`;
  }

  function lookupCacheGet(term, sentence) {
    const k = lookupCacheKey(term, sentence);
    return lookupCache.has(k) ? lookupCache.get(k) : null;
  }

  function lookupCacheSet(term, sentence, data) {
    const k = lookupCacheKey(term, sentence);
    if (lookupCache.has(k)) lookupCache.delete(k);
    lookupCache.set(k, data);
    while (lookupCache.size > LOOKUP_CACHE_MAX) {
      const oldest = lookupCache.keys().next().value;
      lookupCache.delete(oldest);
    }
  }

  function cleanupSelectionListener() {
    if (selectionDebounceTimer) {
      clearTimeout(selectionDebounceTimer);
      selectionDebounceTimer = null;
    }
    if (selectionChangeHandler) {
      document.removeEventListener("selectionchange", selectionChangeHandler);
      selectionChangeHandler = null;
    }
    selectedPhraseText = "";
    selectedPhraseSentence = "";
  }

  function updateSelectionBarDom() {
    if (!rootEl) return;
    const bar = rootEl.querySelector("#article-sel-bar");
    if (!bar) return;
    if (!selectedPhraseText) {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    const label = selectedPhraseText.length > 28
      ? selectedPhraseText.slice(0, 28) + "..."
      : selectedPhraseText;
    bar.hidden = false;
    bar.innerHTML = `
      <span class="sel-bar-term">已选：<strong>${EL.escapeHtml(label)}</strong></span>
      <div class="row sel-bar-actions">
        <button type="button" class="btn btn-sm btn-primary" id="btn-sel-lookup">查短语</button>
        <button type="button" class="btn btn-sm btn-soft" id="btn-sel-speak">朗读</button>
        <button type="button" class="btn btn-sm btn-ghost" id="btn-sel-clear" aria-label="清除选择">×</button>
      </div>
    `;
    const lookupBtn = bar.querySelector("#btn-sel-lookup");
    const speakBtn = bar.querySelector("#btn-sel-speak");
    const clearBtn = bar.querySelector("#btn-sel-clear");
    if (lookupBtn) {
      lookupBtn.addEventListener("click", () => {
        const term = selectedPhraseText;
        const sentence = selectedPhraseSentence;
        if (!term) return;
        selectedPhraseText = "";
        selectedPhraseSentence = "";
        updateSelectionBarDom();
        openArticleWordPopup(term, { contextSentence: sentence });
      });
    }
    if (speakBtn) {
      speakBtn.addEventListener("click", () => {
        if (selectedPhraseText) EL.Speech.speakWord(selectedPhraseText);
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        selectedPhraseText = "";
        selectedPhraseSentence = "";
        updateSelectionBarDom();
        try {
          const sel = global.getSelection && global.getSelection();
          if (sel && typeof sel.removeAllRanges === "function") sel.removeAllRanges();
        } catch (_) {}
      });
    }
  }

  function extractArticleSelection() {
    if (!rootEl || activeSubTab !== "article") return null;
    const modal = document.getElementById("modal-root");
    if (modal && !modal.hidden) return null;
    const bodyEl = rootEl.querySelector(".article-body");
    const sel = global.getSelection && global.getSelection();
    if (!bodyEl || !sel || sel.isCollapsed || !sel.rangeCount) return null;
    const isInside = (node) => {
      if (!node) return false;
      return node === bodyEl || (typeof bodyEl.contains === "function" && bodyEl.contains(node));
    };
    if (!isInside(sel.anchorNode) || !isInside(sel.focusNode)) return null;
    const raw = String(sel.toString() || "").replace(/\s+/g, " ").trim();
    const cleaned = raw.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "").trim();
    if (!cleaned || cleaned.length > 80 || !/[A-Za-z]/.test(cleaned)) return null;
    const current = getActiveArticle();
    const fullText = (current && current.content) || bodyEl.textContent || "";
    const pos = fullText.toLowerCase().indexOf(cleaned.toLowerCase());
    const sentence = pos >= 0
      ? findSentenceRange(fullText, pos, pos + cleaned.length).sentence
      : "";
    return { text: cleaned, sentence };
  }

  function bindArticleSelectionListener() {
    cleanupSelectionListener();
    if (activeSubTab !== "article" || !getActiveArticle()) return;
    selectionChangeHandler = () => {
      if (selectionDebounceTimer) clearTimeout(selectionDebounceTimer);
      selectionDebounceTimer = setTimeout(() => {
        const picked = extractArticleSelection();
        const nextText = picked ? picked.text : "";
        const nextSent = picked ? picked.sentence : "";
        if (nextText === selectedPhraseText && nextSent === selectedPhraseSentence) return;
        selectedPhraseText = nextText;
        selectedPhraseSentence = nextSent;
        updateSelectionBarDom();
      }, 120);
    };
    document.addEventListener("selectionchange", selectionChangeHandler);
  }

  function renderBatchArticleBanner(articles) {
    if (!activeBatch) return "";
    const batch = activeBatch;
    const totalWords = batch.wordKeys.length;
    const srcLabel = batch.source === "photo" ? "拍照批次" : "贴词批次";

    if (batch.planning) {
      return `
        <div class="card batch-article-card">
          <div class="row-between">
            <div class="row">
              <span class="spinner"></span>
              <span><strong>${srcLabel} · 共 ${totalWords} 词</strong> · AI 正在按词义判断写 1 篇还是拆 2–3 篇...</span>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="btn-batch-to-flashcard" ${totalWords ? "" : "disabled"}>
              去闪卡背本批词 (${totalWords})
            </button>
          </div>
        </div>
      `;
    }

    if (batch.planError) {
      return `
        <div class="card batch-article-card">
          <div class="row-between" style="margin-bottom:8px;">
            <strong>${srcLabel} · 共 ${totalWords} 词</strong>
            <button type="button" class="btn btn-primary btn-sm" id="btn-batch-to-flashcard" ${totalWords ? "" : "disabled"}>
              去闪卡背本批词 (${totalWords})
            </button>
          </div>
          <div class="coverage-warn">
            <span>AI 分篇失败：${EL.escapeHtml(batch.planError)}</span>
            <div class="row">
              <button type="button" class="btn btn-sm btn-soft" id="btn-retry-plan-groups">重试 AI 分篇</button>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-manual-even-split">改按词数均分</button>
            </div>
          </div>
        </div>
      `;
    }

    if (!batch.groups.length) return "";

    const tabsHtml = batch.groups
      .map((grp, idx) => {
        const ps = batch.partStatuses[idx] || { status: "pending", articleId: "", error: "" };
        const art = ps.articleId ? findArticleById(ps.articleId) : null;
        const isCurrent = Boolean(art && art.id === activeArticleId);
        const theme = batch.themes && batch.themes[idx] ? `${EL.escapeHtml(batch.themes[idx])} · ` : "";
        let badge = "";
        if (ps.status === "loading" || ps.status === "pending") badge = "生成中";
        else if (ps.status === "error") badge = "失败";
        else if (art && Array.isArray(art.missingWords) && art.missingWords.length > 0) badge = `漏 ${art.missingWords.length} 词`;
        else badge = `${grp.length} 词`;
        return `<button type="button" class="chip ${isCurrent ? "is-selected" : ""}" data-batch-part="${idx}">第 ${idx + 1} 篇 · ${theme}${badge}</button>`;
      })
      .join("");

    const errorParts = batch.partStatuses
      .map((ps, idx) => (ps.status === "error" ? { idx, err: ps.error } : null))
      .filter(Boolean);

    const planSummary = batch.manualSplit
      ? `按词数均分为 ${batch.groups.length} 篇`
      : batch.groups.length === 1
        ? "AI 已合为 1 篇短文"
        : `AI 已按主题拆为 ${batch.groups.length} 篇`;

    return `
      <div class="card batch-article-card">
        <div class="row-between">
          <div>
            <strong>${srcLabel} · 共 ${totalWords} 词 · ${planSummary}</strong>
            <div class="hint">
              ${
                batch.uncoveredAttached > 0
                  ? `已自动补归 ${batch.uncoveredAttached} 个未分类词 · `
                  : ""
              }${
                batch.enriching
                  ? "正在后台补全音标、搭配与例句..."
                  : batch.enrichError
                    ? `详情补全失败：${EL.escapeHtml(batch.enrichError)}`
                    : batch.enrichDone
                      ? "词卡音标与例句已补全，读完即可闪卡背诵"
                      : "读完短文后可直接进入本批单词闪卡"
              }
            </div>
          </div>
          <div class="row">
            ${batch.enrichError ? `<button type="button" class="btn btn-sm btn-ghost" id="btn-retry-enrich">重试补全</button>` : ""}
            <button type="button" class="btn btn-primary btn-sm" id="btn-batch-to-flashcard" ${totalWords ? "" : "disabled"}>
              去闪卡背本批词 (${totalWords})
            </button>
          </div>
        </div>
        <div class="chip-list" style="margin-top:10px;">${tabsHtml}</div>
        ${
          errorParts.length
            ? `<div class="coverage-warn" style="margin-top:10px;">
                ${errorParts
                  .map(
                    (ep) => `<div class="row-between">
                      <span>第 ${ep.idx + 1} 篇生成失败：${EL.escapeHtml(ep.err)}</span>
                      <button type="button" class="btn btn-sm btn-soft" data-retry-batch-part="${ep.idx}">重试第 ${ep.idx + 1} 篇</button>
                    </div>`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
    `;
  }

  function renderArticle() {
    ensureArticleWordSelection();
    const savedArticles = EL.Store.getState().articles || [];
    const current = getActiveArticle();
    if (current && !activeArticleId) activeArticleId = current.id;
    const currentIsSaved = current ? isArticleSaved(current.id) : false;
    const currentTargets = (current && current.targetWords) || selectedArticleWords;
    const currentMissing =
      current && Array.isArray(current.missingWords)
        ? current.missingWords
        : current
          ? findMissingTargetWords(current.content, currentTargets)
          : [];
    const coveredCount = Math.max(0, currentTargets.length - currentMissing.length);
    const matchingBatchPartIdx =
      current && activeBatch
        ? activeBatch.partStatuses.findIndex((ps) => ps.articleId === current.id)
        : -1;

    return `
      ${renderBatchArticleBanner(savedArticles)}

      <div class="card">
        <div class="card-title">
          <span>${activeBatch ? "补充生成单篇短文" : "用选中的词生成短文"}</span>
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
                : `<span class="hint">暂无可用词，先去拍照识词、贴词录入或载入示例词。</span>`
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
                  <span class="hint">
                    ${current.partTotal > 1 ? `第 ${EL.escapeHtml(current.partIndex)}/${EL.escapeHtml(current.partTotal)} 篇 · ` : ""}
                    ${EL.escapeHtml(current.style || "短文")} · ${EL.escapeHtml(current.date || "")} · 点任意词查义 · 划词查短语
                  </span>
                </div>
                <div class="row">
                  ${
                    currentMissing.length === 0 && currentTargets.length > 0
                      ? `<span class="tag tag-success">覆盖 ${coveredCount}/${currentTargets.length} 词</span>`
                      : ""
                  }
                  <button type="button" class="btn btn-sm ${currentIsSaved ? "btn-soft" : "btn-ghost"}" id="btn-toggle-save-article">
                    ${currentIsSaved ? "已收藏" : "收藏"}
                  </button>
                  <button type="button" class="btn btn-sm btn-soft" id="btn-read-article">
                    ${isReadingArticle ? "停止朗读" : `${ICON_SPEAKER} 朗读全文`}
                  </button>
                  <button type="button" class="btn btn-sm btn-ghost" id="btn-toggle-trans">
                    ${showTranslation ? "隐藏译文" : "查看译文"}
                  </button>
                </div>
              </div>

              ${
                currentMissing.length > 0
                  ? `<div class="coverage-warn" style="margin-bottom:12px;">
                      <div class="row-between">
                        <span>已覆盖 ${coveredCount}/${currentTargets.length} 词 · 未出现：${EL.escapeHtml(currentMissing.join(", "))}</span>
                        ${
                          matchingBatchPartIdx !== -1
                            ? `<button type="button" class="btn btn-sm btn-soft" data-retry-batch-part="${matchingBatchPartIdx}">重试本篇</button>`
                            : ""
                        }
                      </div>
                    </div>`
                  : ""
              }

              <div class="article-body">${highlightArticleContent(current.content, currentTargets)}</div>

              ${
                showTranslation && current.translation
                  ? `<div class="example-box" style="margin-top:14px;white-space:pre-wrap;">${EL.escapeHtml(current.translation)}</div>`
                  : ""
              }

              <div class="row-between" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">
                <span class="hint">${currentIsSaved ? "已保存在「已收藏短文」。" : "当前短文默认不保存，点右上角「收藏」可留存。"}</span>
                <div class="row">
                  <button type="button" class="btn btn-soft btn-sm" id="btn-art-to-grammar">
                    ${current.grammarPoints && current.grammarPoints.length ? `看语法 (${current.grammarPoints.length})` : "抽取语法"}
                  </button>
                  <button type="button" class="btn btn-primary btn-sm" id="btn-art-to-sentence">用这些词造句</button>
                </div>
              </div>
            </div>`
          : activeBatch && activeBatch.partStatuses.some((ps) => ps.status === "loading" || ps.status === "pending")
            ? `<div class="card empty-state">
                <div class="spinner" style="margin:0 auto 10px;"></div>
                <div>正在生成第 1 篇短文，完成后立刻展示...</div>
              </div>`
            : ""
      }

      ${
        savedArticles.length > 0
          ? `<div class="card">
              <div class="card-title">
                <span>已收藏短文（${savedArticles.length}）</span>
                <button type="button" class="btn btn-sm btn-ghost" id="btn-clear-saved-articles">清空全部</button>
              </div>
              <div class="stack">
                ${savedArticles
                  .map(
                    (a) => `<div class="row-between" style="padding:6px 0;border-bottom:1px solid var(--border);">
                      <button type="button" class="btn btn-sm btn-ghost" data-select-article="${EL.escapeHtml(a.id)}">
                        ${a.id === (current && current.id) ? "▶ " : ""}${EL.escapeHtml(a.title)}${a.partTotal > 1 ? ` [${EL.escapeHtml(a.partIndex)}/${EL.escapeHtml(a.partTotal)}]` : ""} (${EL.escapeHtml(a.date)})
                      </button>
                      <button type="button" class="btn btn-sm btn-ghost" data-delete-article="${EL.escapeHtml(a.id)}">删除</button>
                    </div>`
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }

      <div id="article-sel-bar" class="selection-lookup-bar" hidden></div>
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

  function getWordbookPageSlice(filtered) {
    const totalPages = Math.max(1, Math.ceil(filtered.length / WB_PAGE_SIZE));
    if (wbPage > totalPages) wbPage = totalPages;
    if (wbPage < 1) wbPage = 1;
    const start = (wbPage - 1) * WB_PAGE_SIZE;
    return {
      pageItems: filtered.slice(start, start + WB_PAGE_SIZE),
      totalPages,
      startIdx: filtered.length ? start + 1 : 0,
      endIdx: Math.min(filtered.length, start + WB_PAGE_SIZE)
    };
  }

  function openWordbookDetailModal(wordKey, startEditing) {
    const w = EL.Store.getWord(wordKey);
    if (!w) return;
    const editing = Boolean(startEditing);

    if (!editing) {
      const stats = w.stats || {};
      const reps = (w.srs && w.srs.reps) || 0;
      EL.App.openModal(`
        <div class="stack">
          <div class="row-between">
            <h3 style="margin:0;">单词详情</h3>
            <div class="row">
              <button type="button" class="btn btn-sm btn-soft" id="btn-wb-modal-edit">编辑词条</button>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-wb-modal-close">关闭</button>
            </div>
          </div>
          ${renderWordCard(w, { showActions: true })}
          <div class="wb-detail-stats">
            <span class="tag">巩固 ${reps} 次</span>
            <span class="tag">答对 ${stats.correct || 0}</span>
            <span class="tag ${(stats.wrong || 0) > 0 ? "tag-danger" : ""}">错 ${stats.wrong || 0}</span>
            <span class="tag ${(stats.dictationWrong || 0) > 0 ? "tag-warn" : ""}">听写错 ${stats.dictationWrong || 0}</span>
            <span class="tag">造句用过 ${stats.usedInSentence || 0}</span>
          </div>
        </div>
      `);
      const mr = document.getElementById("modal-root");
      if (!mr) return;
      bindCommonWordActions(mr);
      const closeBtn = mr.querySelector("#btn-wb-modal-close");
      if (closeBtn) closeBtn.addEventListener("click", () => EL.App.closeModal());
      const editBtn = mr.querySelector("#btn-wb-modal-edit");
      if (editBtn) editBtn.addEventListener("click", () => openWordbookDetailModal(w.key, true));
      return;
    }

    const cefrOptions = ["", "A1", "A2", "B1", "B2", "C1", "C2"];
    const collocStr = Array.isArray(w.collocations) ? w.collocations.join(", ") : "";
    EL.App.openModal(`
      <div class="stack">
        <div class="row-between">
          <h3 style="margin:0;">编辑词条</h3>
          <div class="row">
            <button type="button" class="btn btn-sm btn-ghost" id="btn-wb-edit-cancel">返回详情</button>
            <button type="button" class="btn btn-sm btn-ghost" id="btn-wb-modal-close">关闭</button>
          </div>
        </div>
        <form id="wb-edit-form" class="wb-edit-form">
          <div class="wb-edit-grid">
            <label class="field">
              <span>英文单词 / 短语</span>
              <input id="wb-edit-word" class="input" type="text" value="${EL.escapeHtml(w.word)}" required />
            </label>
            <label class="field">
              <span>词性（如 v. / n. / phr.）</span>
              <input id="wb-edit-pos" class="input" type="text" value="${EL.escapeHtml(w.pos || "")}" placeholder="如 v. / n. / adj." />
            </label>
          </div>

          <label class="field">
            <span>中文释义</span>
            <input id="wb-edit-meaning" class="input" type="text" value="${EL.escapeHtml(w.meaning || "")}" placeholder="输入中文释义或笔记" />
          </label>

          <div class="wb-edit-grid">
            <label class="field">
              <span>CEFR 等级</span>
              <select id="wb-edit-cefr" class="select">
                ${cefrOptions
                  .map(
                    (lv) => `<option value="${lv}" ${(w.cefr || "") === lv ? "selected" : ""}>${lv || "未分级"}</option>`
                  )
                  .join("")}
              </select>
            </label>
            <label class="field">
              <span>学习状态</span>
              <select id="wb-edit-status" class="select">
                <option value="learning" ${w.status !== "mastered" ? "selected" : ""}>学习中</option>
                <option value="mastered" ${w.status === "mastered" ? "selected" : ""}>已掌握（跳过复习）</option>
              </select>
            </label>
          </div>

          <label class="field">
            <span>常用搭配（逗号分隔）</span>
            <input id="wb-edit-collocations" class="input" type="text" value="${EL.escapeHtml(collocStr)}" placeholder="如 give up doing, never give up" />
          </label>

          <label class="field">
            <span>英文例句</span>
            <textarea id="wb-edit-example" class="textarea" rows="2" placeholder="可选例句">${EL.escapeHtml(w.example || "")}</textarea>
          </label>

          <label class="field">
            <span>例句翻译</span>
            <input id="wb-edit-example-zh" class="input" type="text" value="${EL.escapeHtml(w.exampleZh || "")}" placeholder="可选中文翻译" />
          </label>

          <label class="field">
            <span>助记 / 考点笔记</span>
            <textarea id="wb-edit-tip" class="textarea" rows="2" placeholder="如 [U] 不可数、+ doing、过去式 gave">${EL.escapeHtml(w.tip || "")}</textarea>
          </label>

          <div class="row-between" style="margin-top:4px;">
            <span class="hint">修改拼写会自动迁移学习记录并清理旧词条</span>
            <button type="submit" class="btn btn-primary" id="btn-wb-edit-save">保存修改</button>
          </div>
        </form>
      </div>
    `);

    const mr = document.getElementById("modal-root");
    if (!mr) return;
    const closeBtn = mr.querySelector("#btn-wb-modal-close");
    if (closeBtn) closeBtn.addEventListener("click", () => EL.App.closeModal());
    const cancelBtn = mr.querySelector("#btn-wb-edit-cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", () => openWordbookDetailModal(w.key, false));

    const form = mr.querySelector("#wb-edit-form");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const getVal = (id) => {
          const el = mr.querySelector(id);
          return el ? String(el.value || "").trim() : "";
        };
        const newWord = getVal("#wb-edit-word");
        if (!newWord || !/[a-zA-Z]/.test(newWord)) {
          EL.App.toast("请输入有效的英文单词或短语", "warn");
          return;
        }
        const newKey = newWord.toLowerCase();
        const oldKey = w.key;
        const collocations = getVal("#wb-edit-collocations")
          .split(/[,，;；\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const cefrVal = getVal("#wb-edit-cefr");
        const statusVal = getVal("#wb-edit-status") === "mastered" ? "mastered" : "learning";
        const payload = {
          word: newWord,
          ukIpa: w.ukIpa || "",
          usIpa: w.usIpa || "",
          pos: getVal("#wb-edit-pos"),
          meaning: getVal("#wb-edit-meaning"),
          collocations,
          example: getVal("#wb-edit-example"),
          exampleZh: getVal("#wb-edit-example-zh"),
          tip: getVal("#wb-edit-tip"),
          cefr: ["A1", "A2", "B1", "B2", "C1", "C2"].includes(cefrVal) ? cefrVal : "",
          topic: w.topic || "手动录入",
          source: w.source || "manual",
          batchId: w.batchId || "",
          status: statusVal,
          learnedDate: w.learnedDate,
          srs: Object.assign({}, w.srs || {}),
          stats: Object.assign({}, w.stats || {}),
          updatedAt: Date.now()
        };

        if (newKey !== oldKey) {
          const conflict = EL.Store.getWord(newKey);
          if (conflict) {
            if (!window.confirm(`词库中已存在「${conflict.word}」，保存将覆盖更新并删除旧词条「${w.word}」，确定继续吗？`)) {
              return;
            }
          }
          await EL.Store.upsertWord(payload, { deferSave: true });
          await EL.Store.deleteWord(oldKey);
        } else {
          await EL.Store.upsertWord(payload);
        }

        EL.App.toast("已保存词条修改", "success");
        renderCurrent();
        openWordbookDetailModal(newKey, false);
      });
    }
  }

  function renderWordbookListHtml(filtered) {
    if (!filtered.length) return `<div class="empty-state" style="padding:24px 12px;">没有匹配的单词记录。</div>`;
    const { pageItems } = getWordbookPageSlice(filtered);
    return pageItems
      .map((w) => {
        const wrongs = (w.stats && (w.stats.wrong || 0)) || 0;
        const reps = (w.srs && w.srs.reps) || 0;
        const posText = w.pos ? `${EL.escapeHtml(w.pos)} ` : "";
        return `
          <div class="wb-row">
            <div class="wb-row-main is-clickable" data-wb-open="${EL.escapeHtml(w.key)}" role="button" tabindex="0" title="点击查看完整词卡与编辑">
              <strong class="wb-term">${EL.escapeHtml(w.word)}</strong>
              ${w.cefr ? `<span class="cefr-badge">${EL.escapeHtml(w.cefr)}</span>` : ""}
              <span class="wb-meaning">${posText}${EL.escapeHtml(w.meaning)}</span>
            </div>
            <div class="wb-row-side">
              <span class="tag wb-status-tag">${w.status === "mastered" ? "已掌握" : `巩固 ${reps}`}</span>
              ${wrongs > 0 ? `<span class="tag tag-danger wb-status-tag">错 ${wrongs}</span>` : ""}
              ${renderAudioButtons(w.word)}
              <button type="button" class="btn btn-sm btn-ghost" data-wb-edit="${EL.escapeHtml(w.key)}">编辑</button>
              <button type="button" class="btn btn-sm btn-soft" data-send-sentence="${EL.escapeHtml(w.key)}">造句</button>
              <button type="button" class="btn btn-sm btn-ghost" data-del-word="${EL.escapeHtml(w.key)}">删除</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderWordbookPagerHtml(filtered) {
    const { totalPages, startIdx, endIdx } = getWordbookPageSlice(filtered);
    if (totalPages <= 1) return "";
    return `
      <span class="hint">显示第 ${startIdx}–${endIdx} / ${filtered.length} 词</span>
      <div class="row">
        <button type="button" class="btn btn-sm btn-ghost" data-wb-page="${wbPage - 1}" ${wbPage <= 1 ? "disabled" : ""}>上一页</button>
        <span class="hint">第 ${wbPage} / ${totalPages} 页</span>
        <button type="button" class="btn btn-sm btn-ghost" data-wb-page="${wbPage + 1}" ${wbPage >= totalPages ? "disabled" : ""}>下一页</button>
      </div>
    `;
  }

  function renderWordbook() {
    const { filtered, total } = getFilteredWordbook();

    return `
      <div class="card">
        <div class="stack">
          <div class="row-between">
            <input id="wb-search" class="input" type="search" placeholder="搜索单词或释义" value="${EL.escapeHtml(wbSearch)}" style="flex:1;min-width:150px;" />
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

      <div id="wb-list" class="card wb-list-card">
        ${renderWordbookListHtml(filtered)}
      </div>

      <div id="wb-pager" class="wb-pager">
        ${renderWordbookPagerHtml(filtered)}
      </div>
    `;
  }

  /* ---------------- RENDER & EVENTS ---------------- */
  function renderCurrent() {
    if (!rootEl) return;
    syncQueuesWithStore();
    if (activeSubTab !== "dictation") cleanupDictationKeys();
    if (activeSubTab !== "learn" && activeSubTab !== "review") cleanupFlashcardKeys();
    if (activeSubTab !== "article") cleanupSelectionListener();
    if (activeSubTab !== "learn" || scanStep !== "entry" || (activeSession && activeSession.kind === "learn")) {
      cleanupPasteListener();
    }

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
    emitSubTabSync();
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

  function buildExpandRowHtml(tokRange) {
    if (!tokRange || !articleTokens.length) return "";
    const curStart = articleTokens[tokRange.startIdx];
    const curEnd = articleTokens[tokRange.endIdx];
    if (!curStart || !curEnd) return "";
    const spanLen = tokRange.endIdx - tokRange.startIdx + 1;
    const prevTok = tokRange.startIdx > 0 ? articleTokens[tokRange.startIdx - 1] : null;
    const nextTok = tokRange.endIdx < articleTokens.length - 1 ? articleTokens[tokRange.endIdx + 1] : null;
    const canPrev = Boolean(prevTok && prevTok.sentStart === curStart.sentStart && spanLen < 6);
    const canNext = Boolean(nextTok && nextTok.sentStart === curEnd.sentStart && spanLen < 6);
    const canReset = spanLen > 1;
    if (!canPrev && !canNext && !canReset) return "";
    return `
      <div class="popup-expand-row">
        <span class="hint">扩为短语：</span>
        ${canPrev ? `<button type="button" class="btn btn-sm btn-ghost" data-expand-dir="prev">← + ${EL.escapeHtml(prevTok.text)}</button>` : ""}
        ${canNext ? `<button type="button" class="btn btn-sm btn-ghost" data-expand-dir="next">+ ${EL.escapeHtml(nextTok.text)} →</button>` : ""}
        ${canReset ? `<button type="button" class="btn btn-sm btn-ghost" data-expand-dir="reset">重置</button>` : ""}
      </div>
    `;
  }

  function renderLookupCardBody(displayTerm, entry, contextSentence, opts) {
    const options = opts || {};
    const titleWord = (entry && entry.word) || displayTerm;
    const showOrig = displayTerm.toLowerCase() !== titleWord.toLowerCase();
    const collocs = entry && Array.isArray(entry.collocations)
      ? entry.collocations.map((c) => `<span class="tag">${EL.escapeHtml(c)}</span>`).join("")
      : "";
    const ctxBox = contextSentence
      ? `<div class="popup-context-box">
          <div class="hint" style="font-size:11px;margin-bottom:2px;">原文语境</div>
          <div>${EL.escapeHtml(contextSentence)}</div>
        </div>`
      : "";

    if (options.loading) {
      return `
        <div class="word-card">
          <div class="word-head">
            <div><span class="word-term">${EL.escapeHtml(displayTerm)}</span></div>
            ${renderAudioButtons(displayTerm)}
          </div>
          ${ctxBox}
          <div class="row" style="padding:10px 0;">
            <span class="spinner"></span>
            <span class="hint">正在结合句子查释义...</span>
          </div>
        </div>
      `;
    }

    if (options.error) {
      return `
        <div class="word-card">
          <div class="word-head">
            <div><span class="word-term">${EL.escapeHtml(displayTerm)}</span></div>
            ${renderAudioButtons(displayTerm)}
          </div>
          ${ctxBox}
          <div class="fc-entry-error" style="margin-top:4px;">AI 查词失败：${EL.escapeHtml(options.error)}</div>
          <div class="row-between" style="margin-top:6px;">
            <span class="hint">该词暂未单独收录在词库中。</span>
            <button type="button" class="btn btn-sm btn-soft" id="btn-lookup-retry">重试查词</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="word-card">
        <div class="word-head">
          <div>
            <span class="word-term">${EL.escapeHtml(titleWord)}</span>
            ${entry.pos ? `<span class="tag">${EL.escapeHtml(entry.pos)}</span>` : ""}
            ${entry.cefr ? `<span class="cefr-badge">${EL.escapeHtml(entry.cefr)}</span>` : ""}
            ${showOrig ? `<span class="hint" style="margin-left:4px;">原文：${EL.escapeHtml(displayTerm)}</span>` : ""}
          </div>
          ${renderAudioButtons(titleWord)}
        </div>
        ${renderIpaLineHtml(entry.usIpa, entry.ukIpa, "word-ipa")}
        ${entry.contextMeaning ? `<div class="popup-context-meaning"><strong>本句中：</strong>${EL.escapeHtml(entry.contextMeaning)}</div>` : ""}
        <div><strong>常用释义：</strong>${EL.escapeHtml(entry.meaning)}</div>
        ${collocs ? `<div class="chip-list">${collocs}</div>` : ""}
        ${
          entry.example
            ? `<div class="example-box">
                <div class="row-between">
                  <span>${EL.escapeHtml(entry.example)}</span>
                  <button type="button" class="audio-btn" data-speak-text="${EL.escapeHtml(entry.example)}">${ICON_SPEAKER} 读例句</button>
                </div>
                ${entry.exampleZh ? `<div class="hint" style="margin-top:4px;">${EL.escapeHtml(entry.exampleZh)}</div>` : ""}
              </div>`
            : ""
        }
        ${entry.tip ? `<div class="hint">助记：${EL.escapeHtml(entry.tip)}</div>` : ""}
        ${ctxBox}
        <div class="row-between" style="margin-top:4px;">
          <button type="button" class="btn btn-sm btn-primary" id="btn-lookup-save">加入词库</button>
          <button type="button" class="btn btn-sm btn-soft" id="btn-lookup-sentence">去造句</button>
        </div>
      </div>
    `;
  }

  function openArticleWordPopup(term, meta) {
    const options = meta && typeof meta === "object" ? meta : {};
    const cleanTerm = String(term || "").trim();
    if (!cleanTerm) return;

    const myRun = ++lookupRunId;
    const tokRange = options.tokRange || null;
    const origTokRange = options.origTokRange || tokRange;
    const contextSentence = String(options.contextSentence || "").trim();
    const articleContent = options.articleContent || ((getActiveArticle() && getActiveArticle().content) || "");
    const expandHtml = buildExpandRowHtml(tokRange);

    const isSingleTok = !tokRange || tokRange.startIdx === tokRange.endIdx;
    let wordObj = EL.Store.getWord(cleanTerm);
    if (!wordObj && isSingleTok && options.canonical) {
      wordObj = EL.Store.getWord(options.canonical);
    }

    const bindExpandActions = (mr) => {
      if (!mr || !tokRange) return;
      mr.querySelectorAll("[data-expand-dir]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const dir = btn.getAttribute("data-expand-dir");
          let nextRange = null;
          if (dir === "prev" && tokRange.startIdx > 0) {
            nextRange = { startIdx: tokRange.startIdx - 1, endIdx: tokRange.endIdx };
          } else if (dir === "next" && tokRange.endIdx < articleTokens.length - 1) {
            nextRange = { startIdx: tokRange.startIdx, endIdx: tokRange.endIdx + 1 };
          } else if (dir === "reset" && origTokRange) {
            nextRange = { startIdx: origTokRange.startIdx, endIdx: origTokRange.endIdx };
          }
          if (!nextRange || !articleTokens[nextRange.startIdx] || !articleTokens[nextRange.endIdx]) return;
          const phrase = articleContent
            .slice(articleTokens[nextRange.startIdx].start, articleTokens[nextRange.endIdx].end)
            .replace(/\s+/g, " ")
            .trim();
          if (!phrase) return;
          const nextCtx = findSentenceRange(
            articleContent,
            articleTokens[nextRange.startIdx].start,
            articleTokens[nextRange.endIdx].end
          ).sentence;
          openArticleWordPopup(phrase, {
            canonical: nextRange.startIdx === nextRange.endIdx ? articleTokens[nextRange.startIdx].canonical : phrase,
            contextSentence: nextCtx || contextSentence,
            tokRange: nextRange,
            origTokRange,
            articleContent
          });
        });
      });
    };

    const showModalHtml = (headerTitle, bodyHtml, onReady) => {
      EL.App.openModal(`
        <div class="stack">
          <div class="row-between">
            <h3 style="margin:0;">${EL.escapeHtml(headerTitle)}</h3>
            <button type="button" class="btn btn-sm btn-ghost" id="modal-word-close">关闭</button>
          </div>
          ${expandHtml}
          ${bodyHtml}
        </div>
      `);
      const mr = document.getElementById("modal-root");
      if (!mr) return;
      const closeBtn = mr.querySelector("#modal-word-close");
      if (closeBtn) {
        closeBtn.addEventListener("click", () => {
          lookupRunId += 1;
          EL.App.closeModal();
        });
      }
      bindCommonWordActions(mr);
      bindExpandActions(mr);
      if (typeof onReady === "function") onReady(mr);
    };

    const bindResolvedLookupActions = (mr, entry) => {
      const saveBtn = mr.querySelector("#btn-lookup-save");
      if (saveBtn) {
        saveBtn.addEventListener("click", async () => {
          const rec = await EL.Store.upsertWord({
            word: entry.word || cleanTerm,
            ukIpa: entry.ukIpa || "",
            usIpa: entry.usIpa || "",
            pos: entry.pos || "",
            meaning: entry.meaning,
            collocations: entry.collocations || [],
            example: entry.example || "",
            exampleZh: entry.exampleZh || "",
            tip: entry.tip || "",
            cefr: entry.cefr || "",
            topic: "短文查词",
            source: "manual",
            status: "learning"
          });
          if (rec) {
            EL.App.toast(`已加入词库：${rec.word}`, "success");
            openArticleWordPopup(rec.word, {
              canonical: rec.word,
              contextSentence,
              tokRange,
              origTokRange,
              articleContent
            });
          }
        });
      }
      const sentBtn = mr.querySelector("#btn-lookup-sentence");
      if (sentBtn) {
        sentBtn.addEventListener("click", async () => {
          let rec = EL.Store.getWord(entry.word || cleanTerm);
          if (!rec) {
            rec = await EL.Store.upsertWord({
              word: entry.word || cleanTerm,
              ukIpa: entry.ukIpa || "",
              usIpa: entry.usIpa || "",
              pos: entry.pos || "",
              meaning: entry.meaning,
              collocations: entry.collocations || [],
              example: entry.example || "",
              exampleZh: entry.exampleZh || "",
              tip: entry.tip || "",
              cefr: entry.cefr || "",
              topic: "短文查词",
              source: "manual",
              status: "learning"
            });
          }
          if (rec) {
            EL.App.closeModal();
            EL.Sentence.launchWithWords([rec.key]);
          }
        });
      }
    };

    const headerTitle = cleanTerm.includes(" ") ? "短语详情" : "单词详情";
    if (wordObj) {
      showModalHtml(headerTitle, renderWordCard(wordObj, { showActions: true }));
      EL.Speech.speakWord(wordObj.word);
      return;
    }

    const cached = lookupCacheGet(cleanTerm, contextSentence);
    if (cached) {
      showModalHtml(headerTitle, renderLookupCardBody(cleanTerm, cached, contextSentence), (mr) => {
        bindResolvedLookupActions(mr, cached);
      });
      EL.Speech.speakWord(cleanTerm);
      return;
    }

    const runLookup = async () => {
      showModalHtml(headerTitle, renderLookupCardBody(cleanTerm, null, contextSentence, { loading: true }));
      if (!EL.LLM || typeof EL.LLM.lookupTermInContext !== "function") {
        if (myRun !== lookupRunId) return;
        showModalHtml(headerTitle, renderLookupCardBody(cleanTerm, null, contextSentence, { error: "查词模块不可用" }), (mr) => {
          const retry = mr.querySelector("#btn-lookup-retry");
          if (retry) retry.addEventListener("click", runLookup);
        });
        return;
      }
      try {
        const entry = await EL.LLM.lookupTermInContext({ term: cleanTerm, contextSentence });
        if (myRun !== lookupRunId) return;
        const modalRoot = document.getElementById("modal-root");
        if (modalRoot && modalRoot.hidden) return;
        lookupCacheSet(cleanTerm, contextSentence, entry);
        showModalHtml(headerTitle, renderLookupCardBody(cleanTerm, entry, contextSentence), (mr) => {
          bindResolvedLookupActions(mr, entry);
        });
      } catch (err) {
        if (myRun !== lookupRunId) return;
        const modalRoot = document.getElementById("modal-root");
        if (modalRoot && modalRoot.hidden) return;
        showModalHtml(
          headerTitle,
          renderLookupCardBody(cleanTerm, null, contextSentence, {
            error: (err && err.message) || "查词请求失败"
          }),
          (mr) => {
            const retry = mr.querySelector("#btn-lookup-retry");
            if (retry) retry.addEventListener("click", runLookup);
          }
        );
      }
    };

    EL.Speech.speakWord(cleanTerm);
    runLookup();
  }

  function syncReadArticleButton() {
    if (!rootEl) return;
    const btn = rootEl.querySelector("#btn-read-article");
    if (!btn) return;
    btn.innerHTML = isReadingArticle ? "停止朗读" : `${ICON_SPEAKER} 朗读全文`;
  }

  function bindCommonWordActions(scope) {
    scope.querySelectorAll("[data-speak-word]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (isReadingArticle) {
          isReadingArticle = false;
          syncReadArticleButton();
        }
        const w = btn.getAttribute("data-speak-word");
        const acc = btn.getAttribute("data-accent");
        const clear = markPlayingBtn(btn);
        EL.Speech.speakWord(w, acc, clear);
      });
    });

    scope.querySelectorAll("[data-speak-text]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (isReadingArticle) {
          isReadingArticle = false;
          syncReadArticleButton();
        }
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

    // Photo / Paste / Confirm handlers (Learn sub-tab)
    rootEl.querySelectorAll("[data-scan-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        scanMode = btn.getAttribute("data-scan-mode") === "marked" ? "marked" : "all";
        renderCurrent();
      });
    });

    const camBtn = rootEl.querySelector("#btn-photo-camera");
    const camInput = rootEl.querySelector("#photo-camera-input");
    if (camBtn && camInput) {
      camBtn.addEventListener("click", () => camInput.click());
      camInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (file) handlePhotoFile(file);
      });
    }

    const albumBtn = rootEl.querySelector("#btn-photo-album");
    const fileInput = rootEl.querySelector("#photo-file-input");
    if (albumBtn && fileInput) {
      albumBtn.addEventListener("click", () => fileInput.click());
      fileInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (file) handlePhotoFile(file);
      });
    }

    const dropzone = rootEl.querySelector("#photo-dropzone");
    if (dropzone) {
      dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragleave", () => {
        dropzone.classList.remove("is-dragover");
      });
      dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("is-dragover");
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handlePhotoFile(file);
      });
    }

    if (activeSubTab === "learn" && scanStep === "entry" && !isScanningImage && !(activeSession && activeSession.kind === "learn")) {
      cleanupPasteListener();
      pasteKeyHandler = (e) => {
        if (activeSubTab !== "learn" || scanStep !== "entry" || isScanningImage) return;
        const modal = document.getElementById("modal-root");
        if (modal && !modal.hidden) return;
        const items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        for (let i = 0; i < items.length; i += 1) {
          if (items[i].type && /^image\//i.test(items[i].type)) {
            const file = items[i].getAsFile();
            if (file) {
              e.preventDefault();
              handlePhotoFile(file);
              return;
            }
          }
        }
      };
      document.addEventListener("paste", pasteKeyHandler);
    }

    const openPasteBtn = rootEl.querySelector("#btn-open-paste");
    if (openPasteBtn) {
      openPasteBtn.addEventListener("click", () => {
        scanStep = "paste";
        scanError = "";
        renderCurrent();
      });
    }

    const pasteInput = rootEl.querySelector("#paste-words-input");
    if (pasteInput) {
      pasteInput.addEventListener("input", (e) => {
        pasteRawText = e.target.value;
      });
    }

    const pasteParseBtn = rootEl.querySelector("#btn-paste-parse");
    if (pasteParseBtn) {
      pasteParseBtn.addEventListener("click", handlePasteTextConfirm);
    }

    const scanCancelLoadBtn = rootEl.querySelector("#btn-scan-cancel-loading");
    if (scanCancelLoadBtn) {
      scanCancelLoadBtn.addEventListener("click", () => {
        scanRunId += 1;
        isScanningImage = false;
        if (scanAppendMode && scanItems.length) {
          scanAppendMode = false;
          scanStep = "confirm";
        } else {
          scanAppendMode = false;
          scanPreviewUrl = "";
        }
        renderCurrent();
      });
    }

    const scanBackBtn = rootEl.querySelector("#btn-scan-back-entry");
    if (scanBackBtn) {
      scanBackBtn.addEventListener("click", () => {
        resetScanState();
        renderCurrent();
      });
    }

    const scanZoomBtn = rootEl.querySelector("#btn-scan-zoom-photo");
    if (scanZoomBtn) {
      scanZoomBtn.addEventListener("click", openPhotoZoomModal);
    }

    const appendCamBtn = rootEl.querySelector("#btn-scan-append-camera");
    const appendCamInput = rootEl.querySelector("#scan-append-camera-input");
    if (appendCamBtn && appendCamInput) {
      appendCamBtn.addEventListener("click", () => appendCamInput.click());
      appendCamInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (file) handlePhotoFile(file, true);
      });
    }

    const appendAlbumBtn = rootEl.querySelector("#btn-scan-append-album");
    const appendFileInput = rootEl.querySelector("#scan-append-file-input");
    if (appendAlbumBtn && appendFileInput) {
      appendAlbumBtn.addEventListener("click", () => appendFileInput.click());
      appendFileInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (file) handlePhotoFile(file, true);
      });
    }

    const retryAuditBtn = rootEl.querySelector("#btn-scan-retry-audit");
    if (retryAuditBtn) {
      retryAuditBtn.addEventListener("click", () => {
        const ids = scanItems
          .filter((it) => String(it.word || "").trim() && it.auditStatus !== "ignored")
          .map((it) => it.id);
        runScanAudit(ids);
      });
    }

    const reauditDirtyBtn = rootEl.querySelector("#btn-scan-reaudit-dirty");
    if (reauditDirtyBtn) {
      reauditDirtyBtn.addEventListener("click", () => {
        const ids = scanItems
          .filter((it) => String(it.word || "").trim() && (it.auditDirty || it.auditStatus === "pending"))
          .map((it) => it.id);
        runScanAudit(ids);
      });
    }

    const applyAllBtn = rootEl.querySelector("#btn-scan-apply-all");
    if (applyAllBtn) {
      applyAllBtn.addEventListener("click", () => {
        let applied = 0;
        scanItems.forEach((it) => {
          if (
            (it.auditStatus === "typo" || it.auditStatus === "meaning_mismatch") &&
            (it.suggestedWord || it.suggestedMeaning)
          ) {
            if (applySuggestionToScanItem(it)) applied += 1;
          }
        });
        if (applied > 0) EL.App.toast(`已采纳 ${applied} 条修正建议`, "success");
        renderCurrent();
      });
    }

    rootEl.querySelectorAll("[data-scan-apply]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-scan-apply");
        const found = scanItems.find((it) => it.id === id);
        if (found) {
          applySuggestionToScanItem(found);
          renderCurrent();
        }
      });
    });

    rootEl.querySelectorAll("[data-scan-ignore]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-scan-ignore");
        const found = scanItems.find((it) => it.id === id);
        if (found) {
          found.auditStatus = "ignored";
          found.auditDirty = false;
          renderCurrent();
        }
      });
    });

    const goSettingsVisBtn = rootEl.querySelector("#btn-go-settings-vision");
    if (goSettingsVisBtn) {
      goSettingsVisBtn.addEventListener("click", () => EL.App.navigate("settings"));
    }

    const batchFcFromLearnBtn = rootEl.querySelector("#btn-batch-flashcard-from-learn");
    if (batchFcFromLearnBtn) {
      batchFcFromLearnBtn.addEventListener("click", () => startBatchFlashcard(activeBatch));
    }

    rootEl.querySelectorAll("[data-scan-toggle]").forEach((chk) => {
      chk.addEventListener("change", (e) => {
        const id = chk.getAttribute("data-scan-toggle");
        const found = scanItems.find((it) => it.id === id);
        if (found) found.checked = Boolean(e.target.checked);
        renderCurrent();
      });
    });

    rootEl.querySelectorAll("[data-scan-word]").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        const id = inp.getAttribute("data-scan-word");
        const found = scanItems.find((it) => it.id === id);
        if (found) {
          found.word = e.target.value;
          found.inWordbook = Boolean(e.target.value.trim() && EL.Store.getWord(e.target.value));
          found.auditDirty = true;
          if (found.auditStatus === "unreadable" && e.target.value.trim()) {
            found.checked = true;
          }
          const cnt = scanItems.filter((it) => it.checked && String(it.word || "").trim()).length;
          const isDis = cnt === 0 || cnt > PHOTO_MAX_WORDS;
          ["#btn-scan-confirm", "#btn-scan-save-flashcard", "#btn-scan-save-dictation"].forEach((sel) => {
            const btn = rootEl.querySelector(sel);
            if (btn) btn.disabled = isDis;
          });
        }
      });
    });

    rootEl.querySelectorAll("[data-scan-pos]").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        const id = inp.getAttribute("data-scan-pos");
        const found = scanItems.find((it) => it.id === id);
        if (found) {
          found.pos = e.target.value;
          found.auditDirty = true;
        }
      });
    });

    rootEl.querySelectorAll("[data-scan-speak]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-scan-speak");
        const found = scanItems.find((it) => it.id === id);
        const w = found ? String(found.word || "").trim() : "";
        if (!w) {
          EL.App.toast("请先填写英文单词再试听", "warn");
          return;
        }
        const clear = markPlayingBtn(btn);
        EL.Speech.speakWord(w, null, clear);
      });
    });

    rootEl.querySelectorAll("[data-scan-meaning]").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        const id = inp.getAttribute("data-scan-meaning");
        const found = scanItems.find((it) => it.id === id);
        if (found) {
          found.meaning = e.target.value;
          found.auditDirty = true;
        }
      });
    });

    rootEl.querySelectorAll("[data-scan-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-scan-del");
        scanItems = scanItems.filter((it) => it.id !== id);
        if (!scanItems.length) resetScanState();
        renderCurrent();
      });
    });

    const scanSelAllBtn = rootEl.querySelector("#btn-scan-select-all");
    if (scanSelAllBtn) {
      scanSelAllBtn.addEventListener("click", () => {
        scanItems.forEach((it) => {
          if (String(it.word || "").trim()) it.checked = true;
        });
        renderCurrent();
      });
    }

    const scanSelNoneBtn = rootEl.querySelector("#btn-scan-select-none");
    if (scanSelNoneBtn) {
      scanSelNoneBtn.addEventListener("click", () => {
        scanItems.forEach((it) => { it.checked = false; });
        renderCurrent();
      });
    }

    const scanAddBtn = rootEl.querySelector("#btn-scan-add");
    if (scanAddBtn) {
      scanAddBtn.addEventListener("click", () => {
        const wEl = rootEl.querySelector("#scan-add-word");
        const pEl = rootEl.querySelector("#scan-add-pos");
        const mEl = rootEl.querySelector("#scan-add-meaning");
        const w = wEl ? wEl.value.trim() : "";
        const p = pEl ? pEl.value.trim() : "";
        const m = mEl ? mEl.value.trim() : "";
        if (!w || !/[a-zA-Z]/.test(w)) {
          EL.App.toast("请输入有效的英文单词", "warn");
          return;
        }
        if (scanItems.some((it) => it.word.toLowerCase() === w.toLowerCase())) {
          EL.App.toast("清单中已有该单词", "warn");
          return;
        }
        scanItems.push(
          makeScanItem({
            id: "sc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
            word: w,
            rawWord: w,
            pos: p,
            meaning: m,
            checked: true,
            auditStatus: "pending",
            auditDirty: true
          })
        );
        renderCurrent();
      });
    }

    const scanConfirmBtn = rootEl.querySelector("#btn-scan-confirm");
    if (scanConfirmBtn) {
      scanConfirmBtn.addEventListener("click", confirmScanAndGenerateArticles);
    }

    const scanDirectFcBtn = rootEl.querySelector("#btn-scan-save-flashcard");
    if (scanDirectFcBtn) {
      scanDirectFcBtn.addEventListener("click", () => confirmScanDirect("flashcard"));
    }

    const scanDirectDictBtn = rootEl.querySelector("#btn-scan-save-dictation");
    if (scanDirectDictBtn) {
      scanDirectDictBtn.addEventListener("click", () => confirmScanDirect("dictation"));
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
        autoSpeakDictationWordIfAudio();
      });
    });

    rootEl.querySelectorAll("[data-dict-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.getAttribute("data-dict-mode") === "meaning" ? "meaning" : "audio";
        if (nextMode === dictMode) return;
        // Reset current item feedback/input cleanly when switching dictation mode
        if (dictSubmitted && !dictSubmitted.diff.exact && dictSubmitted.requeued) {
          const curKey = dictQueue[dictIndex];
          if (curKey) {
            const dupOffset = dictQueue.slice(dictIndex + 1).lastIndexOf(curKey);
            if (dupOffset !== -1) {
              dictQueue.splice(dictIndex + 1 + dupOffset, 1);
            }
          }
        }
        dictMode = nextMode;
        dictSubmitted = null;
        dictHintVisible = false;
        EL.Speech.stop();
        renderCurrent();
        if (dictMode === "audio") autoSpeakDictationWordIfAudio();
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
          EL.App.toast("请先输入拼写结果", "warn");
          return;
        }
        const diff = EL.Adaptive.computeSpellingDiff(typed, w.word);
        const result = await EL.Adaptive.recordVocabResult(w.key, diff.exact ? "good" : "again", {
          isDictation: true,
          typed
        });
        if (!dictRecords[w.key]) {
          dictRecords[w.key] = { attempts: 0, wrongCount: 0, firstTryCorrect: false, passed: false };
        }
        const rec = dictRecords[w.key];
        rec.attempts += 1;
        if (rec.attempts === 1) {
          rec.firstTryCorrect = Boolean(diff.exact);
        }
        let requeued = false;
        if (diff.exact) {
          rec.passed = true;
        } else {
          rec.wrongCount += 1;
          const upcoming = dictQueue.slice(dictIndex + 1);
          if (upcoming.indexOf(w.key) === -1) {
            dictQueue.push(w.key);
            requeued = true;
          }
        }
        dictSubmitted = { diff, result, typed, requeued };
        EL.App.updateChrome();
        renderCurrent();
      });
    }

    const dictRetryNowBtn = rootEl.querySelector("#btn-dict-retry-now");
    if (dictRetryNowBtn) {
      dictRetryNowBtn.addEventListener("click", () => {
        const curKey = dictQueue[dictIndex];
        if (curKey) {
          const dupOffset = dictQueue.slice(dictIndex + 1).lastIndexOf(curKey);
          if (dupOffset !== -1) {
            dictQueue.splice(dictIndex + 1 + dupOffset, 1);
          }
        }
        dictSubmitted = null;
        renderCurrent();
        autoSpeakDictationWordIfAudio();
      });
    }

    const dictNextBtn = rootEl.querySelector("#btn-dict-next");
    if (dictNextBtn) {
      dictNextBtn.addEventListener("click", advanceDictation);
    }

    const dictRetryMissedBtn = rootEl.querySelector("#btn-dict-retry-missed");
    if (dictRetryMissedBtn) {
      dictRetryMissedBtn.addEventListener("click", () => {
        const missedKeys = Object.keys(dictRecords).filter(
          (k) => dictRecords[k] && dictRecords[k].wrongCount > 0 && EL.Store.getWord(k)
        );
        if (!missedKeys.length) return;
        buildDictationQueue(missedKeys);
        renderCurrent();
        autoSpeakDictationWordIfAudio();
      });
    }

    const dictRestartBtn = rootEl.querySelector("#btn-dict-restart");
    if (dictRestartBtn) {
      dictRestartBtn.addEventListener("click", () => {
        buildDictationQueue();
        renderCurrent();
        autoSpeakDictationWordIfAudio();
      });
    }

    const dictToSentBtn = rootEl.querySelector("#btn-dict-to-sentence");
    if (dictToSentBtn) {
      dictToSentBtn.addEventListener("click", () => {
        const keys = Object.keys(dictRecords);
        const missed = keys.filter((k) => dictRecords[k] && dictRecords[k].wrongCount > 0);
        const pick = (missed.length ? missed : keys).slice(0, 3);
        EL.Sentence.launchWithWords(pick);
      });
    }

    if (activeSubTab === "dictation") {
      bindDictationKeys();
      const inputEl = rootEl.querySelector("#dict-input");
      const nextBtnEl = rootEl.querySelector("#btn-dict-next");
      if (inputEl && !dictSubmitted) inputEl.focus();
      else if (nextBtnEl && dictSubmitted) nextBtnEl.focus();
    }

    // Article batch handlers
    rootEl.querySelectorAll("[data-batch-part]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-batch-part"));
        const ps = activeBatch && activeBatch.partStatuses[idx];
        if (ps && ps.articleId) {
          activeArticleId = ps.articleId;
          showTranslation = false;
          EL.Speech.stop();
          isReadingArticle = false;
          renderCurrent();
        } else if (ps && ps.status === "error") {
          generateSingleBatchPart(activeBatch, idx, batchRunId);
        }
      });
    });

    rootEl.querySelectorAll("[data-retry-batch-part]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-retry-batch-part"));
        if (activeBatch && activeBatch.groups[idx]) {
          generateSingleBatchPart(activeBatch, idx, batchRunId);
        }
      });
    });

    const retryPlanBtn = rootEl.querySelector("#btn-retry-plan-groups");
    if (retryPlanBtn) {
      retryPlanBtn.addEventListener("click", () => {
        if (activeBatch && !activeBatch.planning) {
          runBatchPlan(activeBatch, batchRunId);
        }
      });
    }

    const manualSplitBtn = rootEl.querySelector("#btn-manual-even-split");
    if (manualSplitBtn) {
      manualSplitBtn.addEventListener("click", () => {
        if (!activeBatch || activeBatch.planning) return;
        const words = (activeBatch.wordInputs || []).map((w) => w.word);
        const groups = splitWordsIntoArticleGroups(words);
        applyBatchPlan(activeBatch, groups, groups.map(() => ""), 0, true, batchRunId);
      });
    }

    const retryEnrichBtn = rootEl.querySelector("#btn-retry-enrich");
    if (retryEnrichBtn) {
      retryEnrichBtn.addEventListener("click", () => {
        if (activeBatch && !activeBatch.enriching) {
          runBatchEnrich(activeBatch, batchRunId);
        }
      });
    }

    const batchToFcBtn = rootEl.querySelector("#btn-batch-to-flashcard");
    if (batchToFcBtn) {
      batchToFcBtn.addEventListener("click", () => startBatchFlashcard(activeBatch));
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
          const missingWords = findMissingTargetWords(generated.content, selectedArticleWords);
          const tempItem = buildTempArticle({
            title: generated.title || "Today's Reading",
            style: articleStyle,
            targetWords: selectedArticleWords.slice(),
            content: generated.content,
            translation: generated.translation || "",
            missingWords,
            grammarPoints: []
          });
          tempArticles.unshift(tempItem);
          activeArticleId = tempItem.id;
          showTranslation = false;
          EL.App.toast("短文已生成（默认不保存，点「收藏」留存）", "success");
        } catch (err) {
          EL.App.toast(err.message || "短文生成失败", "danger");
        } finally {
          isGeneratingArticle = false;
          renderCurrent();
        }
      });
    }

    const articleBodyEl = rootEl.querySelector(".article-body");
    if (articleBodyEl) {
      const handleArticleWordActivate = (targetEl) => {
        if (!targetEl) return;
        const idxRaw = targetEl.getAttribute("data-tok-idx");
        const tokIdx = idxRaw !== null && idxRaw !== "" ? Number(idxRaw) : NaN;
        const current = getActiveArticle();
        const content = (current && current.content) || "";
        if (Number.isInteger(tokIdx) && articleTokens[tokIdx]) {
          const tok = articleTokens[tokIdx];
          const ctx = findSentenceRange(content, tok.start, tok.end).sentence;
          openArticleWordPopup(tok.text, {
            canonical: tok.canonical,
            contextSentence: ctx,
            tokRange: { startIdx: tokIdx, endIdx: tokIdx },
            origTokRange: { startIdx: tokIdx, endIdx: tokIdx },
            articleContent: content
          });
          return;
        }
        const wordAttr = targetEl.getAttribute("data-article-word");
        if (wordAttr) openArticleWordPopup(wordAttr);
      };

      articleBodyEl.addEventListener("click", (e) => {
        const sel = global.getSelection && global.getSelection();
        if (sel && !sel.isCollapsed && String(sel.toString() || "").trim().length > 0) return;
        const node = e.target && typeof e.target.closest === "function"
          ? e.target.closest("[data-article-word]")
          : null;
        if (node) handleArticleWordActivate(node);
      });

      articleBodyEl.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const node = e.target && typeof e.target.closest === "function"
          ? e.target.closest(".target-word-hl[data-article-word]")
          : null;
        if (node) {
          e.preventDefault();
          handleArticleWordActivate(node);
        }
      });

      bindArticleSelectionListener();
    } else {
      cleanupSelectionListener();
    }

    const toggleSaveArtBtn = rootEl.querySelector("#btn-toggle-save-article");
    if (toggleSaveArtBtn) {
      toggleSaveArtBtn.addEventListener("click", async () => {
        const current = getActiveArticle();
        if (!current) return;
        if (isArticleSaved(current.id)) {
          if (!window.confirm("确定取消收藏这篇短文吗？")) return;
          if (!tempArticles.some((a) => a.id === current.id)) {
            tempArticles.unshift(current);
          }
          await EL.Store.deleteArticle(current.id);
          EL.App.toast("已取消收藏", "success");
        } else {
          await EL.Store.addArticle(Object.assign({}, current, { updatedAt: Date.now() }));
          EL.App.toast("已收藏短文", "success");
        }
        renderCurrent();
      });
    }

    const clearSavedArtBtn = rootEl.querySelector("#btn-clear-saved-articles");
    if (clearSavedArtBtn) {
      clearSavedArtBtn.addEventListener("click", async () => {
        const list = (EL.Store.getState().articles || []).slice();
        if (!list.length) return;
        if (!window.confirm(`确定清空全部 ${list.length} 篇已收藏短文吗？（不会删除词库里的单词）`)) return;
        for (let i = 0; i < list.length; i += 1) {
          await EL.Store.deleteArticle(list[i].id);
        }
        if (activeArticleId && !findArticleById(activeArticleId)) {
          activeArticleId = null;
          showTranslation = false;
        }
        EL.App.toast("已清空收藏短文", "success");
        renderCurrent();
      });
    }

    const readArtBtn = rootEl.querySelector("#btn-read-article");
    if (readArtBtn) {
      readArtBtn.addEventListener("click", () => {
        if (isReadingArticle && EL.Speech.isSpeaking()) {
          EL.Speech.stop();
          isReadingArticle = false;
          syncReadArticleButton();
          return;
        }
        const current = getActiveArticle();
        if (!current) return;
        isReadingArticle = true;
        syncReadArticleButton();
        EL.Speech.speakText(current.content, null, () => {
          isReadingArticle = false;
          if (activeSubTab === "article") syncReadArticleButton();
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

    const artToGramBtn = rootEl.querySelector("#btn-art-to-grammar");
    if (artToGramBtn) {
      artToGramBtn.addEventListener("click", () => {
        const current = getActiveArticle();
        if (!current || !EL.Grammar || typeof EL.Grammar.openFromArticle !== "function") return;
        EL.Grammar.openFromArticle(current, { autoExtract: true });
      });
    }

    const artToSentBtn = rootEl.querySelector("#btn-art-to-sentence");
    if (artToSentBtn) {
      artToSentBtn.addEventListener("click", () => {
        const current = getActiveArticle();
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
        if (!window.confirm("确定删除这篇已收藏的短文吗？")) return;
        const id = btn.getAttribute("data-delete-article");
        await EL.Store.deleteArticle(id);
        tempArticles = tempArticles.filter((a) => a.id !== id);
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
      listEl.querySelectorAll("[data-wb-open]").forEach((rowMain) => {
        rowMain.addEventListener("click", () => {
          const key = rowMain.getAttribute("data-wb-open");
          if (key) openWordbookDetailModal(key, false);
        });
        rowMain.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            const key = rowMain.getAttribute("data-wb-open");
            if (key) openWordbookDetailModal(key, false);
          }
        });
      });
      listEl.querySelectorAll("[data-wb-edit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.getAttribute("data-wb-edit");
          if (key) openWordbookDetailModal(key, true);
        });
      });
      listEl.querySelectorAll("[data-del-word]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!window.confirm("确定从词库删除这个单词吗？")) return;
          await EL.Store.deleteWord(btn.getAttribute("data-del-word"));
          EL.App.toast("已从词库删除", "success");
          renderCurrent();
        });
      });
    };

    const bindWordbookPagerActions = () => {
      const pagerEl = rootEl.querySelector("#wb-pager");
      if (!pagerEl) return;
      pagerEl.querySelectorAll("[data-wb-page]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const next = Number(btn.getAttribute("data-wb-page"));
          if (!Number.isFinite(next) || next < 1) return;
          wbPage = next;
          const { filtered } = getFilteredWordbook();
          const listEl = rootEl.querySelector("#wb-list");
          if (listEl) {
            listEl.innerHTML = renderWordbookListHtml(filtered);
            bindWordbookListActions(true);
          }
          pagerEl.innerHTML = renderWordbookPagerHtml(filtered);
          bindWordbookPagerActions();
          if (typeof global.scrollTo === "function") {
            global.scrollTo({ top: 0, behavior: "smooth" });
          }
        });
      });
    };

    const wbInput = rootEl.querySelector("#wb-search");
    if (wbInput) {
      wbInput.addEventListener("input", (e) => {
        wbSearch = e.target.value;
        wbPage = 1;
        const { filtered, total } = getFilteredWordbook();
        const countEl = rootEl.querySelector("#wb-count");
        const listEl = rootEl.querySelector("#wb-list");
        const pagerEl = rootEl.querySelector("#wb-pager");
        if (countEl) countEl.textContent = `共 ${filtered.length} / ${total} 词`;
        if (listEl) {
          listEl.innerHTML = renderWordbookListHtml(filtered);
          bindWordbookListActions(true);
        }
        if (pagerEl) {
          pagerEl.innerHTML = renderWordbookPagerHtml(filtered);
          bindWordbookPagerActions();
        }
      });
    }

    rootEl.querySelectorAll("[data-wb-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        wbFilter = btn.getAttribute("data-wb-filter");
        wbPage = 1;
        renderCurrent();
      });
    });

    bindWordbookListActions(false);
    bindWordbookPagerActions();
  }

  EL.Vocab = {
    render(container, initialSubTab) {
      rootEl = container;
      if (initialSubTab) activeSubTab = initialSubTab;
      if (activeSubTab === "dictation" && !dictQueue.length) buildDictationQueue();
      renderCurrent();
      if (initialSubTab === "dictation") autoSpeakDictationWordIfAudio();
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
      if (activeSubTab === "dictation") autoSpeakDictationWordIfAudio();
    },

    onLeave() {
      cleanupDictationKeys();
      cleanupFlashcardKeys();
      cleanupPasteListener();
      cleanupSelectionListener();
      lookupRunId += 1;
      EL.Speech.stop();
      isReadingArticle = false;
    }
  };
})(window);
