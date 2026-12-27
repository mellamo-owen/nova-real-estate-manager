import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

const authBaseUrl = () => process.env.NEON_AUTH_BASE_URL;
const jwks = () => createRemoteJWKSet(new URL(`${authBaseUrl().replace(/\/$/, "")}/.well-known/jwks.json`));

export default async function handler(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow","POST"); return res.status(405).json({error:"Method not allowed"}); }
  try {
    const base = authBaseUrl();
    if (!base || !process.env.DATABASE_URL) return res.status(503).json({error:"Backend is not configured"});
    const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i,"");
    if (!bearer) return res.status(401).json({error:"Sign in is required"});
    const {payload} = await jwtVerify(bearer,jwks(),{issuer:new URL(base).origin});
    if (!payload.sub) return res.status(401).json({error:"Invalid session"});
    const sql = neon(process.env.DATABASE_URL);
    const authRows = await sql`SELECT id, name, email, "emailVerified" FROM neon_auth."user" WHERE id = ${payload.sub} LIMIT 1`;
    if (!authRows.length || !authRows[0].emailVerified) return res.status(403).json({error:"Verify your email address before completing registration."});
    const authUser = authRows[0];
    const existing = await sql`SELECT id, role FROM app_users WHERE auth_subject = ${payload.sub} LIMIT 1`;
    if (existing.length) return res.status(200).json({registered:true,role:existing[0].role});
    const body = req.body || {};
    const isBootstrapAdmin = String(authUser.email).toLowerCase() === String(process.env.NOVA_SUPER_ADMIN_EMAIL || "").toLowerCase();
    const accountType = isBootstrapAdmin ? "platform_admin" : body.accountType;
    if (!isBootstrapAdmin && !["landlord","regular_user"].includes(accountType)) return res.status(400).json({error:"Choose Landlord or Regular User."});
    const fullName = String(body.fullName || authUser.name || "").trim().slice(0,160);
    const phone = String(body.phone || "").trim().slice(0,40);
    if (!fullName) return res.status(400).json({error:"Enter your full name."});
    const location = String(body.location || "").trim().slice(0,160);
    if (accountType === "landlord" && !/^\+?[0-9\s()-]{9,18}$/.test(phone)) return res.status(400).json({error:"Enter a valid phone number for landlord verification."});
    if (accountType === "landlord" && !location) return res.status(400).json({error:"Enter the town or estate where your properties are located."});
    const inserted = await sql`
      INSERT INTO app_users (auth_subject, full_name, email, phone, role, is_active)
      VALUES (${payload.sub},${fullName},${authUser.email},${phone || null},${accountType}::account_role,true)
      RETURNING id, role
    `;
    if (accountType === "landlord") {
      await sql`INSERT INTO landlord_applications (user_id, phone, property_portfolio, location, message) VALUES (${inserted[0].id},${phone},${String(body.propertyPortfolio || "").trim().slice(0,500) || null},${location},${String(body.message || "").trim().slice(0,1200) || null})`;
    }
    return res.status(201).json({registered:true,role:inserted[0].role,applicationStatus:accountType === "landlord" ? "pending" : null});
  } catch (error) {
    if (error.code && String(error.code).startsWith("ERR_JWT")) return res.status(401).json({error:"Session expired. Please sign in again."});
    console.error("Registration failed:",error.message);
    return res.status(500).json({error:"Could not complete registration."});
  }
}
