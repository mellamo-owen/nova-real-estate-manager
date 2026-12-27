import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

function authConfig() {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new Error("Authentication is not configured");
  return {
    issuer: new URL(base).origin,
    jwks: createRemoteJWKSet(new URL(base.replace(/\/$/, "") + "/.well-known/jwks.json"))
  };
}

async function requireLandlord(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const config = authConfig();
  const { payload } = await jwtVerify(token, config.jwks, { issuer: config.issuer });
  const sql = neon(process.env.DATABASE_URL);
  const users = await sql`SELECT id, role, is_active FROM app_users WHERE auth_subject = ${payload.sub} LIMIT 1`;
  if (!users.length || !users[0].is_active || users[0].role !== "landlord") return null;

  const applications = await sql`SELECT status FROM landlord_applications WHERE user_id = ${users[0].id} ORDER BY created_at DESC LIMIT 1`;
  if (applications[0]?.status !== "approved") return null;

  const subscriptions = await sql`
    SELECT s.trial_ends_at, s.paid_through,
      (SELECT COUNT(*) FROM units u JOIN properties p ON p.id=u.property_id WHERE p.landlord_id=s.landlord_id)::int AS unit_count
    FROM landlord_subscriptions s WHERE s.landlord_id=${users[0].id} LIMIT 1
  `;
  const subscription = subscriptions[0];
  const now = Date.now();
  const accessAllowed = subscription && (
    (subscription.trial_ends_at && new Date(subscription.trial_ends_at).getTime() > now) ||
    (subscription.paid_through && new Date(subscription.paid_through).getTime() > now) ||
    Number(subscription.unit_count || 0) === 0
  );
  if (!accessAllowed) return { sql, user: users[0], locked: true };
  return { sql, user: users[0], locked: false };
}

export default async function handler(req, res) {
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });

  try {
    const access = await requireLandlord(req);
    if (!access) return res.status(403).json({ error: "Approved landlord access is required." });
    if (access.locked) return res.status(402).json({ error: "Your Nova subscription has expired. Submit payment and wait for Super Admin approval to continue." });

    const { sql, user } = access;
    if (req.method === "GET") {
      const properties = await sql`
        SELECT p.id, p.name, p.address, p.county, p.status, p.created_at,
          COALESCE(u.unit_count,0)::int AS units,
          COALESCE(u.occupied_count,0)::int AS occupied,
          COALESCE(c.caretaker_names,'Unassigned') AS caretaker
        FROM properties p
        LEFT JOIN (
          SELECT property_id, COUNT(*) AS unit_count,
            COUNT(*) FILTER (WHERE status='occupied') AS occupied_count
          FROM units GROUP BY property_id
        ) u ON u.property_id=p.id
        LEFT JOIN (
          SELECT pc.property_id, STRING_AGG(DISTINCT au.full_name, ', ') AS caretaker_names
          FROM property_caretakers pc JOIN app_users au ON au.id=pc.caretaker_id
          WHERE pc.active=true GROUP BY pc.property_id
        ) c ON c.property_id=p.id
        WHERE p.landlord_id=${user.id}
        ORDER BY p.created_at DESC
      `;
      const units = await sql`
        SELECT u.id, u.unit_number, u.monthly_rent, u.bedrooms, u.floor_label, u.status,
          p.id AS property_id, p.name AS building,
          tenant.full_name AS tenant, tenant.phone
        FROM units u
        JOIN properties p ON p.id=u.property_id
        LEFT JOIN LATERAL (
          SELECT au.full_name, au.phone
          FROM tenancies t JOIN app_users au ON au.id=t.tenant_id
          WHERE t.unit_id=u.id AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given')
          ORDER BY t.start_date DESC LIMIT 1
        ) tenant ON true
        WHERE p.landlord_id=${user.id}
        ORDER BY p.name, u.unit_number
      `;
      return res.status(200).json({ properties, units });
    }

    const body = req.body || {};
    const type = String(body.type || "");
    if (type === "property") {
      const name = String(body.name || "").trim().slice(0,120);
      const address = String(body.location || "").trim().slice(0,240);
      if (name.length < 2 || address.length < 2) return res.status(400).json({ error: "Enter a property name and location." });
      const rows = await sql`
        INSERT INTO properties(landlord_id,name,address,status)
        VALUES(${user.id},${name},${address},'active')
        RETURNING id,name,address,county,status,created_at
      `;
      return res.status(201).json({ property: { ...rows[0], units: 0, occupied: 0, caretaker: "Unassigned" } });
    }

    if (type === "unit") {
      const propertyId = String(body.propertyId || "");
      const unitNumber = String(body.unitNumber || "").trim().slice(0,60);
      const monthlyRent = Number(body.monthlyRent);
      const bedrooms = body.bedrooms === "" || body.bedrooms == null ? null : Number(body.bedrooms);
      const property = await sql`SELECT id FROM properties WHERE id=${propertyId}::uuid AND landlord_id=${user.id} LIMIT 1`;
      if (!property.length) return res.status(404).json({ error: "Choose a property in your own portfolio." });
      if (!unitNumber || !Number.isFinite(monthlyRent) || monthlyRent <= 0) return res.status(400).json({ error: "Enter a unit number and a valid monthly rent." });
      if (bedrooms !== null && (!Number.isInteger(bedrooms) || bedrooms < 0 || bedrooms > 20)) return res.status(400).json({ error: "Enter a valid bedroom count." });
      const rows = await sql`
        INSERT INTO units(property_id,unit_number,monthly_rent,bedrooms,status)
        VALUES(${propertyId}::uuid,${unitNumber},${monthlyRent},${bedrooms},'vacant')
        RETURNING id,unit_number,monthly_rent,bedrooms,floor_label,status
      `;
      return res.status(201).json({ unit: { ...rows[0], property_id: propertyId } });
    }

    return res.status(400).json({ error: "Choose a supported portfolio record type." });
  } catch (error) {
    if (error.code && String(error.code).startsWith("ERR_JWT")) return res.status(401).json({ error: "Invalid or expired session." });
    if (error.code === "23505") return res.status(409).json({ error: "That unit number already exists for this property." });
    console.error("Portfolio request failed:", error.message);
    return res.status(500).json({ error: "Could not process the portfolio request." });
  }
}
