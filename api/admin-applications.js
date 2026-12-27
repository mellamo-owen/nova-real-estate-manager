import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

function getAuth() {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new Error("Authentication is not configured");
  return { issuer: new URL(base).origin, jwks: createRemoteJWKSet(new URL(base.replace(/\/$/, "") + "/.well-known/jwks.json")) };
}

async function requireAdmin(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const config = getAuth();
  const { payload } = await jwtVerify(token, config.jwks, { issuer: config.issuer });
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`SELECT id, role, is_active FROM app_users WHERE auth_subject = ${payload.sub} LIMIT 1`;
  if (!rows.length || rows[0].role !== "platform_admin" || !rows[0].is_active) return null;
  return { sql, user: rows[0] };
}

export default async function handler(req, res) {
  if (!["GET", "PATCH"].includes(req.method)) {
    res.setHeader("Allow", "GET, PATCH");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });
    const access = await requireAdmin(req);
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
    const updated = await access.sql`
      UPDATE landlord_applications
      SET status = ${status}, reviewed_by = ${access.user.id}, reviewed_at = now(), review_notes = ${notes || null}
      WHERE id = ${id}::uuid AND status = 'pending'
      RETURNING user_id, status
    `;
    if (!updated.length) return res.status(404).json({ error: "Pending application not found." });
    if (status === "approved") {
      await access.sql`UPDATE app_users SET role = 'landlord', is_active = true, updated_at = now() WHERE id = ${updated[0].user_id}`;
      await access.sql`
        INSERT INTO landlord_subscriptions (landlord_id, trial_starts_at, trial_ends_at, status)
        VALUES (${updated[0].user_id}, now(), now() + interval '30 days', 'trialing')
        ON CONFLICT (landlord_id) DO NOTHING
      `;
    }
    return res.status(200).json({ reviewed: true, status });
  } catch (error) {
    if (error.code && String(error.code).startsWith("ERR_JWT")) return res.status(401).json({ error: "Invalid or expired session" });
    console.error("Application review failed:", error.message);
    return res.status(500).json({ error: "Could not review this application." });
  }
}
