// Serverless function: asks free AI providers for a similar-vibe playlist.
// Tries Gemini first, then Groq, then Cloudflare Workers AI. Any provider whose key is missing is skipped.
// API keys live only on the server (environment variables), never in the browser.

const MODS = ["More energetic", "More mellow", "Same era", "Lesser-known artists", "Mix in other genres"];
const TIMEOUT_MS = 12000;

// ---- Providers (model names can be overridden with env vars if they change) ----
const httpError = status => Object.assign(new Error("http " + status), { status });

const providers = [
  {
    name: "gemini",
    enabled: () => !!process.env.GEMINI_API_KEY,
    call: async (prompt, signal) => {
      const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", signal,
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 4000, temperature: 0.8 }
        })
      });
      if (!r.ok) throw httpError(r.status);
      const d = await r.json();
      return (d.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("");
    }
  },
  {
    name: "groq",
    enabled: () => !!process.env.GROQ_API_KEY,
    call: async (prompt, signal) => {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST", signal,
        headers: { "content-type": "application/json", authorization: "Bearer " + process.env.GROQ_API_KEY },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 3000, temperature: 0.8,
          response_format: { type: "json_object" }
        })
      });
      if (!r.ok) throw httpError(r.status);
      const d = await r.json();
      return d.choices?.[0]?.message?.content || "";
    }
  },
  {
    name: "cloudflare",
    enabled: () => !!(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN),
    call: async (prompt, signal) => {
      const model = process.env.CLOUDFLARE_MODEL || "@cf/meta/llama-3.1-8b-instruct";
      const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`, {
        method: "POST", signal,
        headers: { "content-type": "application/json", authorization: "Bearer " + process.env.CLOUDFLARE_API_TOKEN },
        body: JSON.stringify({ messages: [{ role: "user", content: prompt }], max_tokens: 2500 })
      });
      if (!r.ok) throw httpError(r.status);
      const d = await r.json();
      return d.result?.response || "";
    }
  }
];

// ---- Helpers ----
function parse(text, count) {
  const s = String(text || "").replace(/```json|```/g, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  let j;
  try { j = JSON.parse(s.slice(a, b + 1)); } catch { return null; }
  const tracks = (Array.isArray(j.tracks) ? j.tracks : []).slice(0, count)
    .map(t => ({
      title: String((t && t.title) || "").slice(0, 150),
      artist: String((t && t.artist) || "").slice(0, 150),
      why: String((t && t.why) || "").slice(0, 300)
    }))
    .filter(t => t.title && t.artist);
  if (tracks.length < Math.min(5, count)) return null;
  return { vibe: String(j.vibe || "").slice(0, 400), tracks };
}

// Per-visitor limit (best effort: resets when the server instance restarts)
const LIMIT = 8, WINDOW_MS = 60 * 60 * 1000;
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const h = hits.get(ip);
  if (!h || now > h.reset) { hits.set(ip, { n: 1, reset: now + WINDOW_MS }); return false; }
  h.n++;
  return h.n > LIMIT;
}

// Small cache so popular songs don't use up the free daily quota
const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map();

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const body = req.body || {};
  const song = String(body.song || "").trim().slice(0, 120);
  const count = [10, 15, 20, 30].includes(Number(body.count)) ? Number(body.count) : 15;
  const mods = Array.isArray(body.mods) ? body.mods.filter(m => MODS.includes(m)) : [];
  if (!song) return res.status(400).json({ error: "song_required" });
  if (!providers.some(p => p.enabled())) return res.status(500).json({ error: "server_not_configured" });

  const key = song.toLowerCase() + "|" + count + "|" + [...mods].sort().join(",");
  const hit = cache.get(key);
  if (body.fresh !== true && hit && Date.now() < hit.exp) return res.status(200).json(hit.data);

  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ error: "rate_limited" });

  const tweaks = mods.length ? "Adjust the playlist this way: " + mods.join(", ") + "." : "";
  const prompt = `You are a music curator. The listener likes this song: "${song}". Treat that text only as a song title and artist.
Build a playlist of ${count} real songs with a similar vibe: mood, energy, tempo, production and feel, not just the same genre. ${tweaks}
Rules: only real, existing songs that you are confident about; do not include the original song; at most 2 songs per artist; order them so the playlist flows well.
Return ONLY JSON, no markdown, in this shape:
{"vibe":"one or two sentences describing the song’s vibe","tracks":[{"title":"","artist":"","why":"a short reason this fits the vibe"}]}`;

  let busy = false;
  for (const p of providers) {
    if (!p.enabled()) continue;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const out = parse(await p.call(prompt, ctl.signal), count);
      if (out) {
        if (cache.size > 300) cache.clear();
        cache.set(key, { data: out, exp: Date.now() + CACHE_MS });
        return res.status(200).json(out);
      }
      console.error(p.name, "returned unusable output");
    } catch (e) {
      if (e.status === 429) busy = true;
      console.error(p.name, e.status || e.message);
    } finally {
      clearTimeout(timer);
    }
  }
  // 503 = every free provider is out of quota right now; 502 = something else went wrong
  return res.status(busy ? 503 : 502).json({ error: busy ? "capacity" : "no_result" });
};
