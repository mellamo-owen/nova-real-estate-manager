import { requireUser, sendAuthError } from "../../lib/auth.js";

export default async function handler(req, res) {
  if (!["GET", "DELETE"].includes(req.method)) {
    res.setHeader("Allow", "GET, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const access = await requireUser(req, ["platform_admin"]);
    if (req.method === "GET") {
      const meetings = await access.sql`
        SELECT id, title, status, started_at, ended_at, transcript, minutes, decisions, action_items
        FROM ai_meetings
        WHERE chairperson_id = ${access.user.id}::uuid AND status = 'ended'
        ORDER BY ended_at DESC NULLS LAST, started_at DESC
        LIMIT 100
      `;
      return res.status(200).json({ meetings });
    }
    const meetingId = String(req.body?.meetingId || "");
    if (!/^[0-9a-f-]{36}$/i.test(meetingId)) {
      return res.status(400).json({ error: "A valid meeting ID is required." });
    }
    const deleted = await access.sql`
      DELETE FROM ai_meetings
      WHERE id = ${meetingId}::uuid
        AND chairperson_id = ${access.user.id}::uuid
        AND status = 'ended'
      RETURNING id
    `;
    if (!deleted.length) return res.status(404).json({ error: "The saved meeting was not found." });
    return res.status(200).json({ meetingId: deleted[0].id, deleted: true });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Boardroom meeting history failed:", error.message);
    return res.status(500).json({ error: "Could not load or update meeting history." });
  }
}
