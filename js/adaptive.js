(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const CEFR_BANDS = [
    { min: 0, max: 18, level: "A1", label: "A1 入门", desc: "基础高频日常词汇与简单短句" },
    { min: 19, max: 36, level: "A2", label: "A2 初级", desc: "常见生活情景交流与基础搭配" },
    { min: 37, max: 55, level: "B1", label: "B1 进阶", desc: "职场与生活流畅沟通，掌握常见从句" },
    { min: 56, max: 74, level: "B2", label: "B2 中高级", desc: "准确表达观点、细致语境辨析与地道习语" },
    { min: 75, max: 90, level: "C1", label: "C1 高级", desc: "复杂议题、精准修辞与近义词微妙差异" },
    { min: 91, max: 100, level: "C2", label: "C2 精通", desc: "接近母语者的自然地道表达" }
  ];

  const CEFR_RANK = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 };
  const BAND_DAMP = { A1: 1.0, A2: 0.85, B1: 0.65, B2: 0.45, C1: 0.3, C2: 0.2 };

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function parseFiniteNumber(val) {
    if (val === null || val === undefined || val === "" || typeof val === "boolean") return NaN;
    const n = Number(val);
    return Number.isFinite(n) ? n : NaN;
  }

  // Explicit numeric default: a legitimate 0 must never be treated as "missing".
  function finiteOr(val, fallback) {
    const n = parseFiniteNumber(val);
    return Number.isFinite(n) ? n : fallback;
  }

  EL.Adaptive = {
    scoreToCEFR(score) {
      const s = clamp(finiteOr(score, 0), 0, 100);
      // Continuous boundaries: a band owns [min, nextBand.min), so decimals such as 36.5 stay in A2.
      let band = CEFR_BANDS[CEFR_BANDS.length - 1];
      let upper = 100;
      for (let i = 0; i < CEFR_BANDS.length - 1; i++) {
        if (s < CEFR_BANDS[i + 1].min) {
          band = CEFR_BANDS[i];
          upper = CEFR_BANDS[i + 1].min;
          break;
        }
      }
      const span = Math.max(1, upper - band.min);
      const progressInBand = Math.round(((s - band.min) / span) * 100);
      return {
        level: band.level,
        label: band.label,
        desc: band.desc,
        score: round1(s),
        progressInBand: clamp(progressInBand, 0, 100)
      };
    },

    cefrToSeedScore(level) {
      const map = { A1: 10, A2: 28, B1: 46, B2: 65, C1: 82, C2: 94 };
      return map[String(level || "A2").toUpperCase()] || 28;
    },

    /**
     * outcome: "easy" | "good" | "hard" | "again"
     */
    async recordVocabResult(wordKey, outcome, opts) {
      const options = opts || {};
      const state = EL.Store.getState();
      const profile = state.profile;
      const word = EL.Store.getWord(wordKey);
      const today = EL.todayStr();

      const qualityMap = { easy: 5, good: 4, hard: 3, again: 1 };
      const q = qualityMap[outcome] || 3;

      // 1. Dynamic Vocab Difficulty Score (v1.2.1 anti-inflation rules)
      const oldScore = finiteOr(profile.vocabScore, 28);
      const userBand = this.scoreToCEFR(oldScore).level;
      const userRank = CEFR_RANK[userBand];
      const wordStatusBefore = word ? word.status : null;
      const wordCefrRaw = word && typeof word.cefr === "string" ? word.cefr.trim().toUpperCase() : "";
      const hasWordRank = Object.prototype.hasOwnProperty.call(CEFR_RANK, wordCefrRaw);
      const wordRank = hasWordRank ? CEFR_RANK[wordCefrRaw] : null;

      let baseDelta = 0;
      if (outcome === "easy" || outcome === "good") {
        profile.vocabStreak = (profile.vocabStreak || 0) + 1;
        profile.vocabWrongStreak = 0;
        baseDelta = outcome === "easy" ? 0.7 : 0.5;
        if (profile.vocabStreak >= 5) baseDelta += 0.1;
      } else if (outcome === "hard") {
        profile.vocabStreak = 0;
        profile.vocabWrongStreak = 0;
        baseDelta = 0.1;
      } else {
        profile.vocabStreak = 0;
        profile.vocabWrongStreak = (profile.vocabWrongStreak || 0) + 1;
        baseDelta = profile.vocabWrongStreak >= 3 ? -1.1 : -0.8;
      }

      let diffMult = 1.0;
      if (outcome !== "again") {
        if (!hasWordRank) {
          diffMult = 0.5;
        } else {
          const gap = wordRank - userRank;
          if (gap <= -2) diffMult = 0.1;
          else if (gap === -1) diffMult = 0.35;
          else if (gap === 0) diffMult = 0.7;
          else if (gap === 1) diffMult = 1.0;
          else diffMult = 1.2;
        }
      } else {
        if (!hasWordRank) {
          diffMult = 1.0;
        } else {
          const gap = wordRank - userRank;
          if (gap <= -1) diffMult = 1.2;
          else if (gap === 0) diffMult = 1.0;
          else diffMult = 0.5;
        }
      }

      let delta = 0;
      if (baseDelta > 0) {
        const bandDamp = Object.prototype.hasOwnProperty.call(BAND_DAMP, userBand) ? BAND_DAMP[userBand] : 0.5;
        const practiceMult = options.isFreePractice === true ? 0.25 : 1.0;
        const masteredMult = wordStatusBefore === "mastered" ? 0.2 : 1.0;
        delta = round1(baseDelta * diffMult * bandDamp * practiceMult * masteredMult);
      } else {
        delta = round1(baseDelta * diffMult);
      }

      profile.vocabScore = round1(clamp(oldScore + delta, 0, 100));
      profile.scoresUpdatedAt = Date.now();

      // 2. SM-2 Spaced Repetition
      let nextReviewText = "明天";
      if (word) {
        const srs = Object.assign({ reps: 0, interval: 0, ease: 2.5, nextReviewAt: Date.now() }, word.srs);
        const stats = Object.assign(
          { correct: 0, wrong: 0, dictationWrong: 0, usedInSentence: 0, lastWrongDate: "" },
          word.stats
        );

        if (q < 3) {
          srs.reps = 0;
          srs.interval = 0;
          srs.ease = Math.max(1.3, round1(srs.ease - 0.2));
          srs.nextReviewAt = Date.now() + 10 * 60 * 1000; // 10 minutes later
          nextReviewText = "10分钟后再巩固";
          stats.wrong += 1;
          stats.lastWrongDate = today;
          if (options.isDictation) {
            stats.dictationWrong += 1;
            const example = options.typed ? `${options.typed} -> ${word.word}` : word.word;
            this.addWeakTag("spelling", "单词拼写细节", example, true);
          }
          if (word.status === "mastered") word.status = "learning";
        } else {
          if (srs.reps === 0) srs.interval = 1;
          else if (srs.reps === 1) srs.interval = 3;
          else srs.interval = Math.max(1, Math.round(srs.interval * srs.ease));

          if (outcome === "easy" && srs.reps >= 1) {
            srs.interval = Math.round(srs.interval * 1.3);
          }
          srs.reps += 1;
          srs.ease = clamp(round1(srs.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))), 1.3, 3.0);
          srs.nextReviewAt = Date.now() + srs.interval * 24 * 60 * 60 * 1000;
          nextReviewText = srs.interval === 1 ? "1天后复习" : `${srs.interval}天后复习`;
          stats.correct += 1;
          if (srs.reps >= 4 && srs.interval >= 14) {
            word.status = "mastered";
          }
        }

        word.srs = srs;
        word.stats = stats;
        word.updatedAt = Date.now();
      }

      EL.Store.recordStudyActivity(false);
      await EL.Store.save();

      return {
        scoreDelta: round1(profile.vocabScore - oldScore),
        newScore: profile.vocabScore,
        cefr: this.scoreToCEFR(profile.vocabScore),
        nextReviewText
      };
    },

    async recordSentenceResult(feedback, targetWords) {
      const state = EL.Store.getState();
      const profile = state.profile;
      const rawScore = feedback ? parseFiniteNumber(feedback.score) : NaN;
      if (!Number.isFinite(rawScore)) {
        throw new Error("批改结果缺少有效的 score 数值");
      }
      const score = clamp(rawScore, 0, 100);

      const rawDelta = (score - 65) * 0.08;
      const delta = round1(clamp(rawDelta, -3, 3));
      const oldScore = finiteOr(profile.outputScore, 25);
      profile.outputScore = round1(clamp(oldScore + delta, 0, 100));
      profile.scoresUpdatedAt = Date.now();

      // Record corrections into weakTags
      const corrections = Array.isArray(feedback && feedback.corrections) ? feedback.corrections : [];
      corrections.forEach((c) => {
        if (!c) return;
        const tagKey = String(c.tag || "expression_accuracy")
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, "_");
        const tagLabel = String(c.tagLabel || c.tag || "表达与语法细节").trim();
        const ex = c.original && c.fixed ? `${c.original} -> ${c.fixed}` : c.reason || "";
        this.addWeakTag(tagKey, tagLabel, ex, true);
      });

      // Store concise memoryNote (max 8, deduplicated)
      if (feedback && feedback.memoryNote) {
        this.addMemoryNote(feedback.memoryNote, true);
      }

      // Boost mastery for verified used target words
      const used = Array.isArray(feedback && feedback.usedTargetWords) ? feedback.usedTargetWords : [];
      const targetSet = new Set((targetWords || []).map((w) => String(w).trim().toLowerCase()));
      const verifiedUsed = [];

      used.forEach((term) => {
        const key = String(term || "").trim().toLowerCase();
        if (!key) return;
        const word = EL.Store.getWord(key);
        if (word && (targetSet.size === 0 || targetSet.has(key))) {
          word.stats = word.stats || { correct: 0, wrong: 0, dictationWrong: 0, usedInSentence: 0 };
          word.stats.usedInSentence = (word.stats.usedInSentence || 0) + 1;
          word.srs = word.srs || { reps: 0, interval: 1, ease: 2.5, nextReviewAt: Date.now() };
          word.srs.ease = Math.min(3.0, round1((word.srs.ease || 2.5) + 0.08));
          word.updatedAt = Date.now();
          verifiedUsed.push(word.word);
        }
      });

      if (verifiedUsed.length > 0 && score >= 60) {
        profile.vocabScore = round1(clamp(finiteOr(profile.vocabScore, 28) + 0.5, 0, 100));
        profile.scoresUpdatedAt = Date.now();
      }

      EL.Store.recordStudyActivity(false);
      await EL.Store.save();

      return {
        scoreDelta: round1(profile.outputScore - oldScore),
        newScore: profile.outputScore,
        cefr: this.scoreToCEFR(profile.outputScore),
        verifiedUsed
      };
    },

    async recordGrammarResult(grammarId, isCorrect, meta) {
      const id = String(grammarId || "").trim();
      if (!id) throw new Error("缺少语法点标识");
      const m = meta && typeof meta === "object" ? meta : {};
      const state = EL.Store.getState();
      const profile = state.profile;
      state.grammarProgress = state.grammarProgress || {};

      const now = Date.now();
      const oldScore = finiteOr(profile.grammarScore, 28);
      const userBand = this.scoreToCEFR(oldScore).level;
      const bandDamp = Object.prototype.hasOwnProperty.call(BAND_DAMP, userBand) ? BAND_DAMP[userBand] : 0.5;
      const rawDelta = isCorrect ? round1(1.2 * bandDamp) : -0.9;
      profile.grammarScore = round1(clamp(oldScore + rawDelta, 0, 100));
      profile.scoresUpdatedAt = now;

      const existing = state.grammarProgress[id] || {
        id,
        title: String(m.title || id).trim().slice(0, 80),
        formula: String(m.formula || "").trim().slice(0, 120),
        source: m.source === "article" ? "article" : "map",
        status: "learning",
        reps: 0,
        correct: 0,
        wrong: 0,
        lastPracticedAt: 0,
        updatedAt: 0
      };
      if (m.title) existing.title = String(m.title).trim().slice(0, 80);
      if (m.formula) existing.formula = String(m.formula).trim().slice(0, 120);
      existing.reps = (existing.reps || 0) + 1;
      if (isCorrect) {
        existing.correct = (existing.correct || 0) + 1;
        if (existing.correct >= 3 && existing.correct >= (existing.wrong || 0) * 2) {
          existing.status = "mastered";
        }
      } else {
        existing.wrong = (existing.wrong || 0) + 1;
        existing.status = "learning";
        const tagKey = "grammar_" + id.toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 32);
        this.addWeakTag(tagKey, existing.title || "语法细节", m.example || existing.formula || "", true);
      }
      existing.lastPracticedAt = now;
      existing.updatedAt = now;
      state.grammarProgress[id] = existing;
      if (state.tombstones && state.tombstones.grammarProgress && state.tombstones.grammarProgress[id] && now > state.tombstones.grammarProgress[id]) {
        delete state.tombstones.grammarProgress[id];
      }

      EL.Store.recordStudyActivity(false);
      await EL.Store.save();

      return {
        scoreDelta: round1(profile.grammarScore - oldScore),
        newScore: profile.grammarScore,
        cefr: this.scoreToCEFR(profile.grammarScore),
        progress: existing
      };
    },

    addWeakTag(key, label, example, skipSave) {
      const k = String(key || "").trim();
      if (!k) return;
      const profile = EL.Store.getState().profile;
      const existing = profile.weakTags[k] || {
        label: label || k,
        count: 0,
        examples: [],
        lastSeenAt: 0
      };
      existing.label = label || existing.label || k;
      existing.count = (existing.count || 0) + 1;
      existing.lastSeenAt = Date.now();
      if (example) {
        const cleanEx = String(example).trim().slice(0, 100);
        if (cleanEx && !existing.examples.includes(cleanEx)) {
          existing.examples.push(cleanEx);
          if (existing.examples.length > 5) existing.examples = existing.examples.slice(-5);
        }
      }
      profile.weakTags[k] = existing;
      const tb = EL.Store.getState().tombstones;
      if (tb && tb.weakTags && tb.weakTags[k] && existing.lastSeenAt > tb.weakTags[k]) {
        delete tb.weakTags[k];
      }
      if (!skipSave) EL.Store.save();
    },

    async removeWeakTag(key) {
      const state = EL.Store.getState();
      const profile = state.profile;
      if (profile.weakTags[key]) {
        delete profile.weakTags[key];
        if (state.tombstones && state.tombstones.weakTags) {
          state.tombstones.weakTags[key] = Date.now();
        }
        await EL.Store.save();
      }
    },

    addMemoryNote(note, skipSave) {
      const clean = String(note || "").trim().slice(0, 120);
      if (!clean) return;
      const state = EL.Store.getState();
      const notes = state.profile.memoryNotes;
      const idx = notes.indexOf(clean);
      if (idx !== -1) notes.splice(idx, 1);
      notes.push(clean);
      if (notes.length > 8) notes.splice(0, notes.length - 8);
      if (state.tombstones && state.tombstones.memoryNotes && state.tombstones.memoryNotes[clean]) {
        delete state.tombstones.memoryNotes[clean];
      }
      if (!skipSave) EL.Store.save();
    },

    async removeMemoryNote(index) {
      const state = EL.Store.getState();
      const notes = state.profile.memoryNotes;
      if (index >= 0 && index < notes.length) {
        const [removed] = notes.splice(index, 1);
        if (removed && state.tombstones && state.tombstones.memoryNotes) {
          state.tombstones.memoryNotes[removed] = Date.now();
        }
        await EL.Store.save();
      }
    },

    getTopWeakTags(limit) {
      const max = limit || 5;
      const weakTags = EL.Store.getState().profile.weakTags || {};
      return Object.entries(weakTags)
        .map(([key, val]) => Object.assign({ key }, val))
        .sort((a, b) => (b.count || 0) - (a.count || 0) || (b.lastSeenAt || 0) - (a.lastSeenAt || 0))
        .slice(0, max);
    },

    /**
     * Character-level LCS spelling diff (case-insensitive match, safely escaped HTML)
     */
    computeSpellingDiff(typed, expected) {
      const a = String(typed || "").trim();
      const b = String(expected || "").trim();
      const al = a.toLowerCase();
      const bl = b.toLowerCase();

      if (al === bl && b.length > 0) {
        return {
          exact: true,
          similarity: 1,
          html: `<span class="diff-ok">${EL.escapeHtml(b)}</span>`
        };
      }

      const n = a.length;
      const m = b.length;
      const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
          if (al[i] === bl[j]) dp[i][j] = 1 + dp[i + 1][j + 1];
          else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }

      let i = 0;
      let j = 0;
      const parts = [];
      let matched = 0;

      while (i < n || j < m) {
        if (i < n && j < m && al[i] === bl[j]) {
          parts.push(`<span class="diff-ok">${EL.escapeHtml(b[j])}</span>`);
          matched++;
          i++;
          j++;
        } else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) {
          parts.push(`<span class="diff-ins" title="漏写或应为">${EL.escapeHtml(b[j])}</span>`);
          j++;
        } else if (i < n) {
          parts.push(`<span class="diff-del" title="多余或错写">${EL.escapeHtml(a[i])}</span>`);
          i++;
        }
      }

      const maxLen = Math.max(n, m, 1);
      return {
        exact: false,
        similarity: round1(matched / maxLen),
        html: parts.join("")
      };
    },

    /**
     * Builds a compact <200 token summary of the learner's ability & weak points.
     */
    buildLearnerContext(opts) {
      const options = opts || {};
      const state = EL.Store.getState();
      const profile = state.profile;
      const vocabCefr = this.scoreToCEFR(profile.vocabScore);
      const gramCefr = this.scoreToCEFR(profile.grammarScore);
      const outCefr = this.scoreToCEFR(profile.outputScore);
      const topWeak = this.getTopWeakTags(5)
        .map((t) => `${t.label}(${t.count})`)
        .join(", ");
      const notes = (profile.memoryNotes || []).slice(-5).join("; ");

      const lines = [
        `Learner Profile -> Vocab CEFR: ${vocabCefr.level} (${vocabCefr.score}/100), Grammar CEFR: ${gramCefr.level} (${gramCefr.score}/100), Output CEFR: ${outCefr.level} (${outCefr.score}/100).`,
        `Preferred Accent: ${state.settings.accent === "en-GB" ? "British English (UK)" : "American English (US)"}.`
      ];
      if (topWeak) lines.push(`Frequent Weak Points: ${topWeak}.`);
      if (notes) lines.push(`Tutor Memory Notes: ${notes}.`);

      if (options.includeExcludeWords) {
        const known = EL.Store.getAllWords()
          .slice(0, 80)
          .map((w) => w.word)
          .join(", ");
        if (known) lines.push(`Exclude already known/learning words: ${known}.`);
      }

      return lines.join("\n");
    }
  };
})(window);
