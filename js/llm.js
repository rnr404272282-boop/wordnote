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

  async function rawChatCompletion({ baseUrl, apiKey, model, messages, temperature, maxTokens, timeoutMs }) {
    const endpoint = resolveEndpoint(baseUrl);
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(endpoint);
    if (!apiKey && !isLocal) {
      const err = new Error("尚未配置 API Key，请先在「记忆与设置」中填写。");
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
        throw new Error("请求超时，请检查网络或尝试换一个响应更快的模型。");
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
      if (res.status === 401 || res.status === 403) {
        throw new Error(`鉴权失败 (${res.status})：API Key 无效或权限不足。${apiMsg}`);
      }
      if (res.status === 404) {
        throw new Error(`接口或模型不存在 (404)：请检查 Base URL 与模型名称。${apiMsg}`);
      }
      if (res.status === 429) {
        throw new Error(`触发限流或额度不足 (429)：请稍后重试。${apiMsg}`);
      }
      throw new Error(`API 错误 (${res.status})：${apiMsg}`);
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

    async generateArticle({ targetWords, style }) {
      const learnerCtx = EL.Adaptive.buildLearnerContext();
      const wordsStr = (targetWords || []).join(", ");
      const cleanStyle = String(style || "趣味故事").trim();

      const systemPrompt = [
        "You write concise, natural short English passages using ALL target words naturally.",
        "Return ONLY valid JSON:",
        '{"title":"Short Natural English Title","content":"130-220 word natural English passage using every target word in context (inflections allowed).","translation":"自然流畅的中文翻译"}'
      ].join("\n");

      const userPrompt = [
        learnerCtx,
        `Style: ${cleanStyle}`,
        `Must naturally include these target words: ${wordsStr}`,
        "Avoid generic AI clichés such as 'in today's fast-paced world', 'delve into', 'a testament to', or overly dramatic openings. Write like a real short note, email, or everyday story."
      ].join("\n");

      const res = await chatJSON({ systemPrompt, userPrompt, temperature: 0.75, maxTokens: 1400 });
      if (!res || typeof res.content !== "string" || !res.content.trim()) {
        throw new Error("模型未能生成短文内容");
      }
      return res;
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

    async evaluateSentence({ userInput, targetWords, scenario, mode }) {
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
        `Learner's sentence: "${userInput}"`
      ].join("\n");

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
