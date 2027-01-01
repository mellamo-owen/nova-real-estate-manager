import { requireUser, sendAuthError } from "../../lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const access = await requireUser(req, ["platform_admin"]);
    const meetingId = String(req.body?.meetingId || "");
    if (!/^[0-9a-f-]{36}$/i.test(meetingId)) {
      return res.status(400).json({ error: "A valid meeting ID is required." });
    }
    const rows = await access.sql`
      UPDATE ai_meetings
      SET status = 'failed', ended_at = now()
      WHERE id = ${meetingId}::uuid
        AND chairperson_id = ${access.user.id}::uuid
        AND status = 'live'
      RETURNING id
    `;
    if (!rows.length) return res.status(404).json({ error: "No active meeting was found to close." });
    await access.sql`
      INSERT INTO ai_meeting_events (meeting_id, speaker_type, event_type, content, metadata)
      VALUES (${meetingId}::uuid, 'system', 'meeting_failed',
        'Live meeting connection ended before the Chairperson saved the minutes.',
        jsonb_build_object('reason', 'connection_interrupted'))
    `;
    return res.status(200).json({ meetingId, status: "failed" });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Boardroom abort failed:", error.message);
    return res.status(500).json({ error: "Could not close the interrupted meeting." });
  }
}
