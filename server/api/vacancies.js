import { neon } from "@neondatabase/serverless";
import { createProfilePhotoDownload } from "../../lib/storage.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });
    const sql = neon(process.env.DATABASE_URL);
    const q = String(req.query?.q || "").trim().slice(0, 120);
    const rows = await sql`
      SELECT vl.id, vl.headline, vl.description, vl.monthly_rent, vl.bedrooms,
             p.name AS property_name, p.address, p.county, p.property_photo_key, u.unit_number,
             'available_now' AS availability_status
      FROM vacancy_listings vl
      JOIN properties p ON p.id = vl.property_id
      JOIN units u ON u.id = vl.unit_id
      JOIN landlord_subscriptions ls ON ls.landlord_id = vl.landlord_id
        AND (ls.trial_ends_at > now() OR ls.paid_through > now())
      WHERE vl.published = true
        AND u.status = 'vacant'::unit_status
        AND NOT EXISTS (
          SELECT 1 FROM tenant_invitations ti
          WHERE ti.unit_id=u.id AND ti.accepted_at IS NULL AND ti.revoked_at IS NULL AND ti.expires_at>now()
        )
        AND NOT EXISTS (
          SELECT 1
          FROM tenancies t
          WHERE t.unit_id = u.id
            AND t.actual_end_date IS NULL
            AND t.status IN ('active','notice_given')
        )
        AND (
          ${q} = ''
          OR p.name ILIKE ${'%' + q + '%'}
          OR p.address ILIKE ${'%' + q + '%'}
          OR COALESCE(p.county, '') ILIKE ${'%' + q + '%'}
        )
      ORDER BY vl.created_at DESC
      LIMIT 100
    `;
    const listings = await Promise.all(rows.map(async (row) => {
      const { property_photo_key: photoKey, ...listing } = row;
      if (!photoKey) return { ...listing, image_url: "" };
      try {
        return { ...listing, image_url: await createProfilePhotoDownload(photoKey, 3600) };
      } catch (error) {
        console.error("Could not create public property photo URL:", error.message);
        return { ...listing, image_url: "" };
      }
    }));
    return res.status(200).json({ vacancies: listings });
  } catch (error) {
    console.error("Vacancy search failed:", error.message);
    return res.status(500).json({ error: "Vacancies are temporarily unavailable." });
  }
}
