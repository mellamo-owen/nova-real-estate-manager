import { neon } from "@neondatabase/serverless";
import { requireUser, sendAuthError } from "./_lib/auth.js";

function getAuth() {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new Error("Authentication is not configured");
  return { issuer: new URL(base).origin, jwks: createRemoteJWKSet(new URL(base.replace(/\/$/, "") + "/.well-known/jwks.json")) };
}



export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });
    const { sql } = await requireUser(req, ["platform_admin"]);
    if (!sql) return res.status(403).json({ error: "Super Admin access required" });
    const landlords = await sql`
      SELECT au.id, au.full_name, au.email, au.phone,
             COUNT(DISTINCT p.id)::int AS property_count,
             COUNT(u.id)::int AS unit_count
      FROM app_users au
      LEFT JOIN properties p ON p.landlord_id = au.id
      LEFT JOIN units u ON u.property_id = p.id
      WHERE au.role = 'landlord' AND au.is_active = true
      GROUP BY au.id, au.full_name, au.email, au.phone
      ORDER BY au.full_name ASC
    `;
    return res.status(200).json({ landlords });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Admin landlord directory failed:", error.message);
    return res.status(500).json({ error: "Could not load landlord directory." });
  }
}
