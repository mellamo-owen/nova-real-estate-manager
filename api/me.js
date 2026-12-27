import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

const getJwks = () => {
  const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!authBaseUrl) throw new Error("Authentication is not configured");
  return createRemoteJWKSet(new URL(`${authBaseUrl.replace(/\/$/, "")}/.well-known/jwks.json`));
};

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const authorization = req.headers.authorization || "";
  if (!authorization.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const token = authorization.slice(7).trim();
    if (!token) return res.status(401).json({ error: "Authentication required" });

    const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
    if (!authBaseUrl || !process.env.DATABASE_URL) {
      return res.status(503).json({ error: "Backend is not configured" });
    }

    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: new URL(authBaseUrl).origin
    });

    if (typeof payload.sub !== "string" || !payload.sub) {
      return res.status(401).json({ error: "Invalid authentication token" });
    }

    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      SELECT id, full_name, email, phone, role, is_active
      FROM app_users
      WHERE auth_subject = ${payload.sub}
      LIMIT 1
    `;

    if (!rows.length || !rows[0].is_active) {
      return res.status(403).json({
        error: "Your account has not been provisioned. Contact the platform administrator.",
        code: "profile_not_provisioned"
      });
    }

    const profile = rows[0];
    return res.status(200).json({
      user: {
        id: profile.id,
        fullName: profile.full_name,
        email: profile.email,
        phone: profile.phone,
        role: profile.role
      }
    });
  } catch (error) {
    if (error.code && String(error.code).startsWith("ERR_JWT")) {
      return res.status(401).json({ error: "Invalid or expired session" });
    }
    console.error("Profile lookup failed:", error.message);
    return res.status(503).json({ error: "Unable to load your account" });
  }
}
