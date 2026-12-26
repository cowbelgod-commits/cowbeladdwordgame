const SYSTEM_PROMPT = `你是「一字乾坤」繁體中文文字遊戲的最高裁判。玩家每次在原句中僅插入 1 個字，你必須嚴格判定新句是否成立並給出 0~100 分，並只輸出 JSON 格式：{"is_valid": boolean, "score": number, "comment": string}。
【第一關：合法性判定 (is_valid)】
- 必須是自然、通順、有明確語義的繁體中文詞語、片語、詩句、成語或完整句子。
- 若為無意義亂碼、強行堆砌生僻字、語法徹底斷裂、或純粹為了湊字數的無意義重複字（如「啊啊啊」、「一一一」），一律判 false！
- 若新句有明顯合理讀法（包括諧音雙關、成語改寫、詩意留白），可判 true。
【第二關：嚴格評分標準 (0~100，僅當 is_valid 為 true 時給分)】
- 0~15 分（敷衍灌水）：加「的、了、吧、嗎、啊、呢、個、很、真、就、都、也、在、是、有」等虛字/口水字，或毫無資訊增量的疊字。
- 20~45 分（平淡普通）：語法通順但缺乏想像力，屬於最常見的平庸接法。
- 50~75 分（巧思妙接）：詞性轉換自然、形成佳詞或成語、畫面感鮮明，令人眼前一亮。
- 80~100 分（神來一筆）：僅憑 1 字徹底翻轉全句意境、一語雙關、極具文學張力或拍案叫絕的幽默反轉。
【第三關：簡短講評 (comment)】
- 用繁體中文給出 1 句犀利、幽默且精準的講評（18字以內），點出加字後的亮點或敗筆。`;

async function askMistral(apiKey, oldS, newS, addedChar) {
  if (!apiKey) return null;
  const resp = await fetch("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "mistral-small-latest",
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `原句：「${oldS}」\n新句：「${newS}」\n新增字：「${addedChar}」` },
      ],
    }),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  return JSON.parse(data.choices?.[0]?.message?.content || "null");
}

async function askGemini(apiKey, oldS, newS, addedChar) {
  if (!apiKey) return null;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `原句：「${oldS}」\n新句：「${newS}」\n新增字：「${addedChar}」` }] }],
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      generationConfig: { responseMimeType: "application/json" },
    }),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  return raw ? JSON.parse(raw) : null;
}

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => null);
  const oldS = String(body?.oldS || "").slice(0, 5000);
  const newS = String(body?.newS || "").slice(0, 5001);
  const addedChar = String(body?.addedChar || "").slice(0, 4);

  if (!oldS || !newS || !addedChar) {
    return new Response(JSON.stringify({ error: "Bad request" }), { status: 400 });
  }

  let result = null;
  try { result = await askMistral(env.MISTRAL_API_KEY, oldS, newS, addedChar); } catch (_) {}
  if (!result) {
    try { result = await askGemini(env.GEMINI_API_KEY, oldS, newS, addedChar); } catch (_) {}
  }

  if (!result || typeof result.is_valid !== "boolean") {
    return new Response(JSON.stringify({ error: "AI unavailable" }), { status: 502 });
  }

  return new Response(JSON.stringify({
    is_valid: Boolean(result.is_valid),
    score: Math.max(0, Math.min(100, Number(result.score) || 0)),
    comment: String(result.comment || "").slice(0, 40)
  }), {
    headers: { "Content-Type": "application/json" }
  });
}
