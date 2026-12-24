(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const DB_NAME = "english_learner_db";
  const DB_VERSION = 1;
  const STORE_NAME = "kv";
  const STATE_KEY = "app_state";
  const LS_FALLBACK_KEY = "english_learner_state_v1";
  const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const SYNCED_SETTING_KEYS = [
    "apiBaseUrl",
    "model",
    "apiKey",
    "visionBaseUrl",
    "visionModel",
    "visionApiKey",
    "accent",
    "speechRate",
    "dailyNewGoal",
    "theme"
  ];
  const TOMBSTONE_BUCKETS = ["words", "articles", "sentenceLogs", "weakTags", "memoryNotes", "grammarProgress"];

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

  function emptyTombstones() {
    return {
      words: {},
      articles: {},
      sentenceLogs: {},
      weakTags: {},
      memoryNotes: {},
      grammarProgress: {}
    };
  }

  function defaultState() {
    return {
      schemaVersion: 1,
      settings: {
        apiBaseUrl: "https://api.openai.com/v1",
        apiKey: "",
        model: "gpt-4o-mini",
        visionBaseUrl: "",
        visionApiKey: "",
        visionModel: "",
        accent: "en-US",
        speechRate: 1.0,
        dailyNewGoal: 30,
        theme: "light",
        updatedAt: 0,
        sync: {
          provider: "none",
          workerUrl: "",
          syncToken: "",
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
        scoresUpdatedAt: 0,
        streakDays: 0,
        lastStudyDate: "",
        todayLearnedCount: 0,
        todayDate: EL.todayStr(),
        streakUpdatedAt: 0,
        weakTags: {},
        memoryNotes: []
      },
      words: {},
      articles: [],
      sentenceLogs: [],
      grammarProgress: {},
      tombstones: emptyTombstones()
    };
  }

  let state = defaultState();
  let dbInstance = null;
  let storageWarned = false;
  let pushTimer = null;
  let syncInFlight = false;
  let syncPending = false;
  const syncStatus = {
    state: "idle", // "idle" | "syncing" | "ok" | "error"
    message: "",
    lastSyncAt: 0,
    lastError: ""
  };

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

  function isSafeKey(k) {
    return typeof k === "string" && k.length > 0 && k !== "__proto__" && k !== "constructor" && k !== "prototype";
  }

  function normalizeTombstones(raw) {
    const out = emptyTombstones();
    if (!raw || typeof raw !== "object") return out;
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    TOMBSTONE_BUCKETS.forEach((bucket) => {
      const src = raw[bucket];
      if (!src || typeof src !== "object") return;
      Object.keys(src).forEach((k) => {
        if (!isSafeKey(k)) return;
        const ts = Math.floor(finiteOr(src[k], 0));
        if (ts > 0 && ts >= cutoff) {
          out[bucket][k] = ts;
        }
      });
    });
    return out;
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
      sentenceLogs: Array.isArray(raw.sentenceLogs) ? raw.sentenceLogs : [],
      grammarProgress: {},
      tombstones: normalizeTombstones(raw.tombstones)
    };
    const rawGrammar =
      raw.grammarProgress && typeof raw.grammarProgress === "object" && !Array.isArray(raw.grammarProgress)
        ? raw.grammarProgress
        : {};
    Object.keys(rawGrammar).forEach((gid) => {
      if (!isSafeKey(gid) || !Object.prototype.hasOwnProperty.call(rawGrammar, gid)) return;
      const g = rawGrammar[gid];
      if (!g || typeof g !== "object") return;
      const cleanId = String(g.id || gid).trim();
      if (!isSafeKey(cleanId)) return;
      merged.grammarProgress[cleanId] = {
        id: cleanId,
        title: String(g.title || cleanId).trim().slice(0, 80),
        formula: String(g.formula || "").trim().slice(0, 120),
        source: g.source === "article" ? "article" : "map",
        status: g.status === "mastered" ? "mastered" : "learning",
        reps: Math.max(0, Math.floor(finiteOr(g.reps, 0))),
        correct: Math.max(0, Math.floor(finiteOr(g.correct, 0))),
        wrong: Math.max(0, Math.floor(finiteOr(g.wrong, 0))),
        lastPracticedAt: Math.max(0, Math.floor(finiteOr(g.lastPracticedAt, 0))),
        updatedAt: Math.max(0, Math.floor(finiteOr(g.updatedAt, 0)))
      };
    });
    merged.settings.sync = Object.assign({}, base.settings.sync, (raw.settings && raw.settings.sync) || {});
    merged.settings.sync.workerUrl = String(merged.settings.sync.workerUrl || "").trim();
    merged.settings.sync.syncToken = String(merged.settings.sync.syncToken || "").trim();
    merged.settings.sync.lastSyncAt = Math.max(0, Math.floor(finiteOr(merged.settings.sync.lastSyncAt, 0)));
    merged.settings.visionBaseUrl = String(merged.settings.visionBaseUrl || "").trim();
    merged.settings.visionApiKey = String(merged.settings.visionApiKey || "").trim();
    merged.settings.visionModel = String(merged.settings.visionModel || "").trim();
    merged.settings.updatedAt = Math.max(0, Math.floor(finiteOr(merged.settings.updatedAt, 0)));
    merged.settings.speechRate = clampNum(merged.settings.speechRate, 0.7, 1.2, 1.0);
    merged.settings.dailyNewGoal = Math.round(clampNum(merged.settings.dailyNewGoal, 5, 60, 30));
    merged.profile.vocabScore = clampNum(merged.profile.vocabScore, 0, 100, 28);
    merged.profile.grammarScore = clampNum(merged.profile.grammarScore, 0, 100, 28);
    merged.profile.outputScore = clampNum(merged.profile.outputScore, 0, 100, 25);
    merged.profile.vocabStreak = Math.max(0, Math.floor(finiteOr(merged.profile.vocabStreak, 0)));
    merged.profile.vocabWrongStreak = Math.max(0, Math.floor(finiteOr(merged.profile.vocabWrongStreak, 0)));
    merged.profile.scoresUpdatedAt = Math.max(0, Math.floor(finiteOr(merged.profile.scoresUpdatedAt, 0)));
    merged.profile.streakDays = Math.max(0, Math.floor(finiteOr(merged.profile.streakDays, 0)));
    merged.profile.todayLearnedCount = Math.max(0, Math.floor(finiteOr(merged.profile.todayLearnedCount, 0)));
    merged.profile.streakUpdatedAt = Math.max(0, Math.floor(finiteOr(merged.profile.streakUpdatedAt, 0)));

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

  function mergeStates(localRaw, remoteRaw) {
    const local = normalizeState(cloneState(localRaw));
    const remote = normalizeState(cloneState(remoteRaw));
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;

    // 1. Merge tombstones (max timestamp, pruned to 30 days)
    const tombstones = emptyTombstones();
    TOMBSTONE_BUCKETS.forEach((bucket) => {
      const keys = new Set([
        ...Object.keys(local.tombstones[bucket] || {}),
        ...Object.keys(remote.tombstones[bucket] || {})
      ]);
      keys.forEach((k) => {
        if (!isSafeKey(k)) return;
        const ts = Math.max(
          Math.floor(finiteOr(local.tombstones[bucket][k], 0)),
          Math.floor(finiteOr(remote.tombstones[bucket][k], 0))
        );
        if (ts > 0 && ts >= cutoff) {
          tombstones[bucket][k] = ts;
        }
      });
    });

    // 2. Merge words (LWW + tombstones)
    const words = {};
    const wordKeys = new Set([...Object.keys(local.words || {}), ...Object.keys(remote.words || {})]);
    wordKeys.forEach((k) => {
      const l = local.words[k];
      const r = remote.words[k];
      let chosen = null;
      if (l && !r) chosen = l;
      else if (r && !l) chosen = r;
      else if (l && r) chosen = (r.updatedAt || 0) >= (l.updatedAt || 0) ? r : l;
      if (!chosen) return;
      const itemTs = Math.floor(finiteOr(chosen.updatedAt, 0));
      const delTs = tombstones.words[k] || 0;
      if (delTs > 0 && delTs >= itemTs) return;
      if (delTs > 0 && itemTs > delTs) delete tombstones.words[k];
      words[k] = chosen;
    });

    // 3. Merge articles & sentenceLogs (LWW by id + tombstones)
    function mergeCollectionById(localList, remoteList, bucket, cap) {
      const map = new Map();
      localList.concat(remoteList).forEach((item) => {
        if (!item || !item.id) return;
        const prev = map.get(item.id);
        if (!prev || (item.updatedAt || 0) >= (prev.updatedAt || 0)) {
          map.set(item.id, item);
        }
      });
      const kept = [];
      map.forEach((item, id) => {
        const itemTs = Math.floor(finiteOr(item.updatedAt || item.createdAt, 0));
        const delTs = tombstones[bucket][id] || 0;
        if (delTs > 0 && delTs >= itemTs) return;
        if (delTs > 0 && itemTs > delTs) delete tombstones[bucket][id];
        kept.push(item);
      });
      return kept.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, cap);
    }

    const articles = mergeCollectionById(local.articles, remote.articles, "articles", 40);
    const sentenceLogs = mergeCollectionById(local.sentenceLogs, remote.sentenceLogs, "sentenceLogs", 80);

    // 3b. Merge grammarProgress (LWW by id + tombstones)
    const grammarProgress = {};
    const gpKeys = new Set([
      ...Object.keys(local.grammarProgress || {}),
      ...Object.keys(remote.grammarProgress || {})
    ]);
    gpKeys.forEach((gid) => {
      if (!isSafeKey(gid)) return;
      const l = local.grammarProgress && Object.prototype.hasOwnProperty.call(local.grammarProgress, gid)
        ? local.grammarProgress[gid]
        : null;
      const r = remote.grammarProgress && Object.prototype.hasOwnProperty.call(remote.grammarProgress, gid)
        ? remote.grammarProgress[gid]
        : null;
      let chosen = null;
      if (l && !r) chosen = cloneState(l);
      else if (r && !l) chosen = cloneState(r);
      else if (l && r) {
        chosen = cloneState((r.updatedAt || 0) >= (l.updatedAt || 0) ? r : l);
      }
      if (!chosen) return;
      const itemTs = Math.floor(finiteOr(chosen.updatedAt || chosen.lastPracticedAt, 0));
      const delTs = tombstones.grammarProgress[gid] || 0;
      if (delTs > 0 && delTs >= itemTs) return;
      if (delTs > 0 && itemTs > delTs) delete tombstones.grammarProgress[gid];
      grammarProgress[gid] = chosen;
    });

    // 4. Merge profile scores (scoresUpdatedAt LWW)
    const profile = cloneState(local.profile);
    const lScoreTs = local.profile.scoresUpdatedAt || 0;
    const rScoreTs = remote.profile.scoresUpdatedAt || 0;
    if (rScoreTs > lScoreTs) {
      profile.vocabScore = remote.profile.vocabScore;
      profile.grammarScore = remote.profile.grammarScore;
      profile.outputScore = remote.profile.outputScore;
      profile.vocabStreak = remote.profile.vocabStreak;
      profile.vocabWrongStreak = remote.profile.vocabWrongStreak;
      profile.scoresUpdatedAt = rScoreTs;
    }

    // 5. Merge streak & today count (later date wins; equal date takes max)
    const lLast = String(local.profile.lastStudyDate || "");
    const rLast = String(remote.profile.lastStudyDate || "");
    if (rLast > lLast) {
      profile.lastStudyDate = rLast;
      profile.streakDays = remote.profile.streakDays;
    } else if (rLast === lLast) {
      profile.streakDays = Math.max(local.profile.streakDays || 0, remote.profile.streakDays || 0);
    }

    const lToday = String(local.profile.todayDate || "");
    const rToday = String(remote.profile.todayDate || "");
    if (rToday > lToday) {
      profile.todayDate = rToday;
      profile.todayLearnedCount = remote.profile.todayLearnedCount;
    } else if (rToday === lToday) {
      profile.todayLearnedCount = Math.max(
        local.profile.todayLearnedCount || 0,
        remote.profile.todayLearnedCount || 0
      );
    }
    profile.streakUpdatedAt = Math.max(local.profile.streakUpdatedAt || 0, remote.profile.streakUpdatedAt || 0);

    // 6. Merge weakTags (respect tombstones)
    const weakTags = {};
    const tagKeys = new Set([
      ...Object.keys(local.profile.weakTags || {}),
      ...Object.keys(remote.profile.weakTags || {})
    ]);
    tagKeys.forEach((tagKey) => {
      const lTag = local.profile.weakTags[tagKey];
      const rTag = remote.profile.weakTags[tagKey];
      let mergedTag = null;
      if (lTag && !rTag) {
        mergedTag = cloneState(lTag);
      } else if (rTag && !lTag) {
        mergedTag = cloneState(rTag);
      } else if (lTag && rTag) {
        const newer = (rTag.lastSeenAt || 0) >= (lTag.lastSeenAt || 0) ? rTag : lTag;
        const mergedEx = Array.from(new Set([...(lTag.examples || []), ...(rTag.examples || [])]));
        mergedTag = {
          label: newer.label || tagKey,
          count: Math.max(lTag.count || 0, rTag.count || 0),
          examples: mergedEx.slice(-5),
          lastSeenAt: Math.max(lTag.lastSeenAt || 0, rTag.lastSeenAt || 0)
        };
      }
      if (!mergedTag) return;
      const delTs = tombstones.weakTags[tagKey] || 0;
      if (delTs > 0 && delTs >= (mergedTag.lastSeenAt || 0)) return;
      if (delTs > 0 && (mergedTag.lastSeenAt || 0) > delTs) delete tombstones.weakTags[tagKey];
      weakTags[tagKey] = mergedTag;
    });
    profile.weakTags = weakTags;

    // 7. Merge memoryNotes (union, filter tombstones, keep last 8)
    const noteSet = new Set([
      ...(local.profile.memoryNotes || []),
      ...(remote.profile.memoryNotes || [])
    ]);
    profile.memoryNotes = Array.from(noteSet)
      .filter((note) => !(tombstones.memoryNotes[note] > 0))
      .slice(-8);

    // 8. Merge synced settings subset; always preserve device-local settings.sync
    const settings = cloneState(local.settings);
    const lSetTs = local.settings.updatedAt || 0;
    const rSetTs = remote.settings.updatedAt || 0;
    if (rSetTs > lSetTs) {
      SYNCED_SETTING_KEYS.forEach((k) => {
        settings[k] = remote.settings[k];
      });
      settings.updatedAt = rSetTs;
    } else if (rSetTs === lSetTs) {
      if (remote.settings.apiKey && !settings.apiKey) {
        settings.apiKey = remote.settings.apiKey;
      }
      if (remote.settings.visionApiKey && !settings.visionApiKey) {
        settings.visionApiKey = remote.settings.visionApiKey;
      }
    }
    settings.sync = cloneState(local.settings.sync);

    return {
      schemaVersion: 1,
      settings,
      profile,
      words,
      articles,
      sentenceLogs,
      grammarProgress,
      tombstones
    };
  }

  function buildCloudPayload() {
    const copy = cloneState(state);
    // Keep synced settings (including apiKey per user choice); strip device-local sync config
    copy.settings.sync = {
      provider: "none",
      workerUrl: "",
      syncToken: "",
      gistId: "",
      lastSyncAt: 0
    };
    return copy;
  }

  function resolveWorkerEndpoint(workerUrl) {
    let clean = String(workerUrl || "").trim().replace(/\/+$/, "");
    if (!clean) return "";
    if (!/^https?:\/\//i.test(clean)) {
      clean = "https://" + clean;
    }
    if (/\/state$/i.test(clean)) return clean;
    return clean + "/state";
  }

  function emitSyncEvent(detail) {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
      try {
        window.dispatchEvent(new CustomEvent("wordnote:synced", { detail }));
      } catch (_) {}
    }
  }

  async function persistState(opts) {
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
      console.warn("[WordNote] 本地持久化失败：IndexedDB 与 localStorage 均不可写，当前进度仅保存在本次会话。");
      if (!storageWarned && EL.App && typeof EL.App.toast === "function") {
        storageWarned = true;
        EL.App.toast("本地存储不可用，当前进度仅保留在本次页面会话中", "warn");
      }
    } else {
      storageWarned = false;
    }
    if (!(opts && opts.skipSync) && EL.Store && EL.Store.SyncAdapter) {
      EL.Store.SyncAdapter.schedulePush();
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
      cefr: String(input.cefr || ""),
      topic: String(input.topic || (existing && existing.topic) || "日常"),
      source: input.source === "photo" || input.source === "manual" || input.source === "ai"
        ? input.source
        : (existing && existing.source) || "ai",
      batchId: String(input.batchId !== undefined ? input.batchId : ((existing && existing.batchId) || "")),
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
      syncStatus.lastSyncAt = state.settings.sync.lastSyncAt || 0;
      await persistState({ skipSync: true });
      return state;
    },

    getState() {
      return state;
    },

    async save() {
      await persistState();
    },

    async updateSettings(partial) {
      const patch = partial || {};
      const touchesSynced = SYNCED_SETTING_KEYS.some((k) => k in patch);
      if (patch.sync) {
        const mergedSync = Object.assign({}, state.settings.sync, patch.sync);
        const rest = Object.assign({}, patch);
        delete rest.sync;
        state.settings = Object.assign({}, state.settings, rest, { sync: mergedSync });
      } else {
        state.settings = Object.assign({}, state.settings, patch);
      }
      if (touchesSynced) {
        state.settings.updatedAt = Date.now();
      }
      await persistState({ skipSync: !touchesSynced });
      return state.settings;
    },

    async upsertWord(wordObj, opts) {
      const options = opts || {};
      const k = normalizeWordKey(wordObj.key || wordObj.word);
      const isNew = !state.words[k];
      const rec = normalizeWordRecord(wordObj);
      if (!rec) return null;
      state.words[rec.key] = rec;
      if (state.tombstones && state.tombstones.words[rec.key] && rec.updatedAt > state.tombstones.words[rec.key]) {
        delete state.tombstones.words[rec.key];
      }

      const today = EL.todayStr();
      if (state.profile.todayDate !== today) {
        state.profile.todayDate = today;
        state.profile.todayLearnedCount = 0;
        state.profile.streakUpdatedAt = Date.now();
      }
      if (isNew && !options.silent) {
        state.profile.todayLearnedCount += 1;
        state.profile.streakUpdatedAt = Date.now();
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
        state.tombstones = state.tombstones || emptyTombstones();
        state.tombstones.words[k] = Date.now();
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
          sourceBatchId: "",
          partIndex: 1,
          partTotal: 1,
          missingWords: [],
          grammarPoints: [],
          date: EL.todayStr(),
          createdAt: Date.now(),
          updatedAt: Date.now()
        },
        article
      );
      if (!Array.isArray(item.missingWords)) item.missingWords = [];
      if (!Array.isArray(item.grammarPoints)) item.grammarPoints = [];
      state.articles.unshift(item);
      if (state.articles.length > 40) state.articles = state.articles.slice(0, 40);
      await persistState();
      return item;
    },

    async deleteArticle(id) {
      state.articles = state.articles.filter((a) => a.id !== id);
      if (id) {
        state.tombstones = state.tombstones || emptyTombstones();
        state.tombstones.articles[id] = Date.now();
      }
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
        state.profile.streakUpdatedAt = Date.now();
      }
      if (shouldSave !== false) {
        persistState();
      }
    },

    exportJSON(includeApiKey) {
      const copy = cloneState(state);
      if (copy.settings) {
        if (!includeApiKey) {
          copy.settings.apiKey = "";
          copy.settings.visionApiKey = "";
        }
        if (copy.settings.sync) {
          copy.settings.sync.syncToken = "";
          copy.settings.sync.workerUrl = "";
        }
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
        const oldVisionKey = state.settings.visionApiKey;
        const oldSync = cloneState(state.settings.sync);
        state = normalizeState(parsed);
        if (!state.settings.apiKey && oldKey) {
          state.settings.apiKey = oldKey;
        }
        if (!state.settings.visionApiKey && oldVisionKey) {
          state.settings.visionApiKey = oldVisionKey;
        }
        state.settings.sync = oldSync;
        await persistState({ skipSync: true });
        return { mode: "overwrite", wordCount: Object.keys(state.words).length };
      }

      // Unified merge engine (same rules as cloud WebDAV sync)
      state = mergeStates(state, parsed);
      await persistState({ skipSync: true });
      return { mode: "merge", wordCount: Object.keys(state.words).length };
    },

    async clearAll() {
      if (pushTimer) {
        clearTimeout(pushTimer);
        pushTimer = null;
      }
      state = defaultState();
      syncStatus.state = "idle";
      syncStatus.message = "";
      syncStatus.lastSyncAt = 0;
      syncStatus.lastError = "";
      await persistState({ skipSync: true });
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        try {
          window.dispatchEvent(new CustomEvent("wordnote:cleared"));
        } catch (_) {}
      }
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

    // Cloud sync adapter (v1.1.0): Jianguoyun WebDAV via Cloudflare Worker proxy
    SyncAdapter: {
      provider: "webdav-proxy",

      isConfigured(overrideSync) {
        const cfg = Object.assign({}, state.settings.sync, overrideSync || {});
        return cfg.provider === "webdav-proxy" && Boolean(cfg.workerUrl && cfg.syncToken);
      },

      getStatus() {
        return Object.assign({}, syncStatus);
      },

      async pull(overrideSync) {
        const cfg = Object.assign({}, state.settings.sync, overrideSync || {});
        const endpoint = resolveWorkerEndpoint(cfg.workerUrl);
        if (!endpoint || !cfg.syncToken) {
          throw new Error("请先填写同步代理地址与同步口令");
        }
        let res;
        try {
          res = await fetch(endpoint, {
            method: "GET",
            headers: { Authorization: `Bearer ${cfg.syncToken}` }
          });
        } catch (_) {
          throw new Error("无法连接同步代理，请检查代理地址与网络");
        }
        const raw = await res.text();
        let data = null;
        try {
          data = JSON.parse(raw);
        } catch (_) {}

        if (res.status === 404 && (!data || data.code === "REMOTE_EMPTY")) {
          return { empty: true, data: null };
        }
        if (res.status === 401 && data && (data.code === "INVALID_SYNC_TOKEN" || data.error === "Unauthorized")) {
          throw new Error("同步口令错误 (401)：请核对 Cloudflare Worker 的 SYNC_TOKEN");
        }
        if (!res.ok) {
          const msg = (data && data.error) || raw.slice(0, 160) || `HTTP ${res.status}`;
          const extra = data && data.detail ? `（${String(data.detail).slice(0, 120)}）` : "";
          throw new Error(`拉取失败 (${res.status})：${msg}${extra}`);
        }
        if (!data || typeof data !== "object" || !data.words || !data.profile) {
          throw new Error("云端数据格式异常，未找到有效的 words / profile");
        }
        return { empty: false, data };
      },

      async push(payload, overrideSync) {
        const cfg = Object.assign({}, state.settings.sync, overrideSync || {});
        const endpoint = resolveWorkerEndpoint(cfg.workerUrl);
        if (!endpoint || !cfg.syncToken) {
          throw new Error("请先填写同步代理地址与同步口令");
        }
        const body = payload || buildCloudPayload();
        let res;
        try {
          res = await fetch(endpoint, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              Authorization: `Bearer ${cfg.syncToken}`
            },
            body: JSON.stringify(body)
          });
        } catch (_) {
          throw new Error("无法连接同步代理，请检查代理地址与网络");
        }
        const raw = await res.text();
        let data = null;
        try {
          data = JSON.parse(raw);
        } catch (_) {}

        if (res.status === 401 && data && (data.code === "INVALID_SYNC_TOKEN" || data.error === "Unauthorized")) {
          throw new Error("同步口令错误 (401)：请核对 Cloudflare Worker 的 SYNC_TOKEN");
        }
        if (!res.ok) {
          const msg = (data && data.error) || raw.slice(0, 160) || `HTTP ${res.status}`;
          const extra = data && data.detail ? `（${String(data.detail).slice(0, 120)}）` : "";
          throw new Error(`上传失败 (${res.status})：${msg}${extra}`);
        }
        return { ok: true, updatedAt: (data && data.updatedAt) || Date.now() };
      },

      async testConnection(overrideSync) {
        const started = Date.now();
        const res = await this.pull(overrideSync);
        return { ok: true, remoteEmpty: res.empty, latencyMs: Date.now() - started };
      },

      async syncNow(opts) {
        const options = opts || {};
        if (!this.isConfigured()) {
          throw new Error("尚未启用或配置云同步");
        }
        if (syncInFlight) {
          syncPending = true;
          return { skipped: true };
        }
        syncInFlight = true;
        syncStatus.state = "syncing";
        syncStatus.message = "同步中...";
        syncStatus.lastError = "";
        emitSyncEvent({ status: "syncing", reason: options.reason || "manual" });

        try {
          const pulled = await this.pull();
          let remoteInitialized = false;
          if (!pulled.empty && pulled.data) {
            state = mergeStates(state, pulled.data);
            await persistState({ skipSync: true });
          } else {
            remoteInitialized = true;
          }
          await this.push(buildCloudPayload());
          const now = Date.now();
          state.settings.sync.lastSyncAt = now;
          await persistState({ skipSync: true });

          syncStatus.state = "ok";
          syncStatus.message = "已同步";
          syncStatus.lastSyncAt = now;
          syncStatus.lastError = "";
          const result = {
            ok: true,
            lastSyncAt: now,
            wordCount: Object.keys(state.words).length,
            remoteInitialized,
            reason: options.reason || "manual"
          };
          emitSyncEvent(Object.assign({ status: "ok" }, result));
          return result;
        } catch (err) {
          syncStatus.state = "error";
          syncStatus.lastError = err.message || "同步失败";
          syncStatus.message = syncStatus.lastError;
          emitSyncEvent({ status: "error", error: syncStatus.lastError, reason: options.reason || "manual" });
          throw err;
        } finally {
          syncInFlight = false;
          if (syncPending) {
            syncPending = false;
            this.schedulePush();
          }
        }
      },

      schedulePush() {
        if (!this.isConfigured()) return;
        if (pushTimer) clearTimeout(pushTimer);
        pushTimer = setTimeout(() => {
          pushTimer = null;
          if (!this.isConfigured()) return;
          this.syncNow({ reason: "auto" }).catch((err) => {
            if (EL.App && typeof EL.App.toast === "function") {
              EL.App.toast(`自动同步失败：${err.message}`, "danger");
            }
          });
        }, 2500);
      }
    }
  };
})(window);
