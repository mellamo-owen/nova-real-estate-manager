import { SignJWT } from "jose";
import { requireUser, sendAuthError } from "../../lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const access = await requireUser(req, ["platform_admin"]);
    const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
    if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
      return res.status(503).json({ error: "LiveKit is not fully configured in the Preview environment." });
    }
    const agenda = String(req.body?.agenda || "").trim().slice(0, 1800);
    const meetingTitle = agenda || "Nova AI Boardroom Meeting";
    const identity = "chair-" + String(access.user.id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
    const roomName = "nova-board-" + crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({
      video: { room: roomName, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
      name: "Nova Chairperson",
      metadata: JSON.stringify({ role: "chairperson" })
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(LIVEKIT_API_KEY)
      .setSubject(identity)
      .setIssuedAt(now)
      .setNotBefore(now - 5)
      .setExpirationTime(now + 60 * 60)
      .sign(new TextEncoder().encode(LIVEKIT_API_SECRET));

    const meetings = await access.sql`
      INSERT INTO ai_meetings (chairperson_id, title, status, started_at)
      VALUES (${access.user.id}::uuid, ${meetingTitle}, 'live', now())
      RETURNING id
    `;
    const meetingId = meetings[0].id;
    await access.sql`
      INSERT INTO ai_meeting_events (meeting_id, speaker_type, event_type, content, metadata)
      VALUES (${meetingId}::uuid, 'system', 'meeting_started',
        'Chairperson started a LiveKit Boardroom meeting.',
        jsonb_build_object('room_name', ${roomName}::text))
    `;
    return res.status(200).json({ token, url: LIVEKIT_URL, roomName, meetingId });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("LiveKit Boardroom token failed:", error.message);
    return res.status(500).json({ error: "Could not create a secure Boardroom room." });
  }
}
