import { requireUser, sendAuthError } from "../../lib/auth.js";

const uuidPattern = /^[0-9a-f-]{36}$/i;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const { sql, user } = await requireUser(req);

    if (req.method === "GET") {
      if (user.role === "caretaker") {
        const [units, requests] = await Promise.all([
          sql`
            SELECT u.id,u.unit_number,u.status,p.id AS property_id,p.name AS property_name
            FROM units u
            JOIN properties p ON p.id=u.property_id
            JOIN property_caretakers pc ON pc.property_id=p.id
            WHERE pc.caretaker_id=${user.id} AND pc.active=true
            ORDER BY p.name,u.unit_number
          `,
          sql`
            SELECT mr.id,mr.title,mr.description,mr.status,mr.resolution_notes,mr.created_at,
              u.unit_number,p.name AS property_name
            FROM maintenance_requests mr
            JOIN units u ON u.id=mr.unit_id
            JOIN properties p ON p.id=u.property_id
            WHERE mr.reported_by=${user.id}
              AND EXISTS (SELECT 1 FROM property_caretakers pc WHERE pc.property_id=p.id AND pc.caretaker_id=${user.id} AND pc.active=true)
            ORDER BY mr.created_at DESC LIMIT 100
          `
        ]);
        return res.status(200).json({ units, requests });
      }

      if (user.role === "landlord") {
        const requests = await sql`
          SELECT mr.id,mr.title,mr.description,mr.status,mr.resolution_notes,mr.created_at,
            u.unit_number,p.name AS property_name,reporter.full_name AS reporter_name
          FROM maintenance_requests mr
          JOIN units u ON u.id=mr.unit_id
          JOIN properties p ON p.id=u.property_id
          JOIN app_users reporter ON reporter.id=mr.reported_by
          WHERE p.landlord_id=${user.id}
          ORDER BY CASE mr.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'resolved' THEN 2 ELSE 3 END,
            mr.created_at DESC LIMIT 200
        `;
        return res.status(200).json({ requests });
      }
      return res.status(403).json({ error: "Only landlords and assigned caretakers can access service requests." });
    }

    if (req.method === "POST" && user.role === "caretaker") {
      const body = req.body || {};
      const unitId = String(body.unitId || "");
      const title = String(body.title || "").trim().slice(0,160);
      const description = String(body.description || "").trim().slice(0,2000);
      if (!uuidPattern.test(unitId)) return res.status(400).json({ error: "Choose a valid unit." });
      if (title.length < 3 || description.length < 5) return res.status(400).json({ error: "Enter the service required and describe the issue." });
      const rows = await sql`
        INSERT INTO maintenance_requests(unit_id,tenancy_id,reported_by,title,description)
        SELECT u.id,active_tenancy.id,${user.id},${title},${description}
        FROM units u
        JOIN properties p ON p.id=u.property_id
        JOIN property_caretakers pc ON pc.property_id=p.id
        LEFT JOIN LATERAL (
          SELECT t.id FROM tenancies t
          WHERE t.unit_id=u.id AND t.actual_end_date IS NULL
            AND t.status IN ('active'::tenancy_status,'notice_given'::tenancy_status)
          ORDER BY t.start_date DESC LIMIT 1
        ) active_tenancy ON true
        WHERE u.id=${unitId}::uuid AND pc.caretaker_id=${user.id} AND pc.active=true
        RETURNING id,title,status,created_at
      `;
      if (!rows.length) return res.status(404).json({ error: "That unit is not in one of your assigned properties." });
      return res.status(201).json({ request: rows[0] });
    }

    if (req.method === "PATCH" && user.role === "landlord") {
      const body = req.body || {};
      const requestId = String(body.requestId || "");
      const status = String(body.status || "");
      const notes = String(body.resolutionNotes || "").trim().slice(0,1200);
      if (!uuidPattern.test(requestId) || !["open","in_progress","resolved","closed"].includes(status)) {
        return res.status(400).json({ error: "Choose a valid service request and status." });
      }
      const rows = await sql`
        UPDATE maintenance_requests mr
        SET status=${status}::maintenance_status,
            resolution_notes=${notes || null},
            updated_at=now()
        FROM units u JOIN properties p ON p.id=u.property_id
        WHERE mr.id=${requestId}::uuid AND mr.unit_id=u.id AND p.landlord_id=${user.id}
        RETURNING mr.id,mr.status,mr.resolution_notes,mr.updated_at
      `;
      if (!rows.length) return res.status(404).json({ error: "That service request was not found in your property portfolio." });
      return res.status(200).json({ request: rows[0] });
    }

    res.setHeader("Allow","GET, POST, PATCH");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    if (sendAuthError(res,error)) return;
    console.error("Service request failed:",error.message);
    return res.status(500).json({ error: "Could not process the service request." });
  }
}
