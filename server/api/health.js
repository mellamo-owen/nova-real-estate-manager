import { neon } from "@neondatabase/serverless";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!process.env.DATABASE_URL || !process.env.NEON_AUTH_BASE_URL) {
    return res.status(503).json({ status: "not_configured" });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`SELECT current_database() AS database_name, current_timestamp AS checked_at`;
    return res.status(200).json({
      status: "ok",
      database: "connected",
      auth: "configured",
      checkedAt: rows[0].checked_at
    });
  } catch (error) {
    console.error("Health check failed:", error.message);
    return res.status(503).json({ status: "unavailable" });
  }
}
