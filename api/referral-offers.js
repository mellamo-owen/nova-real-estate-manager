import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

async function getUser(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\\s+/i, "").trim();
  if (!token) return null;
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new Error("Authentication is not configured");
  const { payload } = await jwtVerify(token, createRemoteJWKSet(new URL(base.replace(/\\/$/, "") + "/.well-known/jwks.json")), { issuer: new URL(base).origin });
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`SELECT id, role, is_active FROM app_users WHERE auth_subject=${payload.sub} LIMIT 1`;
  if (!rows.length || !rows[0].is_active) return null;
  return { sql, user: rows[0] };
}

export default async function handler(req, res) {
  if (!["GET", "POST", "PATCH"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, PATCH");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });
  try {
    const access = req.headers.authorization ? await getUser(req) : null;
    if (req.headers.authorization && !access) return res.status(401).json({ error: "Sign in again to continue." });
    if (req.method === "GET") {
      if (access?.user.role === "platform_admin") {
        const offers = await access.sql`SELECT id,title,details,coupon_code,reward_text,starts_at,expires_at,is_active,created_at FROM referral_offers ORDER BY created_at DESC`;
        return res.status(200).json({ offers });
      }
      const sql = neon(process.env.DATABASE_URL);
      const offers = await sql`SELECT id,title,details,coupon_code,reward_text,starts_at,expires_at FROM referral_offers WHERE is_active=true AND starts_at<=now() AND expires_at>now() ORDER BY created_at DESC LIMIT 6`;
      return res.status(200).json({ offers });
    }
    if (!access || access.user.role !== "platform_admin") return res.status(403).json({ error: "Super Admin access is required." });

    if (req.method === "POST") {
      const body = req.body || {};
      const title = String(body.title || "").trim().slice(0,100);
      const details = String(body.details || "").trim().slice(0,500);
      const couponCode = String(body.couponCode || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g,"").slice(0,32);
      const rewardText = String(body.rewardText || "").trim().slice(0,160);
      const rawExpiry = String(body.expiresAt || "");
      const expiresAt = new Date(/^\\d{4}-\\d{2}-\\d{2}$/.test(rawExpiry) ? rawExpiry + "T23:59:59.999Z" : rawExpiry);
      if (title.length < 4 || details.length < 10 || couponCode.length < 4 || rewardText.length < 3 || !Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) {
        return res.status(400).json({ error: "Enter a clear offer, coupon code, reward details and a future expiry date." });
      }
      const rows = await access.sql`INSERT INTO referral_offers(title,details,coupon_code,reward_text,expires_at,created_by) VALUES(${title},${details},${couponCode},${rewardText},${expiresAt.toISOString()},${access.user.id}) RETURNING id,title,details,coupon_code,reward_text,starts_at,expires_at,is_active,created_at`;
      return res.status(201).json({ offer: rows[0] });
    }

    const body = req.body || {};
    const id = String(body.id || "");
    if (!id) return res.status(400).json({ error: "Offer ID is required." });
    const rows = await access.sql`UPDATE referral_offers SET is_active=${Boolean(body.isActive)},updated_at=now() WHERE id=${id}::uuid RETURNING id,is_active`;
    if (!rows.length) return res.status(404).json({ error: "Referral offer not found." });
    return res.status(200).json({ offer: rows[0] });
  } catch (error) {
    if (error.code && String(error.code).startsWith("ERR_JWT")) return res.status(401).json({ error: "Invalid or expired session." });
    if (error.code === "23505") return res.status(409).json({ error: "That coupon code is already in use." });
    console.error("Referral offer request failed:", error.message);
    return res.status(500).json({ error: "Could not process referral offer." });
  }
}
