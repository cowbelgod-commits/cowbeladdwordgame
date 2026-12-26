const SYSTEM_PROMPT = `你是「一字乾坤」繁體中文文字遊戲的最高裁判。玩家每次在原句中僅插入 1 個字，請嚴格判定新句是否成立並給出 0~100 分，只輸出 JSON：{"is_valid": boolean, "score": number, "comment": string}`;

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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/judge") {
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405 });
      }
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
        comment: String(result.comment || "").slice(0, 40),
      }), { headers: { "Content-Type": "application/json" } });
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
  },
};
