(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  // Novelty / robotic / singing voices shipped on iOS/macOS under en-US that garble normal English reading
  const NOVELTY_VOICE_RE = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|hysterical|deranged|junior|ralph|fred|bruce|agnes|princess|kathy|vicki|victoria|novelty)\b/i;
  const PREFERRED_EN_NAME_RE = /\b(samantha|daniel|serena|alex|ava|allison|karen|moira|tessa|aria|jenny|guy|libby|sonia|ryan|zira|david|mark|george|hazel|susan|emma|brian|amy|joanna|matthew)\b/i;

  let sessionId = 0;
  let currentAudio = null;
  let activeUtterance = null;
  let startDelayTimer = null;
  let watchdogTimer = null;
  let speakingFlag = false;
  let cachedVoices = [];
  let warnedNoEnVoice = false;

  function clearSpeechTimers() {
    if (startDelayTimer) {
      clearTimeout(startDelayTimer);
      startDelayTimer = null;
    }
    if (watchdogTimer) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  }

  function refreshVoices() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length) cachedVoices = list;
      } catch (_) {}
    }
    return cachedVoices;
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    refreshVoices();
    if (typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
  }

  function getSettings() {
    return (EL.Store && EL.Store.getState().settings) || { accent: "en-US", speechRate: 1.0 };
  }

  function normalizeLang(lang) {
    return String(lang || "").replace(/_/g, "-").toLowerCase().trim();
  }

  function isEnglishLang(lang) {
    return /^en(?:-|$)/.test(normalizeLang(lang));
  }

  function scoreEnglishVoice(v, isUK, exactCode, excludeNames) {
    if (!v) return -1;
    const l = normalizeLang(v.lang);
    // Hard gate 1: NEVER select non-English voices (blocks es-US, ru-RU "Russian", uk-UA "Ukrainian", zh-CN, etc.)
    if (!isEnglishLang(l)) return -1;

    const name = String(v.name || "").toLowerCase();
    // Hard gate 2: Block Apple novelty / alien / singing voices that garble English text
    if (NOVELTY_VOICE_RE.test(name)) return -1;

    if (excludeNames && excludeNames.has(v.name)) return -1;

    let s = 0;
    if (l === exactCode) s += 100;
    else if (l.startsWith(exactCode + "-")) s += 95;
    else if (isUK && (l === "en-uk" || /\b(british|uk|united kingdom|great britain)\b/.test(name))) s += 80;
    else if (!isUK && /\b(american|united states|u\.s\.)\b/.test(name)) s += 80;
    else if (/^en-(au|ca|ie|nz)\b/.test(l)) s += 45;
    else s += 25;

    // Reliability weighting: local OS voices start instantly and never stall on blocked remote TTS servers.
    // On Edge without local English voices, Microsoft Online Natural voices remain accessible and high quality.
    if (v.localService === true) {
      s += 40;
    } else if (name.includes("microsoft") && (name.includes("natural") || name.includes("neural"))) {
      s += 30;
    } else if (name.includes("google")) {
      s += 5;
    }

    if (PREFERRED_EN_NAME_RE.test(name)) s += 15;
    if (/\b(natural|neural|enhanced|premium)\b/.test(name)) s += 10;
    if (/\b(espeak|compact)\b/.test(name)) s -= 10;

    return s;
  }

  function pickVoice(accent, excludeNames) {
    const voices = refreshVoices();
    if (!voices.length) return null;
    const target = normalizeLang(accent || "en-US");
    const isUK = target.includes("gb") || target.includes("uk");
    const exactCode = isUK ? "en-gb" : "en-us";

    let best = null;
    let bestScore = -1;
    for (const v of voices) {
      const sc = scoreEnglishVoice(v, isUK, exactCode, excludeNames);
      if (sc > bestScore) {
        bestScore = sc;
        best = v;
      }
    }
    return best;
  }

  function sanitizeForSpeech(text) {
    return String(text || "")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u2014\u2013]/g, ", ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function splitIntoChunks(text) {
    const clean = sanitizeForSpeech(text);
    if (!clean) return [];
    // Keep chunks <= 120 chars to stay well below Chromium's ~15s online-TTS stall cutoff
    const rawSentences = clean.split(/(?<=[.!?])\s+/);
    const chunks = [];
    const pushPiece = (piece) => {
      const trimmed = piece.trim();
      if (!trimmed) return;
      if (trimmed.length <= 120) {
        chunks.push(trimmed);
        return;
      }
      // First split long sentences on clause punctuation (, ; :)
      const clauses = trimmed.split(/(?<=[,;:])\s+/);
      let buf = "";
      for (const cl of clauses) {
        if (cl.length > 120) {
          if (buf) {
            chunks.push(buf.trim());
            buf = "";
          }
          const words = cl.split(" ");
          let wbuf = "";
          for (const w of words) {
            if ((wbuf + " " + w).trim().length > 115) {
              if (wbuf) chunks.push(wbuf.trim());
              wbuf = w;
            } else {
              wbuf = (wbuf + " " + w).trim();
            }
          }
          if (wbuf) chunks.push(wbuf.trim());
        } else if ((buf + " " + cl).trim().length > 120) {
          if (buf) chunks.push(buf.trim());
          buf = cl;
        } else {
          buf = (buf + " " + cl).trim();
        }
      }
      if (buf) chunks.push(buf.trim());
    };

    for (const s of rawSentences) {
      pushPiece(s);
    }
    return chunks;
  }

  function notifySpeechToast(msg, level) {
    if (EL.App && typeof EL.App.toast === "function") {
      EL.App.toast(msg, level || "warn");
    }
  }

  function speakTTSChunks(text, accent, rate, sid, onEnd, opts) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      speakingFlag = false;
      if (typeof onEnd === "function") onEnd(false);
      return false;
    }

    const chunks = splitIntoChunks(text);
    if (!chunks.length) {
      speakingFlag = false;
      if (typeof onEnd === "function") onEnd(false);
      return false;
    }

    const ss = window.speechSynthesis;
    const langTag = accent === "en-GB" ? "en-GB" : "en-US";
    const safeRate = Math.max(0.6, Math.min(1.5, Number(rate) || 1.0));
    const failedVoiceNames = new Set();
    let retryCount = 0;
    let activeVoice = pickVoice(accent, failedVoiceNames);
    const allVoices = refreshVoices();

    if (allVoices.length > 0 && !activeVoice && !warnedNoEnVoice) {
      warnedNoEnVoice = true;
      notifySpeechToast("未检测到系统英文语音包，建议在系统设置添加英语语音或使用 Edge 浏览器", "warn");
    }

    let index = 0;

    const finish = (ok, errReason) => {
      if (sid !== sessionId) return;
      clearSpeechTimers();
      activeUtterance = null;
      speakingFlag = false;
      if (!ok && errReason) {
        notifySpeechToast(errReason, "warn");
      }
      if (typeof onEnd === "function") onEnd(ok);
    };

    const speakChunkAt = (chunkIdx) => {
      if (sid !== sessionId) return;
      if (chunkIdx >= chunks.length) {
        finish(true);
        return;
      }

      const chunkText = chunks[chunkIdx];
      const utter = new SpeechSynthesisUtterance(chunkText);
      // Pin utterance at module scope so Chromium/WebKit GC cannot drop onend/onerror mid-speech
      activeUtterance = utter;
      utter.lang = (activeVoice && isEnglishLang(activeVoice.lang)) ? activeVoice.lang : langTag;
      if (activeVoice) utter.voice = activeVoice;
      utter.rate = safeRate;

      let settled = false;
      let started = false;

      const retryWithFallbackVoice = () => {
        if (sid !== sessionId || retryCount >= 2) return false;
        if (activeVoice && activeVoice.name) {
          failedVoiceNames.add(activeVoice.name);
        }
        const altVoice = pickVoice(accent, failedVoiceNames);
        if (!altVoice) return false;
        retryCount += 1;
        activeVoice = altVoice;
        try {
          ss.cancel();
        } catch (_) {}
        startDelayTimer = setTimeout(() => {
          startDelayTimer = null;
          speakChunkAt(chunkIdx);
        }, 60);
        if (startDelayTimer && typeof startDelayTimer.unref === "function") startDelayTimer.unref();
        return true;
      };

      const armMaxDurationWatchdog = () => {
        if (watchdogTimer) clearTimeout(watchdogTimer);
        const maxMs = Math.max(12000, Math.round((chunkText.length * 180) / safeRate));
        watchdogTimer = setTimeout(() => {
          if (sid !== sessionId || settled) return;
          settled = true;
          watchdogTimer = null;
          activeUtterance = null;
          // If browser dropped onend silently, cleanly advance instead of deadlocking UI
          try {
            ss.cancel();
          } catch (_) {}
          startDelayTimer = setTimeout(() => {
            startDelayTimer = null;
            speakChunkAt(chunkIdx + 1);
          }, 50);
        }, maxMs);
      };

      utter.onstart = () => {
        if (sid !== sessionId || settled) return;
        started = true;
        armMaxDurationWatchdog();
      };

      utter.onend = () => {
        if (sid !== sessionId || settled) return;
        settled = true;
        clearSpeechTimers();
        activeUtterance = null;
        index = chunkIdx + 1;
        speakChunkAt(index);
      };

      utter.onerror = (ev) => {
        if (sid !== sessionId || settled) return;
        settled = true;
        clearSpeechTimers();
        activeUtterance = null;
        const code = ev && ev.error ? String(ev.error) : "";
        if (retryWithFallbackVoice(code)) return;
        const showMsg = code && code !== "canceled" && code !== "interrupted"
          ? `浏览器朗读失败（${code}），可切换口音或在「设置 → 发音设置」查看系统语音`
          : "";
        finish(false, showMsg);
      };

      try {
        if (ss.paused && typeof ss.resume === "function") {
          ss.resume();
        }
        ss.speak(utter);

        // Start watchdog: detect silent/hung remote TTS (e.g. blocked Google voice) and recover cleanly
        watchdogTimer = setTimeout(() => {
          if (sid !== sessionId || settled || started) return;
          if (ss.speaking) {
            // Some browsers omit onstart while actually speaking; switch to max-duration watchdog
            started = true;
            armMaxDurationWatchdog();
            return;
          }
          settled = true;
          watchdogTimer = null;
          activeUtterance = null;
          if (retryWithFallbackVoice("timeout")) return;
          try {
            ss.cancel();
          } catch (_) {}
          finish(false, "浏览器语音朗读无响应，请检查系统英文语音包或网络后重试");
        }, 3200);
        if (watchdogTimer && typeof watchdogTimer.unref === "function") watchdogTimer.unref();
      } catch (_) {
        settled = true;
        finish(false, "当前浏览器暂不支持语音朗读");
      }
    };

    speakingFlag = true;
    const afterCancel = Boolean(opts && opts.afterCancel);
    if (afterCancel) {
      // Wait briefly after cancelling an active native TTS session so Chrome/Edge/Safari never swallow the next speak()
      startDelayTimer = setTimeout(() => {
        startDelayTimer = null;
        speakChunkAt(0);
      }, 60);
    } else {
      speakChunkAt(0);
    }
    return true;
  }

  function stopInternal() {
    sessionId += 1;
    speakingFlag = false;
    clearSpeechTimers();
    activeUtterance = null;
    if (currentAudio) {
      try {
        currentAudio.pause();
        currentAudio.src = "";
      } catch (_) {}
      currentAudio = null;
    }
    let wasTtsBusy = false;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        const ss = window.speechSynthesis;
        wasTtsBusy = Boolean(ss.speaking || ss.pending);
        ss.cancel();
      } catch (_) {}
    }
    return wasTtsBusy;
  }

  EL.Speech = {
    stop() {
      stopInternal();
    },

    isSpeaking() {
      return speakingFlag;
    },

    speakWord(word, accentOverride, onEnd) {
      const clean = String(word || "").trim();
      if (!clean) return;

      const wasTtsBusy = stopInternal();
      const sid = sessionId;
      const settings = getSettings();
      const accent = accentOverride || settings.accent || "en-US";
      const rate = Number(settings.speechRate) || 1.0;

      // Multi-word phrases (>= 2 words) go directly to TTS for smoother, non-stalling cadence
      if (clean.split(/\s+/).length >= 2 || typeof Audio === "undefined") {
        speakTTSChunks(clean, accent, rate, sid, onEnd, { afterCancel: wasTtsBusy });
        return;
      }

      const typeCode = accent === "en-GB" ? 1 : 2; // 1=UK, 2=US
      const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=${typeCode}`;

      let settled = false;
      let timer = null;

      const fallbackToTTS = () => {
        if (settled || sid !== sessionId) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (currentAudio) {
          try {
            currentAudio.pause();
          } catch (_) {}
          currentAudio = null;
        }
        speakTTSChunks(clean, accent, rate, sid, onEnd, { afterCancel: false });
      };

      try {
        const audio = new Audio(url);
        audio.playbackRate = Math.max(0.7, Math.min(1.25, rate));
        currentAudio = audio;
        speakingFlag = true;

        timer = setTimeout(() => {
          // If dictionary audio hasn't started playing within 1.5s, fall back seamlessly
          if (!settled && audio.readyState < 2) {
            fallbackToTTS();
          }
        }, 1500);

        audio.onplaying = () => {
          if (timer) clearTimeout(timer);
        };

        audio.onended = () => {
          if (settled || sid !== sessionId) return;
          settled = true;
          if (timer) clearTimeout(timer);
          speakingFlag = false;
          currentAudio = null;
          if (typeof onEnd === "function") onEnd(true);
        };

        audio.onerror = fallbackToTTS;

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(fallbackToTTS);
        }
      } catch (_) {
        fallbackToTTS();
      }
    },

    speakText(text, accentOverride, onEnd) {
      const clean = String(text || "").trim();
      if (!clean) return;
      const wasTtsBusy = stopInternal();
      const sid = sessionId;
      const settings = getSettings();
      const accent = accentOverride || settings.accent || "en-US";
      const rate = Number(settings.speechRate) || 1.0;
      speakTTSChunks(clean, accent, rate, sid, onEnd, { afterCancel: wasTtsBusy });
    },

    getVoiceDiagnostics() {
      const voices = refreshVoices();
      const us = pickVoice("en-US");
      const gb = pickVoice("en-GB");
      const formatVoice = (v) =>
        v ? `${v.name} (${v.lang}${v.localService ? " · 本地" : " · 在线"})` : "未检测到英文语音包（单词仍可用真人词典音频）";
      return {
        supported: typeof window !== "undefined" && "speechSynthesis" in window,
        totalVoices: voices.length,
        usVoice: formatVoice(us),
        gbVoice: formatVoice(gb)
      };
    }
  };
})(window);
