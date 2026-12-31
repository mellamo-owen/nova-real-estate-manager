import { neon } from "@neondatabase/serverless";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Cache-Control", "no-store");

  if (!process.env.DATABASE_URL || !process.env.NEON_AUTH_BASE_URL) {
    return res.status(503).json({ status: "not_configured" });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      SELECT
        current_database() AS database_name,
        current_timestamp AS checked_at,
        (SELECT count(*)::int FROM app_users) AS profile_count,
        (SELECT count(*)::int FROM neon_auth."user") AS auth_account_count,
        (
          SELECT count(*)::int
          FROM app_users p
          WHERE EXISTS (
            SELECT 1 FROM neon_auth."user" u
            WHERE u.id::text = p.auth_subject
          )
        ) AS linked_profile_count,
        (SELECT count(*)::int FROM app_users WHERE role::text = 'platform_admin') AS admin_profile_count
    `;
    const authHost = new URL(process.env.NEON_AUTH_BASE_URL).hostname;

    return res.status(200).json({
      status: "ok",
      database: "connected",
      databaseName: rows[0].database_name,
      authHost,
      profileCount: rows[0].profile_count,
      authAccountCount: rows[0].auth_account_count,
      linkedProfileCount: rows[0].linked_profile_count,
      adminProfileCount: rows[0].admin_profile_count,
      checkedAt: rows[0].checked_at
    });
  } catch (error) {
    console.error("Health check failed:", error.message);
    return res.status(503).json({ status: "unavailable" });
  }
}
