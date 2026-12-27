import { requireUser, sendAuthError } from "../lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const { sql, user } = await requireUser(req, ["caretaker"]);
    const enquiries = await sql`
      SELECT e.id, e.full_name, e.phone, e.message, e.preferred_viewing,
             e.status, e.created_at, vl.headline, p.name AS property_name,
             u.unit_number
      FROM vacancy_enquiries e
      JOIN vacancy_listings vl ON vl.id = e.listing_id
      JOIN properties p ON p.id = vl.property_id
      JOIN units u ON u.id = vl.unit_id
      WHERE e.caretaker_id = ${user.id}
      ORDER BY e.created_at DESC
      LIMIT 100
    `;
    return res.status(200).json({ enquiries });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Caretaker enquiries lookup failed:", error.message);
    return res.status(500).json({ error: "Could not load enquiries." });
  }
}
