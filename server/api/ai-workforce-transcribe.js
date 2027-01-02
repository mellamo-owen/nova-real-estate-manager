import { requireUser, sendAuthError } from "../../lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    await requireUser(req, ["platform_admin"]);
    const audioBase64 = String(req.body?.audioBase64 || "");
    const mimeType = String(req.body?.mimeType || "").split(";")[0].trim().toLowerCase();
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: "Gemini audio transcription is not configured in the Production environment." });
    }
    if (!audioBase64 || audioBase64.length > 3_900_000) {
      return res.status(400).json({ error: "The voice recording is empty or too long. Please speak in shorter turns." });
    }
    if (!["audio/webm", "audio/mp4", "audio/ogg", "audio/wav"].includes(mimeType)) {
      return res.status(415).json({ error: "This browser's recording format is not supported. Try Chrome and record again." });
    }
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(process.env.GEMINI_API_KEY), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            { text: "Transcribe the Chairperson's speech verbatim. Return only the words actually spoken. Do not answer, summarize, add speaker labels, or invent missing words. If there is no intelligible speech, return an empty response." }
          ]
        }],
        generationConfig: { temperature: 0, maxOutputTokens: 1200 }
      }),
      signal: AbortSignal.timeout(30000)
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = String(payload.error?.message || "Provider returned HTTP " + upstream.status).replace(/[\r\n]+/g," ").slice(0,300);
      console.error("Boardroom transcription provider error:", upstream.status, detail);
      return res.status(502).json({ error: "Voice transcription failed: " + detail });
    }
    const transcript = (payload.candidates?.[0]?.content?.parts || [])
      .map(part => part.text || "")
      .join(" ")
      .trim();
    return res.status(200).json({ transcript });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Boardroom voice transcription failed:", error.message);
    return res.status(500).json({ error: "Could not transcribe the Chairperson's recording." });
  }
}
