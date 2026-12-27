import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

const getJwks = () => {
  const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!authBaseUrl) throw new Error("Authentication is not configured");
  return createRemoteJWKSet(new URL(\`\${authBaseUrl.replace(/\/$/, "")}/.well-known/jwks.json\`));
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
    const authRows = await sql`
      SELECT id, name, email, "emailVerified"
      FROM neon_auth."user"
      WHERE id = ${payload.sub}::uuid
      LIMIT 1
    `;

    if (!authRows.length || authRows[0].emailVerified !== true) {
      return res.status(403).json({
        error: "Verify your email address before accessing Nova.",
        code: "email_not_verified"
      });
    }

    const authUser = authRows[0];
    const email = String(authUser.email || "").trim().toLowerCase();
    const adminEmail = String(process.env.NOVA_SUPER_ADMIN_EMAIL || "").trim().toLowerCase();

    let rows = await sql`
      SELECT id, full_name, email, phone, role, is_active
      FROM app_users
      WHERE auth_subject = ${payload.sub}
      LIMIT 1
    `;

    if (!rows.length && adminEmail && email === adminEmail) {
      rows = await sql`
        INSERT INTO app_users (auth_subject, full_name, email, role, is_active)
        VALUES (${payload.sub}, ${authUser.name || "Nova Super Admin"}, ${email}, 'platform_admin', true)
        ON CONFLICT (auth_subject) DO UPDATE
          SET email = EXCLUDED.email, role = 'platform_admin', is_active = true, updated_at = now()
        RETURNING id, full_name, email, phone, role, is_active
      `;
    }

    if (!rows.length) {
      return res.status(403).json({
        error: "Your Nova profile has not been registered yet.",
        code: "profile_not_provisioned"
      });
    }

    const profile = rows[0];
    if (!profile.is_active) {
      return res.status(403).json({ error: "This account is currently inactive." });
    }

    let applicationStatus = null;
    if (profile.role === "landlord") {
      const applications = await sql`
        SELECT status, due_at
        FROM landlord_applications
        WHERE user_id = ${profile.id}
        ORDER BY created_at DESC
        LIMIT 1
      `;
      applicationStatus = applications[0]?.status || "missing";
    }

    return res.status(200).json({
      user: {
        id: profile.id,
        fullName: profile.full_name,
        email: profile.email,
        role: profile.role,
        applicationStatus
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
