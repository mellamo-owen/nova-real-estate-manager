import { requireIdentity, sendAuthError } from "../../lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Cache-Control", "private, no-store, max-age=0");

  try {
    const { sql, authUser, payload } = await requireIdentity(req);
    const email = String(authUser.email || "").trim().toLowerCase();
    const adminEmail = String(process.env.NOVA_SUPER_ADMIN_EMAIL || "").trim().toLowerCase();

    let rows = await sql`
      SELECT id, full_name, email, phone, role, is_active, profile_photo_key
      FROM app_users
      WHERE auth_subject = ${payload.sub}
      LIMIT 1
    `;

    if (adminEmail && email === adminEmail) {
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
    if (sendAuthError(res, error)) return;
    console.error("Profile lookup failed:", error.message);
    return res.status(503).json({ error: "Unable to load your account" });
  }
}
