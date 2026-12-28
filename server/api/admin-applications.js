import { requireUser, sendAuthError } from "../../lib/auth.js";

export default async function handler(req, res) {
  if (!["GET", "PATCH"].includes(req.method)) {
    res.setHeader("Allow", "GET, PATCH");
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });
    const access = await requireUser(req, ["platform_admin"]);
    if (!access) return res.status(403).json({ error: "Super Admin access required" });

    if (req.method === "GET") {
      const rows = await access.sql`
        SELECT la.id, la.user_id, au.full_name, au.email, la.phone,
               la.property_portfolio, la.location, la.message, la.status,
               la.created_at, la.due_at
        FROM landlord_applications la
        JOIN app_users au ON au.id = la.user_id
        WHERE la.status = 'pending'
        ORDER BY la.created_at ASC
      `;
      return res.status(200).json({ applications: rows });
    }

    const body = req.body || {};
    const id = String(body.applicationId || "");
    const status = String(body.status || "");
    const notes = String(body.reviewNotes || "").trim().slice(0, 1200);
    if (!id || !["approved", "rejected"].includes(status)) {
      return res.status(400).json({ error: "Provide an application ID and approved or rejected status." });
    }
    const reviewed = await access.sql`
      WITH updated AS (
        UPDATE landlord_applications
        SET status = ${status}, reviewed_by = ${access.user.id}, reviewed_at = now(), review_notes = ${notes || null}
        WHERE id = ${id}::uuid AND status = 'pending'
        RETURNING user_id, status
      ),
      activated AS (
        UPDATE app_users au
        SET role = 'landlord'::account_role, is_active = true, updated_at = now()
        FROM updated u
        WHERE au.id = u.user_id AND u.status = 'approved'
        RETURNING au.id
      ),
      trial AS (
        INSERT INTO landlord_subscriptions (landlord_id, trial_starts_at, trial_ends_at, status)
        SELECT u.user_id, now(), now() + interval '30 days', 'trialing'
        FROM updated u
        WHERE u.status = 'approved'
        ON CONFLICT (landlord_id) DO NOTHING
        RETURNING landlord_id
      )
      SELECT user_id, status FROM updated
    `;
    if (!reviewed.length) return res.status(404).json({ error: "Pending application not found." });
    return res.status(200).json({ reviewed: true, status: reviewed[0].status });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Application review failed:", error.message);
    return res.status(500).json({ error: "Could not review this application." });
  }
}
