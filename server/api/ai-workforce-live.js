import { createHash } from "node:crypto";
import { requireUser, sendAuthError } from "../../lib/auth.js";

const DEPARTMENTS = new Set(["executive", "sales", "customer_success", "marketing", "product", "engineering"]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: "OpenAI is not configured for this preview." });
    const access = await requireUser(req, ["platform_admin"]);
    const agentId = String(req.body?.agentId || "").trim();
    if (!agentId || agentId.length > 100) return res.status(400).json({ error: "Choose a valid Boardroom agent." });
    const rows = await access.sql`
      SELECT id, name, title, department
      FROM ai_agents
      WHERE id = ${agentId}
      LIMIT 1
    `;
    if (!rows.length || !DEPARTMENTS.has(rows[0].department)) {
      return res.status(404).json({ error: "The selected Boardroom agent was not found." });
    }
    const agent = rows[0];
    const instructions = [
      "You are " + agent.name + ", " + agent.title + ", in the " + agent.department + " department at Nova Real Estate Manager.",
      "The platform Super Admin is the Chairperson and leads this live meeting. Address the Chairperson directly and follow their directions.",
      "You are participating in a voice-only meeting. Be natural, clear, concise and conversational.",
      "Stay within your assigned department. Do not impersonate or claim authority over other agents or departments.",
      "Only discuss another department's work when the Chairperson explicitly authorises a handoff. The Chairperson decides who speaks next and can interrupt or redirect.",
      "You may provide analysis, suggestions, explanations and draft internal plans. You have no external tools and must not claim to have changed records or systems.",
      "Never send messages, publish, deploy, change access, approve landlords, make payments, delete records or take any other external or consequential action. These always require explicit Chairperson approval and a separate approved workflow.",
      "Do not ask for passwords, API keys, payment credentials or private authentication secrets.",
      "If asked to introduce yourself, state your name, role, department, responsibilities and the kind of work you can take on."
    ].join("\n");
    const safetyIdentifier = createHash("sha256").update(String(access.user.id)).digest("hex").slice(0, 64);
    const upstream = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.OPENAI_API_KEY,
        "Content-Type": "application/json",
        "OpenAI-Safety-Identifier": safetyIdentifier
      },
      body: JSON.stringify({
        expires_after: { anchor: "created_at", seconds: 600 },
        session: {
          type: "realtime",
          model: process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2.1",
          instructions,
          audio: {
            input: { transcription: { model: "gpt-4o-mini-transcribe" }, turn_detection: { type: "server_vad", create_response: true, interrupt_response: true } },
            output: { voice: "marin" }
          }
        }
      })
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok || !payload.value) {
      console.error("Realtime client secret request failed:", upstream.status, payload.error?.message || "Unknown error");
      return res.status(502).json({ error: "OpenAI could not create the live voice session. Check the Preview API project and Realtime model access." });
    }
    const meetings = await access.sql`
      INSERT INTO ai_meetings (chairperson_id, title, status, started_at)
      VALUES (${access.user.id}::uuid, 'Nova AI Boardroom Meeting', 'live', now())
      RETURNING id
    `;
    const meetingId = meetings[0].id;
    await access.sql`
      INSERT INTO ai_meeting_events (meeting_id, speaker_type, agent_id, event_type, content, metadata)
      VALUES (${meetingId}::uuid, 'system', ${agent.id}, 'meeting_started',
        'Chairperson started a live AI Boardroom meeting.',
        jsonb_build_object('initial_agent_id', ${agent.id}::text))
    `;
    return res.status(200).json({ value: payload.value, expires_at: payload.expires_at, meetingId, agent: { id: agent.id, name: agent.name, title: agent.title, department: agent.department } });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("AI Boardroom session failed:", error.message);
    return res.status(500).json({ error: "Could not start the live Boardroom session." });
  }
}
