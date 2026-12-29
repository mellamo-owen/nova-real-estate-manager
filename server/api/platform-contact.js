import { requireUser, sendAuthError } from "../../lib/auth.js";
import { createProfilePhotoDownload } from "../../lib/storage.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const { sql } = await requireUser(req, ["landlord"]);
    const rows = await sql`
      SELECT full_name, profile_photo_key
      FROM app_users
      WHERE role='platform_admin'::account_role AND is_active=true
      ORDER BY updated_at DESC
      LIMIT 1
    `;
    const admin = rows[0];
    let photoUrl = "";
    if (admin?.profile_photo_key) {
      try { photoUrl = await createProfilePhotoDownload(admin.profile_photo_key); }
      catch (error) { console.warn("Administrator profile photo is unavailable:", error.message); }
    }
    return res.status(200).json({
      fullName: admin?.full_name || "Nova Super Admin",
      phone: "0723510672",
      photoUrl
    });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Administrator contact lookup failed:", error.message);
    return res.status(503).json({ error: "Administrator contact details are temporarily unavailable." });
  }
}
