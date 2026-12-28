(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  let sessionId = 0;
  let currentAudio = null;
  let speakingFlag = false;
  let cachedVoices = [];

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
    return String(lang || "").replace(/_/g, "-").toLowerCase();
  }

  function pickVoice(accent) {
    const voices = refreshVoices();
    if (!voices.length) return null;
    const target = normalizeLang(accent || "en-US");
    const isUK = target.includes("gb") || target.includes("uk");
    const exactCode = isUK ? "en-gb" : "en-us";

    const scoreVoice = (v) => {
      const l = normalizeLang(v.lang);
      const name = String(v.name || "").toLowerCase();
      let s = 0;
      if (l === exactCode) s += 100;
      else if (l.startsWith(exactCode)) s += 90;
      else if (isUK && (l.includes("gb") || name.includes("british") || name.includes("uk"))) s += 70;
      else if (!isUK && (l.includes("us") || name.includes("american") || name.includes("us"))) s += 70;
      else if (l.startsWith("en")) s += 20;
      else return -1;

      if (name.includes("natural") || name.includes("neural")) s += 30;
      if (name.includes("google") || name.includes("microsoft") || name.includes("samantha") || name.includes("daniel")) {
        s += 15;
      }
      return s;
    };

    let best = null;
    let bestScore = -1;
    for (const v of voices) {
      const sc = scoreVoice(v);
      if (sc > bestScore) {
        bestScore = sc;
        best = v;
      }
    }
    return best;
  }

  function splitIntoChunks(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const rawSentences = clean.split(/(?<=[.!?])\s+/);
    const chunks = [];
    for (const s of rawSentences) {
      if (s.length <= 180) {
        chunks.push(s);
      } else {
        const words = s.split(" ");
        let buf = "";
        for (const w of words) {
          if ((buf + " " + w).trim().length > 170) {
            if (buf) chunks.push(buf.trim());
            buf = w;
          } else {
            buf = (buf + " " + w).trim();
          }
        }
        if (buf) chunks.push(buf.trim());
      }
    }
    return chunks;
  }

  function speakTTSChunks(text, accent, rate, sid, onEnd) {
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

    const voice = pickVoice(accent);
    const langTag = accent === "en-GB" ? "en-GB" : "en-US";
    let index = 0;

    const next = () => {
      if (sid !== sessionId) return;
      if (index >= chunks.length) {
        speakingFlag = false;
        if (typeof onEnd === "function") onEnd(true);
        return;
      }
      const utter = new SpeechSynthesisUtterance(chunks[index++]);
      utter.lang = langTag;
      if (voice) utter.voice = voice;
      utter.rate = Math.max(0.6, Math.min(1.5, Number(rate) || 1.0));
      utter.onend = () => next();
      utter.onerror = () => {
        if (sid !== sessionId) return;
        speakingFlag = false;
        if (typeof onEnd === "function") onEnd(false);
      };
      try {
        window.speechSynthesis.speak(utter);
      } catch (_) {
        speakingFlag = false;
        if (typeof onEnd === "function") onEnd(false);
      }
    };

    try {
      window.speechSynthesis.cancel();
    } catch (_) {}
    speakingFlag = true;
    next();
    return true;
  }

  EL.Speech = {
    stop() {
      sessionId += 1;
      speakingFlag = false;
      if (currentAudio) {
        try {
          currentAudio.pause();
          currentAudio.src = "";
        } catch (_) {}
        currentAudio = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch (_) {}
      }
    },

    isSpeaking() {
      return speakingFlag;
    },

    speakWord(word, accentOverride, onEnd) {
      const clean = String(word || "").trim();
      if (!clean) return;

      this.stop();
      const sid = sessionId;
      const settings = getSettings();
      const accent = accentOverride || settings.accent || "en-US";
      const rate = Number(settings.speechRate) || 1.0;

      // Multi-word phrases (>= 2 words) go directly to TTS for smoother, non-stalling cadence
      if (clean.split(/\s+/).length >= 2 || typeof Audio === "undefined") {
        speakTTSChunks(clean, accent, rate, sid, onEnd);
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
        speakTTSChunks(clean, accent, rate, sid, onEnd);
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
      this.stop();
      const sid = sessionId;
      const settings = getSettings();
      const accent = accentOverride || settings.accent || "en-US";
      const rate = Number(settings.speechRate) || 1.0;
      speakTTSChunks(clean, accent, rate, sid, onEnd);
    },

    getVoiceDiagnostics() {
      const voices = refreshVoices();
      const us = pickVoice("en-US");
      const gb = pickVoice("en-GB");
      return {
        supported: typeof window !== "undefined" && "speechSynthesis" in window,
        totalVoices: voices.length,
        usVoice: us ? `${us.name} (${us.lang})` : "未检测到独立美音包（单词仍可用真人词典音频）",
        gbVoice: gb ? `${gb.name} (${gb.lang})` : "未检测到独立英音包（单词仍可用真人词典音频）"
      };
    }
  };
})(window);
