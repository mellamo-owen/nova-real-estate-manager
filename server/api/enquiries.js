import { requireUser, sendAuthError } from "../../lib/auth.js";



export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });
    const { sql, user } = await requireUser(req, ["regular_user"]);

    const body = req.body || {};
    const enquiryType = body.enquiryType === "sale" ? "sale" : "rental";
    const propertyId = String(body.propertyId || "");
    const listingId = String(body.listingId || "");
    const fullName = String(body.fullName || "").trim().slice(0, 160);
    const phone = String(body.phone || "").trim().slice(0, 40);
    const message = String(body.message || "").trim().slice(0, 1200);
    const preferredViewing = body.preferredViewing ? String(body.preferredViewing) : null;
    if (!fullName || !phone || !message) {
      return res.status(400).json({ error: "Complete your name, phone number and enquiry message." });
    }
    if (enquiryType === "sale") {
      if (!/^[0-9a-f-]{36}$/i.test(propertyId)) return res.status(400).json({ error: "Choose a valid property sale listing." });
      const saleLead = await sql`
        INSERT INTO property_sale_enquiries(property_id,landlord_id,user_id,full_name,phone,message)
        SELECT p.id,p.landlord_id,${user.id},${fullName},${phone},${message}
        FROM properties p
        JOIN landlord_applications la ON la.user_id=p.landlord_id AND la.status='approved'
        JOIN landlord_subscriptions ls ON ls.landlord_id=p.landlord_id AND (ls.trial_ends_at>now() OR ls.paid_through>now())
        WHERE p.id=${propertyId}::uuid AND p.sale_enabled=true AND p.status='active'
        RETURNING id,created_at
      `;
      if (!saleLead.length) return res.status(404).json({ error: "This sale listing is no longer available." });
      return res.status(201).json({ enquiry: saleLead[0], routedToLandlord: true });
    }
    if (!/^[0-9a-f-]{36}$/i.test(listingId)) {
      return res.status(400).json({ error: "Choose a valid vacancy listing." });
    }
    if (preferredViewing && (!/^\d{4}-\d{2}-\d{2}$/.test(preferredViewing) ||
      Number.isNaN(new Date(preferredViewing + "T00:00:00Z").getTime()) ||
      new Date(preferredViewing + "T00:00:00Z").toISOString().slice(0, 10) !== preferredViewing)) {
      return res.status(400).json({ error: "Choose a valid preferred viewing date." });
    }
    const inserted = await sql`
      WITH available AS (
        SELECT vl.id,
          (SELECT pc.caretaker_id
           FROM property_caretakers pc
           WHERE pc.property_id = vl.property_id AND pc.active = true
           ORDER BY pc.assigned_at DESC
           LIMIT 1) AS caretaker_id
        FROM vacancy_listings vl
        JOIN units u ON u.id = vl.unit_id
        JOIN landlord_subscriptions ls ON ls.landlord_id = vl.landlord_id
          AND (ls.trial_ends_at > now() OR ls.paid_through > now())
        WHERE vl.id = ${listingId}::uuid
          AND vl.published = true
          AND u.status = 'vacant'
          AND NOT EXISTS (
            SELECT 1 FROM tenant_invitations ti
            WHERE ti.unit_id = u.id
              AND ti.accepted_at IS NULL
              AND ti.revoked_at IS NULL
              AND ti.expires_at > now()
          )
          AND NOT EXISTS (
            SELECT 1 FROM tenancies t
            WHERE t.unit_id = u.id
              AND t.actual_end_date IS NULL
              AND t.status IN ('active', 'notice_given')
          )
        FOR UPDATE OF u
      )
      INSERT INTO vacancy_enquiries
        (listing_id, user_id, caretaker_id, full_name, phone, message, preferred_viewing)
      SELECT id, ${user.id}, caretaker_id, ${fullName}, ${phone}, ${message}, ${preferredViewing}::date
      FROM available
      RETURNING id, status, created_at, caretaker_id
    `;
    if (!inserted.length) return res.status(404).json({ error: "This vacancy is no longer available." });
    return res.status(201).json({
      enquiry: { id: inserted[0].id, status: inserted[0].status, created_at: inserted[0].created_at },
      routedToCaretaker: Boolean(inserted[0].caretaker_id)
    });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Vacancy enquiry failed:", error.message);
    return res.status(500).json({ error: "Could not send your enquiry." });
  }
}
