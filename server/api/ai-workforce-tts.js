import { requireUser, sendAuthError } from "../../lib/auth.js";

const VOICES = {
  "chief-operations": ["female", "Sulafat"],
  "analytics": ["male", "Iapetus"],
  "finance": ["female", "Kore"],
  "property-research": ["male", "Charon"],
  "sales-outreach": ["female", "Aoede"],
  "customer-success": ["male", "Orus"],
  "customer-relations": ["female", "Gacrux"],
  "content-manager": ["male", "Algenib"],
  "media-manager": ["female", "Despina"],
  "seo-competitor": ["male", "Fenrir"],
  "product-innovation": ["female", "Erinome"],
  "frontend-engineer": ["male", "Rasalgethi"],
  "backend-engineer": ["male", "Achird"],
  "database-engineer": ["female", "Laomedeia"],
  "devops": ["male", "Zubenelgenubi"],
  "qa-engineer": ["female", "Vindemiatrix"],
  "security-reviewer": ["male", "Alnilam"]
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const access = await requireUser(req, ["platform_admin"]);
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: "Gemini voice generation is not configured in the Production environment." });
    }
    const agentId = String(req.body?.agentId || "").trim();
    const text = String(req.body?.text || "").trim();
    if (!agentId || !text || text.length > 6000) {
      return res.status(400).json({ error: "A valid executive and response text are required." });
    }
    const rows = await access.sql`SELECT id FROM ai_agents WHERE id = ${agentId} LIMIT 1`;
    if (!rows.length) return res.status(404).json({ error: "The selected Boardroom executive was not found." });
    const [gender, voiceName] = VOICES[agentId] || ["male", "Charon"];
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent?key=" + encodeURIComponent(process.env.GEMINI_API_KEY), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text, speechMetadata: { style: gender === "male" ? "Use a clearly masculine adult speaking voice, medium-low pitch, steady and confident professional delivery." : "Use a clearly feminine adult speaking voice, natural medium pitch, warm and confident professional delivery." } }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName }
            }
          }
        }
      }),
      signal: AbortSignal.timeout(35000)
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = String(payload.error?.message || "Provider returned HTTP " + upstream.status).replace(/[\\r\\n]+/g, " ").slice(0, 300);
      console.error("Boardroom TTS provider error:", upstream.status, detail);
      return res.status(502).json({ error: "Executive voice generation failed: " + detail });
    }
    const audioPart = (payload.candidates?.[0]?.content?.parts || []).find(part => part.inlineData?.data);
    if (!audioPart) return res.status(502).json({ error: "The voice service returned no audio for this response." });
    return res.status(200).json({
      audioBase64: audioPart.inlineData.data,
      mimeType: audioPart.inlineData.mimeType || "audio/L16;rate=24000",
      voiceName,
      gender
    });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Boardroom TTS failed:", error.message);
    return res.status(500).json({ error: "Could not generate the executive's spoken response." });
  }
}
