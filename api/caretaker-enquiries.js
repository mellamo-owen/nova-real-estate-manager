import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const base = process.env.NEON_AUTH_BASE_URL;
    if (!base || !process.env.DATABASE_URL) return res.status(503).json({ error: "Backend is not configured" });
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return res.status(401).json({ error: "Sign in is required" });
    const jwks = createRemoteJWKSet(new URL(base.replace(/\/$/, "") + "/.well-known/jwks.json"));
    const { payload } = await jwtVerify(token, jwks, { issuer: new URL(base).origin });
    const sql = neon(process.env.DATABASE_URL);
    const users = await sql`SELECT id, role, is_active FROM app_users WHERE auth_subject = ${payload.sub} LIMIT 1`;
    if (!users.length || users[0].role !== "caretaker" || !users[0].is_active) {
      return res.status(403).json({ error: "Caretaker access required." });
    }
    const enquiries = await sql`
      SELECT e.id, e.full_name, e.phone, e.message, e.preferred_viewing,
             e.status, e.created_at, vl.headline, p.name AS property_name,
             u.unit_number
      FROM vacancy_enquiries e
      JOIN vacancy_listings vl ON vl.id = e.listing_id
      JOIN properties p ON p.id = vl.property_id
      JOIN units u ON u.id = vl.unit_id
      WHERE e.caretaker_id = ${users[0].id}
      ORDER BY e.created_at DESC
      LIMIT 100
    `;
    return res.status(200).json({ enquiries });
  } catch (error) {
    if (error.code && String(error.code).startsWith("ERR_JWT")) return res.status(401).json({ error: "Invalid or expired session" });
    console.error("Caretaker enquiries lookup failed:", error.message);
    return res.status(500).json({ error: "Could not load enquiries." });
  }
}
