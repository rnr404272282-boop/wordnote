(function (global) {
  "use strict";

  const EL = (global.EL = global.EL || {});

  const API_PRESETS = [
    {
      id: "openai",
      name: "OpenAI 官方",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      note: "官方标准接口"
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      note: "支持浏览器直连"
    },
    {
      id: "siliconflow",
      name: "硅基流动 SiliconFlow",
      baseUrl: "https://api.siliconflow.cn/v1",
      model: "Qwen/Qwen2.5-7B-Instruct",
      note: "国内直连，含免费额度"
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "openai/gpt-4o-mini",
      note: "多模型聚合"
    },
    {
      id: "gemini",
      name: "Gemini (OpenAI 兼容)",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
      note: "Google OpenAI 兼容接口"
    },
    {
      id: "ollama",
      name: "本地 Ollama",
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      note: "本机运行，Key 可填 ollama"
    }
  ];

  const VISION_PRESETS = [
    {
      id: "zhipu-vision",
      name: "智谱 GLM-4V-Flash（免费）",
      baseUrl: "https://open.bigmodel.cn/api/paas/v4",
      model: "glm-4v-flash",
      note: "长期免费，国内直连"
    },
    {
      id: "openrouter-free",
      name: "OpenRouter Free（免费）",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "openrouter/free",
      note: "自动路由可用免费视觉模型"
    },
    {
      id: "gemini-vision",
      name: "Gemini Flash（免费层）",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-3.5-flash-lite",
      note: "需海外网络，以控制台模型为准"
    },
    {
      id: "deepseek-vision",
      name: "DeepSeek Flash（现有 Key）",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-flash",
      note: "复用现有 Key，按量计费非免费"
    }
  ];

  function resolveVisionConfig() {
    const s = EL.Store.getState().settings || {};
    const mainBase = String(s.apiBaseUrl || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
    const visBase = String(s.visionBaseUrl || "").trim().replace(/\/+$/, "");
    const visModel = String(s.visionModel || "").trim();
    const visKey = String(s.visionApiKey || "").trim();
    const sameHost = !visBase || visBase.toLowerCase() === mainBase.toLowerCase();
    return {
      apiBaseUrl: visBase || mainBase,
      model: visModel || String(s.model || "gpt-4o-mini").trim(),
      // Never leak main apiKey to a different vision host if visionApiKey was left blank.
      apiKey: visKey || (sameHost ? String(s.apiKey || "").trim() : "")
    };
  }

  function resolveEndpoint(baseUrl) {
    const clean = String(baseUrl || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
    if (!clean) return "https://api.openai.com/v1/chat/completions";
    if (/\/chat\/completions$/i.test(clean)) return clean;
    return clean + "/chat/completions";
  }

  function stripTrailingCommas(jsonText) {
    return jsonText.replace(/,\s*([}\]])/g, "$1");
  }

  function extractBalancedJSON(text) {
    const startObj = text.indexOf("{");
    const startArr = text.indexOf("[");
    let start = -1;
    let openCh = "{";
    let closeCh = "}";

    if (startObj !== -1 && (startArr === -1 || startObj < startArr)) {
      start = startObj;
      openCh = "{";
      closeCh = "}";
    } else if (startArr !== -1) {
      start = startArr;
      openCh = "[";
      closeCh = "]";
    }
    if (start === -1) return null;

    let depth = 0;
    let inString = false;
    let escape = false;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === openCh) depth++;
      else if (ch === closeCh) {
        depth--;
        if (depth === 0) {
          return text.slice(start, i + 1);
        }
      }
    }
    return null;
  }

  function extractJSON(rawText) {
    let text = String(rawText || "").trim();
    if (!text) throw new Error("模型返回了空内容");

    // Strip reasoning model <think>...</think> blocks
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

    // Try fenced ```json ... ``` or ``` ... ```
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch && fenceMatch[1]) {
      const candidate = fenceMatch[1].trim();
      try {
        return JSON.parse(stripTrailingCommas(candidate));
      } catch (_) {}
    }

    // Direct parse
    try {
      return JSON.parse(stripTrailingCommas(text));
    } catch (_) {}

    // Balanced object/array extraction
    const balanced = extractBalancedJSON(text);
    if (balanced) {
      return JSON.parse(stripTrailingCommas(balanced));
    }

    throw new Error("无法从模型回复中解析有效 JSON");
  }

  function getArticleLengthSpec(wordCount) {
    const n = Math.max(1, Number(wordCount) || 1);
    if (n <= 6) return { minWords: 60, maxWords: 110, minSentences: 6, maxSentences: 8 };
    if (n <= 10) return { minWords: 90, maxWords: 140, minSentences: 6, maxSentences: 9 };
    if (n <= 15) return { minWords: 120, maxWords: 180, minSentences: 8, maxSentences: 12 };
    if (n <= 20) return { minWords: 150, maxWords: 230, minSentences: 10, maxSentences: 15 };
    return { minWords: 200, maxWords: 300, minSentences: 12, maxSentences: 18 };
  }

  function isRetryableLLMError(err) {
    if (!err) return false;
    if (err.code === "CONFIG_MISSING" || err.code === "VISION_UNSUPPORTED") return false;
    if (typeof err.httpStatus === "number") {
      return err.httpStatus >= 500 && err.httpStatus <= 599;
    }
    return err.code === "CORS_OR_NETWORK" || err.code === "TIMEOUT";
  }

  function sleepMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function rawChatCompletionOnce({ baseUrl, apiKey, model, messages, temperature, maxTokens, timeoutMs, isVision }) {
    const endpoint = resolveEndpoint(baseUrl);
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(endpoint);
    if (!apiKey && !isLocal) {
      const err = new Error(
        isVision
          ? "尚未配置识图 API Key，请在「设置 → 识图模型」填写，或改用「贴词录入」。"
          : "尚未配置 API Key，请先在「设置」中填写。"
      );
      err.code = "CONFIG_MISSING";
      throw err;
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), timeoutMs || 45000)
      : null;

    let res;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey || "ollama"}`
        },
        body: JSON.stringify({
          model: model || "gpt-4o-mini",
          messages,
          temperature: typeof temperature === "number" ? temperature : 0.7,
          max_tokens: maxTokens || 1400
        }),
        signal: controller ? controller.signal : undefined
      });
    } catch (networkErr) {
      if (timer) clearTimeout(timer);
      if (networkErr && networkErr.name === "AbortError") {
        const err = new Error("请求超时，请检查网络或尝试换一个响应更快的模型。");
        err.code = "TIMEOUT";
        throw err;
      }
      const err = new Error("网络请求失败或被浏览器 CORS 跨域策略拦截，请确认接口支持浏览器直连或更换中转地址。");
      err.code = "CORS_OR_NETWORK";
      throw err;
    }
    if (timer) clearTimeout(timer);

    let data = null;
    const rawBody = await res.text();
    try {
      data = JSON.parse(rawBody);
    } catch (_) {}

    if (!res.ok) {
      const apiMsg = (data && data.error && (data.error.message || data.error)) || rawBody.slice(0, 180);
      if (
        isVision &&
        (res.status === 400 || res.status === 415 || res.status === 422) &&
        /image|vision|multimodal|content|array|unsupported|media|modal/i.test(String(apiMsg))
      ) {
        const err = new Error(
          `当前识图模型不支持图片输入 (${res.status})，请在「设置 → 识图模型」切换免费视觉模型（如智谱 glm-4v-flash），或先使用「贴词录入」。`
        );
        err.code = "VISION_UNSUPPORTED";
        err.httpStatus = res.status;
        throw err;
      }
      if (res.status === 401 || res.status === 403) {
        const err = new Error(`鉴权失败 (${res.status})：API Key 无效或权限不足。${apiMsg}`);
        err.httpStatus = res.status;
        throw err;
      }
      if (res.status === 404) {
        const err = new Error(`接口或模型不存在 (404)：请检查 Base URL 与模型名称。${apiMsg}`);
        err.httpStatus = res.status;
        throw err;
      }
      if (res.status === 429) {
        const err = new Error(`触发限流或额度不足 (429)：请稍后重试。${apiMsg}`);
        err.httpStatus = res.status;
        throw err;
      }
      const err = new Error(`API 错误 (${res.status})：${apiMsg}`);
      err.httpStatus = res.status;
      throw err;
    }

    const content =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content;
    if (!content) {
      throw new Error("API 返回结构异常，未找到 choices[0].message.content");
    }
    return content;
  }

  async function rawChatCompletion(params) {
    const maxRetries = params && params.noRetry ? 0 : 1;
    let attempt = 0;
    while (true) {
      try {
        return await rawChatCompletionOnce(params);
      } catch (err) {
        if (attempt < maxRetries && isRetryableLLMError(err)) {
          attempt += 1;
          await sleepMs(450);
          continue;
        }
        throw err;
      }
    }
  }

  async function chatJSON({ systemPrompt, userPrompt, temperature, maxTokens, overrideConfig, noRepair }) {
    const settings = Object.assign({}, EL.Store.getState().settings, overrideConfig || {});
    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ];

    const firstRaw = await rawChatCompletion({
      baseUrl: settings.apiBaseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages,
      temperature,
      maxTokens
    });

    try {
      return extractJSON(firstRaw);
    } catch (parseErr) {
      if (noRepair) throw parseErr;
      // One compact repair call before failing
      const repairRaw = await rawChatCompletion({
        baseUrl: settings.apiBaseUrl,
        apiKey: settings.apiKey,
        model: settings.model,
        messages: [
          {
            role: "system",
            content: "You are a strict JSON formatter. Output ONLY valid JSON without markdown or commentary."
          },
          {
            role: "user",
            content: `Fix this output into strictly valid JSON matching its intended structure:\n\n${firstRaw.slice(0, 3500)}`
          }
        ],
        temperature: 0.1,
        maxTokens: maxTokens || 1400
      });
      return extractJSON(repairRaw);
    }
  }

  EL.LLM = {
    API_PRESETS,
    VISION_PRESETS,
    resolveEndpoint,
    extractJSON,
    chatJSON,

    async testConnection(overrideConfig) {
      const started = Date.now();
      const parsed = await chatJSON({
        overrideConfig,
        noRepair: true,
        systemPrompt: "Return ONLY valid JSON: {\"ok\":true,\"reply\":\"ready\"}",
        userPrompt: "ping",
        temperature: 0,
        maxTokens: 40
      });
      return {
        ok: Boolean(parsed && (parsed.ok || parsed.reply)),
        latencyMs: Date.now() - started,
        model: (overrideConfig && overrideConfig.model) || EL.Store.getState().settings.model
      };
    },

    async generateWords({ topic, count, extraExcludeWords }) {
      const learnerCtx = EL.Adaptive.buildLearnerContext({ includeExcludeWords: true });
      const n = Math.max(2, Math.min(15, Number(count) || 10));
      const cleanTopic = String(topic || "综合日常与职场高频表达").trim();
      const extraExclude = Array.isArray(extraExcludeWords)
        ? extraExcludeWords.map((w) => String(w || "").trim()).filter(Boolean).slice(0, 80)
        : [];

      const systemPrompt = [
        "You select practical everyday English vocabulary for a Chinese learner.",
        "Return ONLY valid JSON matching this schema:",
        '{"words":[{"word":"string","ukIpa":"/ipa/","usIpa":"/ipa/","pos":"v./n./adj./adv.","meaning":"简洁准确中文释义","collocations":["collocation 1","collocation 2"],"example":"Natural everyday English sentence.","exampleZh":"自然中文口语翻译","tip":"直白的记忆提示(中文)","cefr":"A2|B1|B2|C1"}]}',
        "Rules: pick useful words slightly above the learner's level (i+1), avoid excluded words, keep tips concrete and under 25 Chinese characters without textbook fluff."
      ].join("\n");

      const userPromptLines = [
        learnerCtx,
        `Scope: ${cleanTopic}`,
        `Generate ${n} practical English words.`
      ];
      if (extraExclude.length) {
        userPromptLines.push(`Also exclude words already queued in this session: ${extraExclude.join(", ")}.`);
      }

      const maxTokens = Math.min(3200, Math.max(1600, n * 240));
      const res = await chatJSON({ systemPrompt, userPrompt: userPromptLines.join("\n"), temperature: 0.7, maxTokens });
      if (!res || !Array.isArray(res.words) || !res.words.length) {
        throw new Error("模型未返回有效的单词列表");
      }
      const validWords = res.words.filter(
        (item) =>
          item &&
          typeof item === "object" &&
          typeof item.word === "string" &&
          item.word.trim().length > 0 &&
          typeof item.meaning === "string" &&
          item.meaning.trim().length > 0
      );
      if (!validWords.length) {
        throw new Error("模型返回的单词条目缺少有效的 word / meaning 字段");
      }
      return validWords;
    },

    async extractWordsFromImage({ imageDataUrl, scanMode, existingWords }) {
      const url = String(imageDataUrl || "").trim();
      if (!/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(url)) {
        throw new Error("图片数据格式无效，请重新拍照或选择图片");
      }
      const visCfg = resolveVisionConfig();
      const modeRule =
        scanMode === "marked"
          ? "ONLY extract English words or short phrases that are visibly circled, underlined, boxed, or highlighted by the user."
          : "Extract ALL practical English vocabulary words or short phrases visible in the image (skip page numbers, standalone articles/pronouns/basic prepositions like the, a, is, in, of, and noise).";
      const existingList = Array.isArray(existingWords)
        ? existingWords.map((w) => String(w || "").trim()).filter(Boolean).slice(0, 80)
        : [];

      const systemPrompt = [
        "You transcribe English vocabulary from photos (textbooks, handwritten notes, printed word lists, screenshots).",
        "Scan systematically top-to-bottom, column-by-column so you do not skip lines.",
        "Return ONLY valid JSON matching this schema:",
        '{"totalVisible":12,"words":[{"word":"exact text as written","pos":"v./n./adj./adv.","meaning":"简洁中文释义(若图上无中文则按常见义补全)","certainty":"high|low","locationHint":"第3行"}],"unreadable":[{"rawGuess":"p...n","locationHint":"第7行右侧","reason":"字迹模糊或反光"}]}',
        "Rules:",
        "- Transcribe spelling EXACTLY as shown in the image (even if the user misspelled it on paper). Do NOT silently fix misspellings; mark uncertain letters with certainty:\"low\".",
        "- Do not invent words not present in the image.",
        "- If a vocabulary entry is blurry, crossed out, cropped, or illegible, put it into `unreadable` with `locationHint`, `rawGuess` (if partly readable), and concise Chinese `reason` instead of silently skipping it.",
        "- `totalVisible` is your best integer count of all target vocabulary entries in the image (including unreadable ones).",
        "- Keep at most 40 unique entries in `words`."
      ].join("\n");

      const userText = [
        modeRule,
        existingList.length ? `Note: these words are already in the learner's wordbook (still include if clearly targeted, do not duplicate): ${existingList.join(", ")}` : ""
      ]
        .filter(Boolean)
        .join("\n");

      const raw = await rawChatCompletion({
        baseUrl: visCfg.apiBaseUrl,
        apiKey: visCfg.apiKey,
        model: visCfg.model,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              { type: "image_url", image_url: { url } }
            ]
          }
        ],
        temperature: 0.15,
        maxTokens: 2400,
        timeoutMs: 60000,
        isVision: true
      });

      const parsed = extractJSON(raw);
      if (!parsed || !Array.isArray(parsed.words)) {
        throw new Error("识图模型未返回有效的单词列表");
      }
      const seen = new Set();
      const cleaned = [];
      for (let i = 0; i < parsed.words.length; i += 1) {
        const item = parsed.words[i];
        const word = item && typeof item.word === "string" ? item.word.trim() : "";
        if (!word || word.length > 64) continue;
        const key = word.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        cleaned.push({
          word,
          pos: item && typeof item.pos === "string" ? item.pos.trim() : "",
          meaning: item && typeof item.meaning === "string" ? item.meaning.trim() : "",
          certainty: item && item.certainty === "low" ? "low" : "high",
          locationHint: item && typeof item.locationHint === "string" ? item.locationHint.trim().slice(0, 24) : ""
        });
      }

      const unreadable = [];
      if (Array.isArray(parsed.unreadable)) {
        for (let i = 0; i < parsed.unreadable.length && unreadable.length < 20; i += 1) {
          const u = parsed.unreadable[i];
          if (!u || typeof u !== "object") continue;
          const rawGuess = typeof u.rawGuess === "string" ? u.rawGuess.trim().slice(0, 48) : "";
          const locationHint = typeof u.locationHint === "string" ? u.locationHint.trim().slice(0, 24) : "";
          const reason = typeof u.reason === "string" ? u.reason.trim().slice(0, 48) : "";
          if (!rawGuess && !locationHint && !reason) continue;
          unreadable.push({
            rawGuess,
            locationHint: locationHint || `未识别处 ${unreadable.length + 1}`,
            reason: reason || "字迹模糊，请对照原图确认"
          });
        }
      }

      const tvRaw =
        parsed.totalVisible !== null &&
        parsed.totalVisible !== undefined &&
        parsed.totalVisible !== "" &&
        typeof parsed.totalVisible !== "boolean"
          ? Number(parsed.totalVisible)
          : NaN;
      const totalVisible = Number.isFinite(tvRaw) && tvRaw >= 0 ? Math.round(tvRaw) : null;

      if (!cleaned.length && !unreadable.length) {
        throw new Error("未从图片中识别到英文单词，请确保文字清晰后重拍，或改用「贴词录入」。");
      }
      const truncated = cleaned.length > 40;
      return {
        words: cleaned.slice(0, 40),
        truncated,
        totalVisible,
        unreadable
      };
    },

    async auditWords({ words }) {
      const list = Array.isArray(words) ? words : [];
      const cleanList = list
        .map((w) => {
          if (typeof w === "string") return { word: w.trim(), pos: "", meaning: "" };
          return {
            word: w && typeof w.word === "string" ? w.word.trim() : "",
            pos: w && typeof w.pos === "string" ? w.pos.trim() : "",
            meaning: w && typeof w.meaning === "string" ? w.meaning.trim() : ""
          };
        })
        .filter((w) => w.word.length > 0)
        .slice(0, 40);
      if (!cleanList.length) {
        throw new Error("缺少需要核对的单词列表");
      }

      const systemPrompt = [
        "You are a careful English spelling and vocabulary proofreader for a Chinese learner.",
        "Check every numbered entry for spelling mistakes, handwritten copying errors, OCR confusion (rn/m, l/1/I, cl/d), non-words, or mismatch between the English word and the learner's Chinese meaning.",
        "Return ONLY valid JSON matching this schema:",
        '{"items":[{"index":1,"word":"exact input word","status":"ok|typo|meaning_mismatch|uncertain","suggestedWord":"","suggestedMeaning":"","reason":""}]}',
        "Rules:",
        "- Keep `index` matching the input line number. Output an item for EVERY input entry.",
        "- Valid US or UK spellings (e.g. color/colour, organize/organise, program/programme) MUST be marked `ok`.",
        "- `typo`: misspelled word, handwritten typo, or OCR error (e.g. recieve -> receive, definately -> definitely, l1brary -> library). Fill `suggestedWord` with the correct word and concise Chinese `reason` (<=25 chars).",
        "- `meaning_mismatch`: valid English word that clearly conflicts with the given Chinese meaning (e.g. desert + 甜点 -> suggestedWord:\"dessert\", suggestedMeaning:\"甜点\"; or clarify + 桌子 -> suggestedMeaning:\"澄清，解释清楚\").",
        "- `uncertain`: nonsense string, ambiguous OCR fragment, rare abbreviation, or unsure spelling. Explain briefly in Chinese `reason`.",
        "- If status is `ok`, leave `suggestedWord`, `suggestedMeaning`, and `reason` as empty strings."
      ].join("\n");

      const promptLines = cleanList.map((w, idx) => {
        const meta = [w.pos, w.meaning].filter(Boolean).join(" ");
        return meta ? `${idx + 1}. ${w.word} | ${meta}` : `${idx + 1}. ${w.word}`;
      });
      const userPrompt = ["Proofread these vocabulary entries:", ...promptLines].join("\n");
      const maxTokens = Math.min(2400, Math.max(600, cleanList.length * 75));

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.1, maxTokens });
      if (!res || !Array.isArray(res.items) || !res.items.length) {
        throw new Error("拼写核对结果缺少有效的 items 数组");
      }

      const VALID_STATUSES = new Set(["ok", "typo", "meaning_mismatch", "uncertain"]);
      const byIndex = new Map();
      const byWord = new Map();
      res.items.forEach((rawItem) => {
        if (!rawItem || typeof rawItem !== "object") return;
        const idxNum = Number(rawItem.index);
        if (Number.isInteger(idxNum) && idxNum >= 1 && idxNum <= cleanList.length && !byIndex.has(idxNum - 1)) {
          byIndex.set(idxNum - 1, rawItem);
        }
        const rw = typeof rawItem.word === "string" ? rawItem.word.trim().toLowerCase() : "";
        if (rw && !byWord.has(rw)) byWord.set(rw, rawItem);
      });

      const normalized = cleanList.map((input, idx) => {
        const hit = byIndex.get(idx) || byWord.get(input.word.toLowerCase());
        if (!hit) {
          return {
            word: input.word,
            status: "uncertain",
            suggestedWord: "",
            suggestedMeaning: "",
            reason: "核对结果未覆盖该词，请手动确认"
          };
        }
        let status = typeof hit.status === "string" ? hit.status.trim() : "";
        if (!VALID_STATUSES.has(status)) {
          status = "uncertain";
        }
        let suggestedWord = typeof hit.suggestedWord === "string" ? hit.suggestedWord.trim() : "";
        let suggestedMeaning = typeof hit.suggestedMeaning === "string" ? hit.suggestedMeaning.trim() : "";
        let reason = typeof hit.reason === "string" ? hit.reason.trim().slice(0, 80) : "";

        // Clear redundant suggestion equal to current input.
        if (suggestedWord && suggestedWord.toLowerCase() === input.word.toLowerCase()) {
          suggestedWord = "";
        }
        if (suggestedMeaning && input.meaning && suggestedMeaning === input.meaning) {
          suggestedMeaning = "";
        }
        if (status === "ok") {
          suggestedWord = "";
          suggestedMeaning = "";
          reason = "";
        } else if (status === "typo" && !suggestedWord && !reason) {
          status = "uncertain";
          reason = "模型标记异常但未给出建议词，请人工确认";
        } else if (status === "meaning_mismatch" && !suggestedWord && !suggestedMeaning && !reason) {
          status = "uncertain";
          reason = "释义可能不匹配，请人工确认";
        } else if (!reason) {
          reason =
            status === "typo"
              ? "疑似拼写有误"
              : status === "meaning_mismatch"
                ? "单词与释义可能不匹配"
                : "请对照原词人工确认";
        }

        return {
          word: input.word,
          status,
          suggestedWord,
          suggestedMeaning,
          reason
        };
      });

      return { items: normalized };
    },

    async enrichWords({ words }) {
      const list = Array.isArray(words) ? words : [];
      const cleanList = list
        .map((w) => {
          if (typeof w === "string") return { word: w.trim(), pos: "", meaning: "" };
          return {
            word: w && typeof w.word === "string" ? w.word.trim() : "",
            pos: w && typeof w.pos === "string" ? w.pos.trim() : "",
            meaning: w && typeof w.meaning === "string" ? w.meaning.trim() : ""
          };
        })
        .filter((w) => w.word.length > 0)
        .slice(0, 15);
      if (!cleanList.length) {
        throw new Error("缺少需要补全的单词列表");
      }

      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const systemPrompt = [
        "You fill concise English learning card details for the exact words given by the user.",
        "Return ONLY valid JSON matching this schema:",
        '{"words":[{"word":"exact input word","ukIpa":"/ipa/","usIpa":"/ipa/","pos":"v./n./adj./adv.","meaning":"简洁准确中文释义","collocations":["collocation 1","collocation 2"],"example":"Natural everyday English sentence.","exampleZh":"自然中文口语翻译","tip":"直白的记忆提示(中文,<=25字)","cefr":"A1|A2|B1|B2|C1|C2"}]}',
        "Rules: keep every input word unchanged; assign an honest CEFR level based on real usage frequency."
      ].join("\n");

      const promptLines = cleanList.map((w) =>
        w.meaning ? `- ${w.word} (${w.pos || ""} ${w.meaning})` : `- ${w.word}`
      );
      const userPrompt = [
        learnerCtx,
        "Fill learning card details for these words:",
        ...promptLines
      ].join("\n");

      const maxTokens = Math.min(3200, Math.max(1200, cleanList.length * 240));
      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.4, maxTokens });
      if (!res || !Array.isArray(res.words) || !res.words.length) {
        throw new Error("模型未返回有效的单词补全详情");
      }
      const valid = res.words.filter(
        (item) =>
          item &&
          typeof item === "object" &&
          typeof item.word === "string" &&
          item.word.trim().length > 0 &&
          typeof item.meaning === "string" &&
          item.meaning.trim().length > 0
      );
      if (!valid.length) {
        throw new Error("单词补全结果缺少有效的 word / meaning 字段");
      }
      return valid;
    },

    async lookupTermInContext({ term, contextSentence }) {
      const cleanTerm = String(term || "").trim().slice(0, 80);
      if (!cleanTerm || !/[a-zA-Z]/.test(cleanTerm)) {
        throw new Error("缺少有效的查询单词或短语");
      }
      const cleanCtx = String(contextSentence || "").replace(/\s+/g, " ").trim().slice(0, 320);
      const isPhrase = cleanTerm.includes(" ");

      const systemPrompt = [
        "You explain an English word or phrase in context for a Chinese learner.",
        "Return ONLY valid JSON matching this schema:",
        '{"word":"base/dictionary form (or exact phrase if multi-word)","ukIpa":"/ipa/","usIpa":"/ipa/","pos":"v./n./adj./adv./phrase","meaning":"简洁常用中文释义","contextMeaning":"在当前原句中的准确中文含义","collocations":["常用搭配 1","常用搭配 2"],"example":"Natural everyday English sentence.","exampleZh":"自然中文口语翻译","tip":"直白的用法或记忆提示(中文,<=25字)","cefr":"A1|A2|B1|B2|C1|C2"}',
        "Rules:",
        "- Keep explanations concise and practical without textbook fluff.",
        "- If input is a phrase, explain the meaning of the whole phrase (literal vs idiomatic nuance if relevant) and set `pos` to \"phrase\" or its grammatical role.",
        "- For `contextMeaning`, give the exact sense used inside the provided sentence (if no sentence is given, repeat the main concise meaning).",
        "- Assign an honest CEFR level based on real usage frequency."
      ].join("\n");

      const userPrompt = [
        `Target ${isPhrase ? "phrase" : "word"}: "${cleanTerm}"`,
        cleanCtx ? `Context sentence: "${cleanCtx}"` : ""
      ].filter(Boolean).join("\n");

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.2, maxTokens: 650 });
      if (!res || typeof res !== "object" || typeof res.meaning !== "string" || !res.meaning.trim()) {
        throw new Error("查词结果缺少有效的 meaning 字段");
      }
      const validCefr = new Set(["A1", "A2", "B1", "B2", "C1", "C2"]);
      const rawCefr = typeof res.cefr === "string" ? res.cefr.trim().toUpperCase() : "";
      return {
        word: typeof res.word === "string" && res.word.trim() ? res.word.trim() : cleanTerm,
        ukIpa: typeof res.ukIpa === "string" ? res.ukIpa.trim() : "",
        usIpa: typeof res.usIpa === "string" ? res.usIpa.trim() : "",
        pos: typeof res.pos === "string" ? res.pos.trim() : (isPhrase ? "phrase" : ""),
        meaning: res.meaning.trim(),
        contextMeaning: typeof res.contextMeaning === "string" ? res.contextMeaning.trim() : "",
        collocations: Array.isArray(res.collocations)
          ? res.collocations.slice(0, 4).map((c) => String(c || "").trim()).filter(Boolean)
          : [],
        example: typeof res.example === "string" ? res.example.trim() : "",
        exampleZh: typeof res.exampleZh === "string" ? res.exampleZh.trim() : "",
        tip: typeof res.tip === "string" ? res.tip.trim() : "",
        cefr: validCefr.has(rawCefr) ? rawCefr : ""
      };
    },

    async generateContextQuiz({ wordObj }) {
      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const systemPrompt = [
        "You create a fresh contextual multiple-choice fill-in-the-blank quiz for an English word.",
        "Return ONLY valid JSON:",
        '{"sentenceWithBlank":"Sentence with _____ replacing the target word.","options":["optA","optB","optC","optD"],"answer":"exact target word or form","explanationZh":"一句话中文解析"}'
      ].join("\n");

      const userPrompt = [
        learnerCtx,
        `Target word: "${wordObj.word}" (${wordObj.pos}, meaning: ${wordObj.meaning}).`,
        "Write a brand new realistic sentence (different from any textbook cliché) with 4 plausible options."
      ].join("\n");

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.7, maxTokens: 450 });
      const isText = (v) => typeof v === "string" && v.trim().length > 0;
      if (
        !res ||
        !isText(res.sentenceWithBlank) ||
        !Array.isArray(res.options) ||
        res.options.length < 2 ||
        res.options.some((o) => !isText(o)) ||
        !isText(res.answer)
      ) {
        throw new Error("AI 出题结果缺少 sentenceWithBlank / options / answer 字段");
      }
      return res;
    },

    async planArticleGroups({ words }) {
      const list = Array.isArray(words) ? words : [];
      const allowedMap = new Map();
      const ordered = [];
      list.forEach((item) => {
        const w = typeof item === "string" ? item.trim() : (item && typeof item.word === "string" ? item.word.trim() : "");
        const meaning = item && typeof item === "object" && typeof item.meaning === "string" ? item.meaning.trim() : "";
        if (!w) return;
        const k = w.toLowerCase();
        if (allowedMap.has(k)) return;
        allowedMap.set(k, w);
        ordered.push({ word: w, meaning });
      });
      if (!ordered.length) {
        throw new Error("缺少需要分篇的单词列表");
      }
      if (ordered.length <= 2) {
        return {
          groups: [{ themeZh: "核心表达", words: ordered.map((x) => x.word) }],
          uncoveredAttached: 0
        };
      }

      const systemPrompt = [
        "You group English vocabulary words into 1 to 3 natural mini-story scenes for a Chinese learner.",
        "Return ONLY valid JSON matching this schema:",
        '{"groups":[{"themeZh":"简短中文主题(<=10字)","words":["exact word from input"]}]}',
        "Rules:",
        "- If all words fit naturally together into ONE coherent everyday story or note, return exactly 1 group.",
        "- If the words span clearly unrelated domains, split them into 2 or 3 thematic groups (sizes do not need to be equal).",
        "- Avoid tiny 1-word leftover groups when the word can fit naturally into another group.",
        "- Every input word MUST be placed into exactly one group. Do NOT invent new words or drop any input word.",
        "- Maximum 3 groups."
      ].join("\n");

      const userPrompt = [
        `Input words (${ordered.length} total):`,
        ...ordered.map((x) => (x.meaning ? `- ${x.word} (${x.meaning})` : `- ${x.word}`))
      ].join("\n");

      const maxTokens = Math.min(1200, Math.max(400, ordered.length * 40));
      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.3, maxTokens });
      if (!res || !Array.isArray(res.groups) || !res.groups.length) {
        throw new Error("AI 未返回有效的分篇方案");
      }

      const used = new Set();
      const cleaned = [];
      for (let i = 0; i < res.groups.length; i += 1) {
        const g = res.groups[i];
        if (!g || !Array.isArray(g.words)) continue;
        const gWords = [];
        for (let j = 0; j < g.words.length; j += 1) {
          const rawW = typeof g.words[j] === "string" ? g.words[j].trim().toLowerCase() : "";
          const canonical = allowedMap.get(rawW);
          if (!canonical || used.has(rawW)) continue;
          used.add(rawW);
          gWords.push(canonical);
        }
        if (gWords.length) {
          cleaned.push({
            themeZh: typeof g.themeZh === "string" && g.themeZh.trim() ? g.themeZh.trim().slice(0, 16) : `主题 ${cleaned.length + 1}`,
            words: gWords
          });
        }
      }

      if (!cleaned.length) {
        throw new Error("AI 分组结果未匹配到有效单词，请重试");
      }

      // Collapse overflow groups beyond 3 into the 3rd group
      while (cleaned.length > 3) {
        const extra = cleaned.pop();
        cleaned[2].words.push(...extra.words);
      }

      // Ensure 100% coverage without silently dropping any input word
      const missing = [];
      ordered.forEach((x) => {
        if (!used.has(x.word.toLowerCase())) missing.push(x.word);
      });
      if (missing.length) {
        let targetIdx = 0;
        for (let i = 1; i < cleaned.length; i += 1) {
          if (cleaned[i].words.length < cleaned[targetIdx].words.length) targetIdx = i;
        }
        cleaned[targetIdx].words.push(...missing);
      }

      return {
        groups: cleaned,
        uncoveredAttached: missing.length
      };
    },

    async generateArticle({ targetWords, style, partIndex, partTotal, avoidTopicHint, themeZh }) {
      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const targetList = targetWords || [];
      const wordsStr = targetList.join(", ");
      const cleanStyle = String(style || "日常故事").trim();
      const pTotal = Number(partTotal) > 1 ? Math.round(Number(partTotal)) : 1;
      const pIdx = Number(partIndex) >= 1 ? Math.round(Number(partIndex)) : 1;
      const lenSpec = getArticleLengthSpec(targetList.length);

      const systemPrompt = [
        "You write natural, coherent English short stories/passages that weave ALL target words smoothly into everyday context.",
        "Return ONLY valid JSON:",
        `{"title":"Short Natural English Title","content":"A coherent English short story/passage of at least ${lenSpec.minWords} words (${lenSpec.minWords}-${lenSpec.maxWords} words, ${lenSpec.minSentences}-${lenSpec.maxSentences} sentences) using every target word naturally (inflections allowed, at most 2 target words per sentence).","translation":"自然流畅的中文翻译"}`
      ].join("\n");

      const userPromptLines = [
        learnerCtx,
        `Style: ${cleanStyle}`,
        themeZh ? `Suggested scene/theme: ${String(themeZh).trim()}` : "",
        pTotal > 1 ? `Series position: Passage ${pIdx} of ${pTotal}. Use a distinct everyday setting/topic and still write a complete coherent mini-story of at least ${lenSpec.minSentences} sentences (${lenSpec.minWords}+ words) — never a 1-sentence stub.` : "",
        avoidTopicHint ? `Avoid repeating previous passage topics/titles: ${String(avoidTopicHint).trim()}` : "",
        `MANDATORY: Every single one of these target words MUST appear naturally in the English content (inflections allowed): ${wordsStr}`,
        `MANDATORY LENGTH & PACING: Write a coherent short story/passage with at least ${lenSpec.minSentences} sentences (aim for ${lenSpec.minSentences}-${lenSpec.maxSentences} sentences) and at least ${lenSpec.minWords} English words (aim for ${lenSpec.minWords}-${lenSpec.maxWords} words). Do NOT write disconnected word-list sentences.`,
        "DENSITY RULE: Use AT MOST 2 target words per sentence so every target word blends naturally into real context.",
        "Avoid generic AI clichés such as 'in today's fast-paced world', 'delve into', 'a testament to', or overly dramatic openings. Write like a real everyday story, dialogue, email, or short note."
      ].filter(Boolean);

      const maxTokens = Math.min(2400, Math.max(950, 750 + targetList.length * 55));
      const res = await chatJSON({ systemPrompt, userPrompt: userPromptLines.join("\n"), temperature: 0.72, maxTokens });
      if (!res || typeof res.content !== "string" || !res.content.trim()) {
        throw new Error("模型未能生成短文内容");
      }
      return res;
    },

    async extractGrammarFromArticle({ articleTitle, articleContent }) {
      const content = String(articleContent || "").trim();
      if (!content) {
        throw new Error("缺少可用于抽取语法的短文内容");
      }
      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const systemPrompt = [
        "You extract 2 to 4 practical, high-value English grammar points that ACTUALLY appear in the provided passage for a Chinese learner.",
        "Return ONLY valid JSON matching this schema:",
        '{"points":[{"title":"简短中文语法点名(<=12字)","formula":"一眼看懂的结构公式","sourceSentence":"EXACT verbatim sentence copied from the passage","usageZh":"在当前句子里起什么作用(<=35字)","mistakeZh":"中国人常见错误例句(英文)","fixedZh":"对应地道正确句(英文)","template":"可直接套用的万能句型模板","cefr":"A1|A2|B1|B2|C1|C2"}]}',
        "Rules:",
        "- `sourceSentence` MUST be copied verbatim from the provided passage. NEVER invent or alter sentences.",
        "- Focus on practical spoken/written patterns (tenses, prepositions, infinitives/gerunds, clauses, polite requests, linking structures) rather than obscure textbook terminology.",
        "- Output 2 to 4 distinct points."
      ].join("\n");

      const userPrompt = [
        learnerCtx,
        articleTitle ? `Passage title: ${String(articleTitle).trim()}` : "",
        "Passage:",
        content.slice(0, 2400)
      ].filter(Boolean).join("\n");

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.25, maxTokens: 1300 });
      if (!res || !Array.isArray(res.points) || !res.points.length) {
        throw new Error("模型未返回有效的语法点列表");
      }

      const normQuote = (s) =>
        String(s || "")
          .replace(/[“”]/g, '"')
          .replace(/[‘’]/g, "'")
          .replace(/\s+/g, " ")
          .replace(/[.,;:!?'"()[\]]+/g, "")
          .trim()
          .toLowerCase();
      const normBody = normQuote(content);
      const paddedBody = ` ${normBody} `;
      const validCefr = new Set(["A1", "A2", "B1", "B2", "C1", "C2"]);
      const seen = new Set();
      const points = [];
      let droppedCount = 0;

      for (let i = 0; i < res.points.length && points.length < 4; i += 1) {
        const p = res.points[i];
        const title = p && typeof p.title === "string" ? p.title.trim() : "";
        const sourceSentence = p && typeof p.sourceSentence === "string" ? p.sourceSentence.trim() : "";
        const formula = p && typeof p.formula === "string" ? p.formula.trim() : "";
        const nq = normQuote(sourceSentence);
        const nqWords = nq ? nq.split(" ").filter(Boolean) : [];
        const isLongEnough = nqWords.length >= 3 && (nqWords.length >= 4 || nq.length >= 16);
        if (!title || !sourceSentence || !isLongEnough) {
          droppedCount += 1;
          continue;
        }
        if (!paddedBody.includes(` ${nq} `)) {
          droppedCount += 1;
          continue;
        }
        const slug = title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28);
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        const rawCefr = typeof p.cefr === "string" ? p.cefr.trim().toUpperCase() : "";
        points.push({
          id: "artg_" + slug,
          title,
          formula: formula || title,
          sourceSentence,
          usageZh: typeof p.usageZh === "string" ? p.usageZh.trim() : "",
          mistakeZh: typeof p.mistakeZh === "string" ? p.mistakeZh.trim() : "",
          fixedZh: typeof p.fixedZh === "string" ? p.fixedZh.trim() : "",
          template: typeof p.template === "string" ? p.template.trim() : "",
          cefr: validCefr.has(rawCefr) ? rawCefr : ""
        });
      }

      if (!points.length) {
        throw new Error("抽取的语法原句未能与短文原文匹配，请重试");
      }
      return { points, droppedCount };
    },

    async generateGrammarLesson({ title, formula, sourceSentence, category }) {
      const cleanTitle = String(title || "").trim();
      if (!cleanTitle) throw new Error("缺少语法点标题");
      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const systemPrompt = [
        "You write ultra-practical, zero-fluff English grammar micro-lessons for a Chinese learner.",
        "Return ONLY valid JSON matching this schema:",
        '{"title":"语法点名称","formula":"一眼看懂的结构公式","coreRuleZh":"一句话抓本质(<=50字)","breakdown":[{"piece":"关键结构片段","note":"简洁说明"}],"chinglish":[{"wrong":"中式错误句","right":"地道正确句","why":"直白说明错因"}],"templates":[{"pattern":"万能句型模板","example":"Natural everyday sentence.","exampleZh":"自然中文翻译"}]}',
        "Rules: 2-3 items in breakdown, 2 items in chinglish, 2-3 items in templates. No textbook jargon or filler."
      ].join("\n");

      const userPrompt = [
        learnerCtx,
        `Grammar point: ${cleanTitle}`,
        formula ? `Formula hint: ${String(formula).trim()}` : "",
        category ? `Category: ${String(category).trim()}` : "",
        sourceSentence ? `Real sentence from learner's article: "${String(sourceSentence).trim()}"` : ""
      ].filter(Boolean).join("\n");

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.35, maxTokens: 1100 });
      const isText = (v) => typeof v === "string" && v.trim().length > 0;
      if (!res || !isText(res.coreRuleZh)) {
        throw new Error("语法讲义缺少有效的 coreRuleZh 字段");
      }
      if (!Array.isArray(res.breakdown) || !Array.isArray(res.chinglish) || !Array.isArray(res.templates)) {
        throw new Error("语法讲义结构不完整（breakdown / chinglish / templates 必须为数组）");
      }
      const breakdown = res.breakdown
        .filter((x) => x && isText(x.piece) && isText(x.note))
        .slice(0, 4)
        .map((x) => ({ piece: x.piece.trim(), note: x.note.trim() }));
      const chinglish = res.chinglish
        .filter((x) => x && isText(x.wrong) && isText(x.right))
        .slice(0, 3)
        .map((x) => ({ wrong: x.wrong.trim(), right: x.right.trim(), why: isText(x.why) ? x.why.trim() : "" }));
      const templates = res.templates
        .filter((x) => x && isText(x.pattern) && isText(x.example))
        .slice(0, 3)
        .map((x) => ({ pattern: x.pattern.trim(), example: x.example.trim(), exampleZh: isText(x.exampleZh) ? x.exampleZh.trim() : "" }));
      if (!breakdown.length || !chinglish.length || !templates.length) {
        throw new Error("语法讲义结构不完整（breakdown / chinglish / templates 各至少需 1 条有效内容）");
      }
      return {
        title: isText(res.title) ? res.title.trim() : cleanTitle,
        formula: isText(res.formula) ? res.formula.trim() : String(formula || ""),
        coreRuleZh: res.coreRuleZh.trim(),
        breakdown,
        chinglish,
        templates
      };
    },

    async generateGrammarQuiz({ title, formula, sourceSentence }) {
      const cleanTitle = String(title || "").trim();
      if (!cleanTitle) throw new Error("缺少语法点标题");
      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const systemPrompt = [
        "You create 3 practical multiple-choice micro-quiz questions testing one English grammar point in everyday contexts.",
        "Return ONLY valid JSON matching this schema:",
        '{"questions":[{"prompt":"Natural sentence with _____ blank (or pick the natural sentence).","options":["optA","optB","optC","optD"],"answer":"exact option string","explanationZh":"一句话直白解析"}]}',
        "Rules: every `answer` MUST exactly match one string inside `options`; 4 distinct plausible options per question."
      ].join("\n");

      const userPrompt = [
        learnerCtx,
        `Grammar point: ${cleanTitle}`,
        formula ? `Formula: ${String(formula).trim()}` : "",
        sourceSentence ? `Reference context: "${String(sourceSentence).trim()}"` : ""
      ].filter(Boolean).join("\n");

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.55, maxTokens: 950 });
      if (!res || !Array.isArray(res.questions) || !res.questions.length) {
        throw new Error("语法测验未返回有效的 questions 列表");
      }
      const isText = (v) => typeof v === "string" && v.trim().length > 0;
      const rawQuestions = res.questions.slice(0, 3);
      const valid = [];
      for (let i = 0; i < rawQuestions.length; i += 1) {
        const q = rawQuestions[i];
        if (!q || !isText(q.prompt) || !Array.isArray(q.options) || q.options.length < 2 || !q.options.every(isText) || !isText(q.answer)) {
          throw new Error(`语法测验第 ${i + 1} 题格式不完整（缺少题干/选项/答案）`);
        }
        const cleanedOpts = q.options.map((o) => o.trim());
        const lowerOpts = cleanedOpts.map((o) => o.toLowerCase());
        if (new Set(lowerOpts).size !== lowerOpts.length) {
          throw new Error(`语法测验第 ${i + 1} 题存在重复选项`);
        }
        const ans = q.answer.trim();
        if (!lowerOpts.includes(ans.toLowerCase())) {
          throw new Error(`语法测验第 ${i + 1} 题答案未匹配任何选项`);
        }
        valid.push({
          prompt: q.prompt.trim(),
          options: cleanedOpts,
          answer: ans,
          explanationZh: isText(q.explanationZh) ? q.explanationZh.trim() : ""
        });
      }
      if (!valid.length) {
        throw new Error("语法测验未返回有效题目");
      }
      return { questions: valid };
    },

    async generateScenario({ targetWords, mode }) {
      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const wordsStr = (targetWords || []).join(", ");
      const modeDesc =
        mode === "dialogue"
          ? "A friend or colleague says something to the learner in English, and the learner needs to reply naturally."
          : "A practical everyday or workplace situation where the learner writes 1-2 natural English sentences.";

      const systemPrompt = [
        "You design short, realistic everyday speaking/writing micro-scenarios (no academic essays).",
        "Return ONLY valid JSON:",
        '{"title":"简短中文情景标题","promptZh":"用中文说明情景任务(25字内)","partnerLine":"If dialogue mode, an English line from the other person; otherwise empty string.","hintZh":"一句可选表达思路提示(中文)"}'
      ].join("\n");

      const userPrompt = [
        learnerCtx,
        `Mode: ${modeDesc}`,
        `Target words to encourage: ${wordsStr || "any practical words"}`
      ].join("\n");

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.8, maxTokens: 400 });
      const isText = (v) => typeof v === "string" && v.trim().length > 0;
      if (!res || !isText(res.title) || !isText(res.promptZh)) {
        throw new Error("AI 情景结果缺少 title / promptZh 字段");
      }
      if (mode === "dialogue" && !isText(res.partnerLine)) {
        throw new Error("AI 对话情景结果缺少 partnerLine 字段");
      }
      return res;
    },

    async evaluateSentence({ userInput, targetWords, scenario, mode, targetGrammar }) {
      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const wordsStr = (targetWords || []).join(", ");

      const systemPrompt = [
        "You are a direct, practical English editor for Chinese learners. Fix Chinglish and awkward phrasing clearly.",
        "Return ONLY valid JSON matching this schema:",
        JSON.stringify({
          score: 82,
          clarity: 88,
          naturalness: 76,
          usedTargetWords: ["word1"],
          corrections: [
            {
              original: "wrong phrase",
              fixed: "corrected phrase",
              reason: "直接说明错因或搭配习惯",
              tag: "preposition_in_on_at",
              tagLabel: "介词搭配"
            }
          ],
          tiers: {
            minimal: "Minimal fix keeping the user's structure.",
            casual: "Everyday spoken English.",
            polished: "More formal or workplace phrasing."
          },
          nativeTip: "点出最关键的表达差异(中文，不客套)",
          memoryNote: "给笔记的一条极简备忘(<=25字，无长期习惯留空字符串)"
        }),
        "Rules:",
        "- `usedTargetWords` must list ONLY target words the learner genuinely used (including valid inflections).",
        "- Use concise snake_case `tag` values (e.g. tense_consistency, article_a_the, preposition_in_on_at, collocation, word_order, chinglish_literal, third_person_singular).",
        "- Be concise and specific in Chinese explanations. Do not flatter, lecture, or use stiff translationese."
      ].join("\n");

      const userPrompt = [
        learnerCtx,
        `Practice Mode: ${mode === "dialogue" ? "情景对话回复" : "自由场景造句"}`,
        `Scenario: ${scenario.title || ""} - ${scenario.promptZh || ""} ${scenario.partnerLine ? `(Partner said: "${scenario.partnerLine}")` : ""}`,
        `Target words: ${wordsStr || "(free expression)"}`,
        targetGrammar && targetGrammar.title
          ? `Target grammar pattern to check: ${String(targetGrammar.title).trim()}${targetGrammar.formula ? ` (${String(targetGrammar.formula).trim()})` : ""}`
          : "",
        `Learner's sentence: "${userInput}"`
      ].filter(Boolean).join("\n");

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.4, maxTokens: 1100 });
      if (!res || !res.tiers || typeof res.tiers !== "object" || Array.isArray(res.tiers)) {
        throw new Error("批改结果结构不完整");
      }
      if (typeof res.score !== "number" || !Number.isFinite(res.score)) {
        throw new Error("批改结果缺少有效的 score 数值");
      }
      return res;
    }
  };
})(window);
