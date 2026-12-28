import { requireUser, sendAuthError } from "../lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const { sql, user } = await requireUser(req, ["tenant"]);
    const rows = await sql`
      SELECT t.id AS tenancy_id,t.start_date,t.expected_end_date,t.monthly_rent,t.deposit_amount,t.status,
        u.unit_number,u.bedrooms,u.floor_label,p.name AS property_name,p.address,p.county,
        landlord.full_name AS landlord_name,landlord.email AS landlord_email,landlord.phone AS landlord_phone,
        caretaker.full_name AS caretaker_name,caretaker.email AS caretaker_email,caretaker.phone AS caretaker_phone
      FROM tenancies t
      JOIN units u ON u.id=t.unit_id
      JOIN properties p ON p.id=u.property_id
      JOIN app_users landlord ON landlord.id=p.landlord_id
      LEFT JOIN LATERAL (
        SELECT au.full_name,au.email,au.phone
        FROM property_caretakers pc JOIN app_users au ON au.id=pc.caretaker_id
        WHERE pc.property_id=p.id AND pc.active=true
        ORDER BY pc.assigned_at DESC LIMIT 1
      ) caretaker ON true
      WHERE t.tenant_id=${user.id} AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given')
      ORDER BY t.start_date DESC LIMIT 1
    `;
    if (!rows.length) return res.status(404).json({ error: "No active tenancy is linked to this account yet." });
    return res.status(200).json({ tenancy: rows[0] });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Tenant workspace lookup failed:", error.message);
    return res.status(500).json({ error: "Could not load your tenant workspace." });
  }
}
