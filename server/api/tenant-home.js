import { requireUser, sendAuthError } from "../../lib/auth.js";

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
      WHERE t.tenant_id=${user.id}
      ORDER BY (t.actual_end_date IS NULL) DESC,t.start_date DESC LIMIT 1
    `;
    if (!rows.length) return res.status(404).json({ error: "No active tenancy is linked to this account yet." });
    if (["active","notice_given"].includes(rows[0].status)) {
      await sql`
        INSERT INTO rent_charges(tenancy_id,period_start,period_end,due_date,amount_due,description,created_by)
        SELECT t.id,date_trunc('month',current_date)::date,(date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date,
          GREATEST(date_trunc('month',current_date)::date,t.start_date),
          ROUND(t.monthly_rent * (((date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date-GREATEST(date_trunc('month',current_date)::date,t.start_date)+1)::numeric /
            ((date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date-date_trunc('month',current_date)::date+1)),2),
          'Monthly rent',t.created_by
        FROM tenancies t WHERE t.id=${rows[0].tenancy_id} AND t.actual_end_date IS NULL
        ON CONFLICT (tenancy_id,period_start) DO NOTHING
      `;
    }
    const [charges,payments] = await Promise.all([
      sql`SELECT rc.id,rc.period_start,rc.period_end,rc.due_date,rc.amount_due,COALESCE(SUM(rp.amount) FILTER (WHERE rp.status='recorded'),0) AS amount_paid FROM rent_charges rc LEFT JOIN rent_payments rp ON rp.rent_charge_id=rc.id WHERE rc.tenancy_id=${rows[0].tenancy_id} GROUP BY rc.id ORDER BY rc.due_date DESC LIMIT 24`,
      sql`SELECT rp.id,rp.amount,rp.method,rp.payment_reference,rp.received_on,rp.status,rc.period_start FROM rent_payments rp LEFT JOIN rent_charges rc ON rc.id=rp.rent_charge_id WHERE rp.tenancy_id=${rows[0].tenancy_id} ORDER BY rp.received_on DESC LIMIT 50`
    ]);
    return res.status(200).json({ tenancy: rows[0], charges, payments });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Tenant workspace lookup failed:", error.message);
    return res.status(500).json({ error: "Could not load your tenant workspace." });
  }
}
