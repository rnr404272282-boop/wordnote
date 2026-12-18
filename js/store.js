(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const DB_NAME = "english_learner_db";
  const DB_VERSION = 1;
  const STORE_NAME = "kv";
  const STATE_KEY = "app_state";
  const LS_FALLBACK_KEY = "english_learner_state_v1";

  EL.escapeHtml = function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  EL.todayStr = function todayStr(d) {
    const dt = d instanceof Date ? d : new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  function defaultState() {
    return {
      schemaVersion: 1,
      settings: {
        apiBaseUrl: "https://api.openai.com/v1",
        apiKey: "",
        model: "gpt-4o-mini",
        accent: "en-US",
        speechRate: 1.0,
        dailyNewGoal: 6,
        theme: "light",
        sync: {
          provider: "none",
          gistId: "",
          lastSyncAt: 0
        }
      },
      profile: {
        vocabScore: 28,
        grammarScore: 28,
        outputScore: 25,
        vocabStreak: 0,
        vocabWrongStreak: 0,
        streakDays: 0,
        lastStudyDate: "",
        todayLearnedCount: 0,
        todayDate: EL.todayStr(),
        weakTags: {},
        memoryNotes: []
      },
      words: {},
      articles: [],
      sentenceLogs: []
    };
  }

  let state = defaultState();
  let dbInstance = null;
  let storageWarned = false;

  function parseFinite(val) {
    if (val === null || val === undefined || val === "" || typeof val === "boolean") return NaN;
    const n = Number(val);
    return Number.isFinite(n) ? n : NaN;
  }

  function finiteOr(val, fallback) {
    const n = parseFinite(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function clampNum(val, min, max, fallback) {
    const n = finiteOr(val, fallback);
    return Math.max(min, Math.min(max, n));
  }

  function openIDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error("IDB open failed"));
      } catch (err) {
        reject(err);
      }
    });
  }

  function idbGet(key) {
    return new Promise((resolve, reject) => {
      if (!dbInstance) return reject(new Error("No IDB"));
      try {
        const tx = dbInstance.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  function idbSet(key, val) {
    return new Promise((resolve, reject) => {
      if (!dbInstance) return reject(new Error("No IDB"));
      try {
        const tx = dbInstance.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(val, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  function normalizeState(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== "object") return base;
    const merged = {
      schemaVersion: 1,
      settings: Object.assign({}, base.settings, raw.settings || {}),
      profile: Object.assign({}, base.profile, raw.profile || {}),
      words: raw.words && typeof raw.words === "object" ? raw.words : {},
      articles: Array.isArray(raw.articles) ? raw.articles : [],
      sentenceLogs: Array.isArray(raw.sentenceLogs) ? raw.sentenceLogs : []
    };
    merged.settings.sync = Object.assign({}, base.settings.sync, (raw.settings && raw.settings.sync) || {});
    merged.settings.speechRate = clampNum(merged.settings.speechRate, 0.7, 1.2, 1.0);
    merged.settings.dailyNewGoal = Math.round(clampNum(merged.settings.dailyNewGoal, 2, 10, 6));
    merged.profile.vocabScore = clampNum(merged.profile.vocabScore, 0, 100, 28);
    merged.profile.grammarScore = clampNum(merged.profile.grammarScore, 0, 100, 28);
    merged.profile.outputScore = clampNum(merged.profile.outputScore, 0, 100, 25);
    merged.profile.vocabStreak = Math.max(0, Math.floor(finiteOr(merged.profile.vocabStreak, 0)));
    merged.profile.vocabWrongStreak = Math.max(0, Math.floor(finiteOr(merged.profile.vocabWrongStreak, 0)));
    merged.profile.streakDays = Math.max(0, Math.floor(finiteOr(merged.profile.streakDays, 0)));
    merged.profile.todayLearnedCount = Math.max(0, Math.floor(finiteOr(merged.profile.todayLearnedCount, 0)));

    const rawTags =
      raw.profile && raw.profile.weakTags && typeof raw.profile.weakTags === "object"
        ? raw.profile.weakTags
        : {};
    const cleanTags = {};
    Object.keys(rawTags).forEach((k) => {
      const v = rawTags[k];
      if (!v || typeof v !== "object") return;
      cleanTags[k] = {
        label: String(v.label || k),
        count: Math.max(0, Math.floor(finiteOr(v.count, 1))),
        examples: Array.isArray(v.examples) ? v.examples.map(String).slice(-5) : [],
        lastSeenAt: Math.max(0, Math.floor(finiteOr(v.lastSeenAt, 0)))
      };
    });
    merged.profile.weakTags = cleanTags;

    merged.profile.memoryNotes =
      raw.profile && Array.isArray(raw.profile.memoryNotes)
        ? raw.profile.memoryNotes.map(String).slice(-8)
        : [];

    // Roll over daily counter if date changed
    const today = EL.todayStr();
    if (merged.profile.todayDate !== today) {
      merged.profile.todayDate = today;
      merged.profile.todayLearnedCount = 0;
    }
    return merged;
  }

  function cloneState(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  async function persistState() {
    const snapshot = cloneState(state);
    let idbOk = false;
    let lsOk = false;
    try {
      if (dbInstance) {
        await idbSet(STATE_KEY, snapshot);
        idbOk = true;
      }
    } catch (_) {
      // Fall through to localStorage
    }
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(snapshot));
        lsOk = true;
      }
    } catch (_) {
      // Both storage layers checked below
    }
    if (!idbOk && !lsOk) {
      console.warn("[LexiFlow] 本地持久化失败：IndexedDB 与 localStorage 均不可写，当前进度仅保存在本次会话。");
      if (!storageWarned && EL.App && typeof EL.App.toast === "function") {
        storageWarned = true;
        EL.App.toast("本地存储不可用，当前进度仅保留在本次页面会话中", "warn");
      }
    } else {
      storageWarned = false;
    }
  }

  function normalizeWordKey(term) {
    return String(term || "").trim().toLowerCase();
  }

  function normalizeWordRecord(input) {
    const key = normalizeWordKey(input.key || input.word);
    if (!key) return null;
    const now = Date.now();
    const today = EL.todayStr();
    const existing = state.words[key];
    return {
      key,
      word: String(input.word || key).trim(),
      ukIpa: String(input.ukIpa || ""),
      usIpa: String(input.usIpa || ""),
      pos: String(input.pos || ""),
      meaning: String(input.meaning || ""),
      collocations: Array.isArray(input.collocations) ? input.collocations : [],
      example: String(input.example || ""),
      exampleZh: String(input.exampleZh || ""),
      tip: String(input.tip || ""),
      cefr: String(input.cefr || "B1"),
      topic: String(input.topic || (existing && existing.topic) || "日常"),
      status: input.status || (existing && existing.status) || "learning",
      learnedDate: input.learnedDate || (existing && existing.learnedDate) || today,
      srs: Object.assign(
        { reps: 0, interval: 0, ease: 2.5, nextReviewAt: now },
        (existing && existing.srs) || {},
        input.srs || {}
      ),
      stats: Object.assign(
        { correct: 0, wrong: 0, dictationWrong: 0, usedInSentence: 0, lastWrongDate: "" },
        (existing && existing.stats) || {},
        input.stats || {}
      ),
      updatedAt: Number(input.updatedAt) || now
    };
  }

  EL.Store = {
    async init() {
      let loaded = null;
      try {
        dbInstance = await openIDB();
        loaded = await idbGet(STATE_KEY);
      } catch (_) {
        dbInstance = null;
      }

      if (!loaded && typeof localStorage !== "undefined") {
        try {
          const raw = localStorage.getItem(LS_FALLBACK_KEY);
          if (raw) loaded = JSON.parse(raw);
        } catch (_) {
          loaded = null;
        }
      }

      state = normalizeState(loaded);
      await persistState();
      return state;
    },

    getState() {
      return state;
    },

    async save() {
      await persistState();
    },

    async updateSettings(partial) {
      state.settings = Object.assign({}, state.settings, partial || {});
      await persistState();
      return state.settings;
    },

    async upsertWord(wordObj, opts) {
      const options = opts || {};
      const isNew = !state.words[normalizeWordKey(wordObj.key || wordObj.word)];
      const rec = normalizeWordRecord(wordObj);
      if (!rec) return null;
      state.words[rec.key] = rec;

      const today = EL.todayStr();
      if (state.profile.todayDate !== today) {
        state.profile.todayDate = today;
        state.profile.todayLearnedCount = 0;
      }
      if (isNew && !options.silent) {
        state.profile.todayLearnedCount += 1;
        this.recordStudyActivity(false);
      }
      if (!options.deferSave) {
        await persistState();
      }
      return rec;
    },

    getWord(key) {
      return state.words[normalizeWordKey(key)] || null;
    },

    async deleteWord(key) {
      const k = normalizeWordKey(key);
      if (state.words[k]) {
        delete state.words[k];
        await persistState();
      }
    },

    getAllWords() {
      return Object.values(state.words).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },

    getTodayWords() {
      const today = EL.todayStr();
      return this.getAllWords().filter(
        (w) => w.learnedDate === today || (w.stats && w.stats.lastWrongDate === today)
      );
    },

    getDueWords() {
      const now = Date.now();
      return this.getAllWords()
        .filter((w) => w.status !== "mastered" && (!w.srs || (w.srs.nextReviewAt || 0) <= now))
        .sort((a, b) => ((a.srs && a.srs.nextReviewAt) || 0) - ((b.srs && b.srs.nextReviewAt) || 0));
    },

    getWeakWords(limit) {
      const max = limit || 20;
      return this.getAllWords()
        .filter((w) => w.stats && (w.stats.wrong > 0 || w.stats.dictationWrong > 0))
        .sort((a, b) => {
          const scoreA = (a.stats.wrong || 0) + (a.stats.dictationWrong || 0) * 1.5;
          const scoreB = (b.stats.wrong || 0) + (b.stats.dictationWrong || 0) * 1.5;
          return scoreB - scoreA;
        })
        .slice(0, max);
    },

    async addArticle(article) {
      const item = Object.assign(
        {
          id: "art_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
          date: EL.todayStr(),
          createdAt: Date.now(),
          updatedAt: Date.now()
        },
        article
      );
      state.articles.unshift(item);
      if (state.articles.length > 40) state.articles = state.articles.slice(0, 40);
      await persistState();
      return item;
    },

    async deleteArticle(id) {
      state.articles = state.articles.filter((a) => a.id !== id);
      await persistState();
    },

    async addSentenceLog(log) {
      const item = Object.assign(
        {
          id: "sent_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
          createdAt: Date.now(),
          updatedAt: Date.now()
        },
        log
      );
      state.sentenceLogs.unshift(item);
      if (state.sentenceLogs.length > 80) state.sentenceLogs = state.sentenceLogs.slice(0, 80);
      this.recordStudyActivity(false);
      await persistState();
      return item;
    },

    recordStudyActivity(shouldSave) {
      const today = EL.todayStr();
      const last = state.profile.lastStudyDate;
      if (last !== today) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yStr = EL.todayStr(yesterday);
        state.profile.streakDays = last === yStr ? (state.profile.streakDays || 0) + 1 : 1;
        state.profile.lastStudyDate = today;
      }
      if (shouldSave !== false) {
        persistState();
      }
    },

    exportJSON(includeApiKey) {
      const copy = cloneState(state);
      if (!includeApiKey && copy.settings) {
        copy.settings.apiKey = "";
      }
      return JSON.stringify(copy, null, 2);
    },

    async importJSON(rawStr, mode) {
      const parsed = typeof rawStr === "string" ? JSON.parse(rawStr) : rawStr;
      if (!parsed || typeof parsed !== "object" || !parsed.words || !parsed.profile) {
        throw new Error("无效的备份文件格式");
      }

      if (mode === "overwrite") {
        const oldKey = state.settings.apiKey;
        state = normalizeState(parsed);
        if (!state.settings.apiKey && oldKey) {
          state.settings.apiKey = oldKey;
        }
        await persistState();
        return { mode: "overwrite", wordCount: Object.keys(state.words).length };
      }

      // Default: Last-Write-Wins merge
      const incoming = normalizeState(parsed);
      Object.keys(incoming.words).forEach((k) => {
        const inc = incoming.words[k];
        const cur = state.words[k];
        if (!cur || (inc.updatedAt || 0) >= (cur.updatedAt || 0)) {
          state.words[k] = inc;
        }
      });

      const artMap = new Map();
      state.articles.concat(incoming.articles).forEach((a) => {
        if (a && a.id) {
          const prev = artMap.get(a.id);
          if (!prev || (a.updatedAt || 0) >= (prev.updatedAt || 0)) artMap.set(a.id, a);
        }
      });
      state.articles = Array.from(artMap.values())
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 40);

      const logMap = new Map();
      state.sentenceLogs.concat(incoming.sentenceLogs).forEach((l) => {
        if (l && l.id) {
          const prev = logMap.get(l.id);
          if (!prev || (l.updatedAt || 0) >= (prev.updatedAt || 0)) logMap.set(l.id, l);
        }
      });
      state.sentenceLogs = Array.from(logMap.values())
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 80);

      // Merge weakTags
      Object.keys(incoming.profile.weakTags || {}).forEach((tagKey) => {
        const incTag = incoming.profile.weakTags[tagKey];
        const curTag = state.profile.weakTags[tagKey];
        if (!curTag) {
          state.profile.weakTags[tagKey] = incTag;
        } else {
          curTag.count = Math.max(curTag.count || 0, incTag.count || 0);
          curTag.lastSeenAt = Math.max(curTag.lastSeenAt || 0, incTag.lastSeenAt || 0);
          const mergedEx = Array.from(new Set([...(curTag.examples || []), ...(incTag.examples || [])]));
          curTag.examples = mergedEx.slice(-5);
        }
      });

      // Merge memoryNotes
      const noteSet = new Set([...(state.profile.memoryNotes || []), ...(incoming.profile.memoryNotes || [])]);
      state.profile.memoryNotes = Array.from(noteSet).slice(-8);

      if (incoming.settings.apiKey && !state.settings.apiKey) {
        state.settings.apiKey = incoming.settings.apiKey;
      }

      await persistState();
      return { mode: "merge", wordCount: Object.keys(state.words).length };
    },

    async clearAll() {
      const preservedKey = "";
      state = defaultState();
      state.settings.apiKey = preservedKey;
      await persistState();
    },

    async loadSampleData() {
      const today = EL.todayStr();
      const now = Date.now();
      const samples = [
        {
          word: "reschedule",
          ukIpa: "/ˌriːˈʃedjuːl/",
          usIpa: "/ˌriːˈskedʒuːl/",
          pos: "v.",
          meaning: "重新安排，改期",
          collocations: ["reschedule a meeting", "reschedule for Friday"],
          example: "Could we reschedule our call to tomorrow afternoon?",
          exampleZh: "我们能把电话改到明天下午吗？",
          tip: "re-(重新) + schedule(日程)",
          cefr: "B1",
          topic: "职场沟通"
        },
        {
          word: "clarify",
          ukIpa: "/ˈklærəfaɪ/",
          usIpa: "/ˈklerəfaɪ/",
          pos: "v.",
          meaning: "澄清，解释清楚",
          collocations: ["clarify a point", "just to clarify"],
          example: "Just to clarify, the deadline is this Friday, right?",
          exampleZh: "确认一下，截止日期是这周五对吗？",
          tip: "clear(清晰) 的动词形式，后缀 -ify 表示使…",
          cefr: "B1",
          topic: "职场沟通"
        },
        {
          word: "hesitate",
          ukIpa: "/ˈhezɪteɪt/",
          usIpa: "/ˈhezɪteɪt/",
          pos: "v.",
          meaning: "犹豫，迟疑",
          collocations: ["don't hesitate to ask", "hesitate for a moment"],
          example: "Please don't hesitate to reach out if you need help.",
          exampleZh: "如果需要帮忙，请随时联系我。",
          tip: "高频客套金句：Don't hesitate to...",
          cefr: "B1",
          topic: "日常交流"
        },
        {
          word: "grab",
          ukIpa: "/ɡræb/",
          usIpa: "/ɡræb/",
          pos: "v.",
          meaning: "顺便吃/拿；抓住",
          collocations: ["grab a coffee", "grab a bite to eat"],
          example: "Do you want to grab a quick coffee after work?",
          exampleZh: "下班后要一起快速喝杯咖啡吗？",
          tip: "口语里比 buy/eat 更地道的“顺手买/吃一点”",
          cefr: "A2",
          topic: "日常交流"
        },
        {
          word: "appreciate",
          ukIpa: "/əˈpriːʃieɪt/",
          usIpa: "/əˈpriːʃieɪt/",
          pos: "v.",
          meaning: "感激；欣赏",
          collocations: ["really appreciate it", "appreciate your patience"],
          example: "I really appreciate you helping me out today.",
          exampleZh: "非常感谢你今天帮了我大忙。",
          tip: "后面常接 it 或动名词 doing，不接人作宾语",
          cefr: "B1",
          topic: "日常交流"
        },
        {
          word: "eventually",
          ukIpa: "/ɪˈventʃuəli/",
          usIpa: "/ɪˈventʃuəli/",
          pos: "adv.",
          meaning: "最终，终于（经历过程后）",
          collocations: ["eventually figure out", "eventually agree"],
          example: "After trying three cafes, we eventually found a quiet seat.",
          exampleZh: "试了三家咖啡馆后，我们终于找到了一个安静的座位。",
          tip: "强调“折腾了一番后最终”，注意拼写双 l",
          cefr: "B1",
          topic: "日常交流"
        }
      ];

      for (const s of samples) {
        await this.upsertWord(
          Object.assign({}, s, {
            status: "learning",
            learnedDate: today,
            srs: { reps: 0, interval: 0, ease: 2.5, nextReviewAt: now },
            updatedAt: now
          }),
          { deferSave: true }
        );
      }

      if (!state.articles.length) {
        await this.addArticle({
          title: "A Busy Morning Before Coffee",
          style: "日常对话",
          targetWords: ["reschedule", "clarify", "hesitate", "grab", "appreciate", "eventually"],
          content:
            "Maya walked into the office looking slightly stressed. She needed to clarify two details with Tom before the client call, so she didn't hesitate to walk over to his desk.\n\n\"Hey Tom, sorry to bother you, but could we reschedule the 10 a.m. sync to 2 p.m.?\" she asked. \"I appreciate your flexibility!\"\n\nTom smiled and checked his calendar. \"Sure, let's do that. And after we eventually wrap up the slides, want to grab a quick coffee downstairs?\"\n\n\"Count me in,\" Maya laughed.",
          translation:
            "Maya 走进办公室，看起来有点紧张。在和客户通话前，她需要和 Tom 确认两个细节，所以她毫不犹豫地走到了他的办公桌旁。\n\n“嘿 Tom，不好意思打扰了，我们能把上午10点的同步会改期到下午2点吗？”她问道，“非常感谢你的灵活配合！”\n\nTom 笑着看了看日历。“当然，就这么定。等我们最终把幻灯片搞定后，要不要下楼顺便喝杯咖啡？”\n\n“算我一个，”Maya 笑着说。"
        });
      }

      if (!state.profile.weakTags.preposition_in_on_at) {
        state.profile.weakTags.preposition_in_on_at = {
          label: "时间/地点介词 in/on/at",
          count: 2,
          examples: ["in Friday -> on Friday"],
          lastSeenAt: now
        };
      }
      if (!state.profile.memoryNotes.length) {
        state.profile.memoryNotes.push("提醒：appreciate 后接 it 或 doing，不直接接人（不说 appreciate you）");
      }

      await persistState();
      return samples.length;
    },

    // Pre-wired SyncAdapter stub for Phase 3 zero-cost GitHub Gist sync
    SyncAdapter: {
      provider: "github-gist-stub",
      async push() {
        throw new Error("云同步将在 Phase 3（GitHub Gist）启用，当前请使用 JSON 导入/导出备份。");
      },
      async pull() {
        throw new Error("云同步将在 Phase 3（GitHub Gist）启用，当前请使用 JSON 导入/导出备份。");
      }
    }
  };
})(window);
