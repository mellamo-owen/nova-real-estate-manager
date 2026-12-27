import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

function authConfig() {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new Error("Authentication is not configured");
  return { issuer: new URL(base).origin, jwks: createRemoteJWKSet(new URL(base.replace(/\/$/, "") + "/.well-known/jwks.json")) };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return res.status(401).json({ error: "Sign in to send an enquiry." });
    const config = authConfig();
    const { payload } = await jwtVerify(token, config.jwks, { issuer: config.issuer });
    const sql = neon(process.env.DATABASE_URL);
    const users = await sql`SELECT id, role, is_active FROM app_users WHERE auth_subject = ${payload.sub} LIMIT 1`;
    if (!users.length || users[0].role !== "regular_user" || !users[0].is_active) {
      return res.status(403).json({ error: "A regular-user account is required to enquire about a vacancy." });
    }

    const body = req.body || {};
    const listingId = String(body.listingId || "");
    const fullName = String(body.fullName || "").trim().slice(0, 160);
    const phone = String(body.phone || "").trim().slice(0, 40);
    const message = String(body.message || "").trim().slice(0, 1200);
    const preferredViewing = body.preferredViewing || null;
    if (!listingId || !fullName || !phone || !message) {
      return res.status(400).json({ error: "Complete your name, phone number and enquiry message." });
    }
    const listing = await sql`
      SELECT vl.id, pc.caretaker_id
      FROM vacancy_listings vl
      JOIN units u ON u.id = vl.unit_id
      LEFT JOIN property_caretakers pc ON pc.property_id = vl.property_id AND pc.active = true
      WHERE vl.id = ${listingId}::uuid AND vl.published = true
        AND lower(u.status::text) = 'vacant'
      ORDER BY pc.assigned_at DESC
      LIMIT 1
    `;
    if (!listing.length) return res.status(404).json({ error: "This vacancy is no longer available." });
    const inserted = await sql`
      INSERT INTO vacancy_enquiries
        (listing_id, user_id, caretaker_id, full_name, phone, message, preferred_viewing)
      VALUES
        (${listingId}::uuid, ${users[0].id}, ${listing[0].caretaker_id || null}, ${fullName}, ${phone}, ${message}, ${preferredViewing})
      RETURNING id, status, created_at
    `;
    return res.status(201).json({
      enquiry: inserted[0],
      routedToCaretaker: Boolean(listing[0].caretaker_id)
    });
  } catch (error) {
    if (error.code && String(error.code).startsWith("ERR_JWT")) return res.status(401).json({ error: "Invalid or expired session" });
    console.error("Vacancy enquiry failed:", error.message);
    return res.status(500).json({ error: "Could not send your enquiry." });
  }
}
