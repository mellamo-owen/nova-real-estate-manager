import { neon } from "@neondatabase/serverless";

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
             p.name AS property_name, p.address, p.county, u.unit_number,
             CASE WHEN lower(u.status::text) = 'vacant' THEN 'available_now'
                  ELSE 'available_soon' END AS availability_status,
             CASE WHEN lower(u.status::text) = 'vacant' THEN NULL
                  ELSE moveout.requested_move_out_date END AS expected_available_date
      FROM vacancy_listings vl
      JOIN properties p ON p.id = vl.property_id
      JOIN units u ON u.id = vl.unit_id
      LEFT JOIN LATERAL (
        SELECT mor.requested_move_out_date, mor.status
        FROM tenancies t
        JOIN move_out_requests mor ON mor.tenancy_id = t.id
        WHERE t.unit_id = u.id
          AND lower(mor.status::text) IN ('requested', 'inspection_pending', 'under_review')
        ORDER BY mor.created_at DESC
        LIMIT 1
      ) moveout ON true
      WHERE vl.published = true
        AND (
          lower(u.status::text) = 'vacant'
          OR (lower(u.status::text) = 'occupied' AND moveout.status IS NOT NULL)
        )
        AND (
          ${q} = ''
          OR p.name ILIKE ${'%' + q + '%'}
          OR p.address ILIKE ${'%' + q + '%'}
          OR COALESCE(p.county, '') ILIKE ${'%' + q + '%'}
        )
      ORDER BY CASE WHEN lower(u.status::text) = 'vacant' THEN 0 ELSE 1 END,
               vl.created_at DESC
      LIMIT 100
    `;
    return res.status(200).json({ vacancies: rows });
  } catch (error) {
    console.error("Vacancy search failed:", error.message);
    return res.status(500).json({ error: "Vacancies are temporarily unavailable." });
  }
}
