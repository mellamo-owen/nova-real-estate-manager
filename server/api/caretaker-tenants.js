import { createHash, randomBytes } from "node:crypto";
import { requireUser, sendAuthError } from "../../lib/auth.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const { sql, user } = await requireUser(req, ["caretaker"]);

    if (req.method === "GET") {
      const [properties, units, tenants, invitations] = await Promise.all([
        sql`
          SELECT p.id, p.name, p.address
          FROM property_caretakers pc JOIN properties p ON p.id=pc.property_id
          WHERE pc.caretaker_id=${user.id} AND pc.active=true
          ORDER BY p.name
        `,
        sql`
          SELECT u.id, u.property_id, u.unit_number, u.monthly_rent, u.bedrooms, p.name AS property_name
          FROM units u JOIN properties p ON p.id=u.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          WHERE pc.caretaker_id=${user.id} AND pc.active=true AND u.status='vacant'
            AND NOT EXISTS (SELECT 1 FROM tenancies t WHERE t.unit_id=u.id AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given'))
            AND NOT EXISTS (SELECT 1 FROM tenant_invitations ti WHERE ti.unit_id=u.id AND ti.accepted_at IS NULL AND ti.revoked_at IS NULL AND ti.expires_at>now())
          ORDER BY p.name,u.unit_number
        `,
        sql`
          SELECT t.id AS tenancy_id, t.start_date, t.monthly_rent, t.deposit_amount, t.status,
            au.id AS tenant_id, au.full_name, au.email, au.phone,
            u.unit_number, p.id AS property_id, p.name AS property_name
          FROM tenancies t JOIN app_users au ON au.id=t.tenant_id
          JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          WHERE pc.caretaker_id=${user.id} AND pc.active=true
            AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given')
          ORDER BY p.name,u.unit_number
        `,
        sql`
          SELECT ti.id, ti.email, ti.full_name, ti.phone, ti.start_date, ti.monthly_rent,
            ti.deposit_amount, ti.expires_at, u.unit_number, p.name AS property_name
          FROM tenant_invitations ti JOIN units u ON u.id=ti.unit_id JOIN properties p ON p.id=ti.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          WHERE pc.caretaker_id=${user.id} AND pc.active=true
            AND ti.accepted_at IS NULL AND ti.revoked_at IS NULL AND ti.expires_at>now()
          ORDER BY ti.created_at DESC
        `
      ]);
      return res.status(200).json({ properties, units, tenants, invitations });
    }

    if (req.method === "POST") {
      const body = req.body || {};
      const propertyId = String(body.propertyId || "");
      const unitId = String(body.unitId || "");
      const fullName = String(body.fullName || "").trim().slice(0,160);
      const email = String(body.email || "").trim().toLowerCase().slice(0,254);
      const phone = String(body.phone || "").trim().slice(0,40);
      const startDate = String(body.startDate || "");
      const monthlyRent = Number(body.monthlyRent);
      const depositAmount = Number(body.depositAmount || 0);
      if (!/^[0-9a-f-]{36}$/i.test(propertyId) || !/^[0-9a-f-]{36}$/i.test(unitId)) return res.status(400).json({ error: "Choose a valid property and vacant unit." });
      if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.length < 7) return res.status(400).json({ error: "Enter the tenant's name, valid email and phone number." });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || Number.isNaN(new Date(startDate + "T00:00:00Z").getTime()) || new Date(startDate + "T00:00:00Z").toISOString().slice(0,10) !== startDate || !Number.isFinite(monthlyRent) || monthlyRent <= 0 || monthlyRent > 1000000000 || !Number.isFinite(depositAmount) || depositAmount < 0 || depositAmount > 1000000000) return res.status(400).json({ error: "Enter a valid tenancy start date, monthly rent and deposit." });

      const scope = await sql`
        SELECT u.id
        FROM units u JOIN properties p ON p.id=u.property_id
        JOIN property_caretakers pc ON pc.property_id=p.id
        WHERE u.id=${unitId}::uuid AND p.id=${propertyId}::uuid
          AND pc.caretaker_id=${user.id} AND pc.active=true
        LIMIT 1
      `;
      if (!scope.length) return res.status(404).json({ error: "That unit is not in one of your assigned properties." });

      const existingTenant = await sql`SELECT id,role,is_active FROM app_users WHERE lower(email)=${email} LIMIT 1`;
      if (existingTenant.length && !existingTenant[0].is_active) return res.status(403).json({ error: "That account is inactive and cannot be invited." });
      if (existingTenant.length && !["regular_user","tenant"].includes(existingTenant[0].role)) {
        return res.status(409).json({ error: "That email belongs to an account type that cannot be converted into a tenant account." });
      }
      if (existingTenant.length) {
        const current = await sql`SELECT id FROM tenancies WHERE tenant_id=${existingTenant[0].id} AND actual_end_date IS NULL AND status IN ('active','notice_given') LIMIT 1`;
        if (current.length) return res.status(409).json({ error: "This account already has an active tenancy. Contact the tenant before creating another." });
      }

      await sql`UPDATE tenant_invitations SET revoked_at=now() WHERE (unit_id=${unitId}::uuid OR lower(email)=${email}) AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at<=now()`;
      const token = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const rows = await sql`
        WITH eligible_unit AS (
          SELECT u.id
          FROM units u
          JOIN properties p ON p.id=u.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          WHERE u.id=${unitId}::uuid AND p.id=${propertyId}::uuid
            AND pc.caretaker_id=${user.id} AND pc.active=true
            AND u.status='vacant'::unit_status
            AND NOT EXISTS (
              SELECT 1 FROM tenancies t
              WHERE t.unit_id=u.id AND t.actual_end_date IS NULL
                AND t.status IN ('active'::tenancy_status,'notice_given'::tenancy_status)
            )
            AND NOT EXISTS (
              SELECT 1 FROM tenant_invitations ti
              WHERE (ti.unit_id=u.id OR lower(ti.email)=${email})
                AND ti.accepted_at IS NULL AND ti.revoked_at IS NULL AND ti.expires_at>now()
            )
          FOR UPDATE OF u
        ),
        created AS (
          INSERT INTO tenant_invitations(property_id,unit_id,invited_by,email,full_name,phone,start_date,monthly_rent,deposit_amount,token_hash,expires_at)
          SELECT ${propertyId}::uuid,eligible_unit.id,${user.id},${email},${fullName},${phone},${startDate}::date,${monthlyRent},${depositAmount},${tokenHash},now()+interval '7 days'
          FROM eligible_unit
          RETURNING id,expires_at
        )
        SELECT id,expires_at FROM created
      `; 
      if (!rows.length) return res.status(409).json({ error: "This unit is occupied, has an active tenancy, or already has a pending invitation. Refresh the tenant list and choose another vacant unit." });
      return res.status(201).json({
        invitation: rows[0],
        invitePath: "/?tenantInvite=" + encodeURIComponent(token) + "&tenantEmail=" + encodeURIComponent(email)
      });
    }

    if (req.method === "PATCH") {
      const id = String((req.body || {}).invitationId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: "Choose a valid invitation." });
      const revoked = await sql`
        UPDATE tenant_invitations ti SET revoked_at=now()
        WHERE ti.id=${id}::uuid AND ti.accepted_at IS NULL AND ti.revoked_at IS NULL
          AND EXISTS (SELECT 1 FROM property_caretakers pc WHERE pc.property_id=ti.property_id AND pc.caretaker_id=${user.id} AND pc.active=true)
        RETURNING ti.id
      `;
      if (!revoked.length) return res.status(404).json({ error: "The invitation is no longer pending or is outside your assigned properties." });
      return res.status(200).json({ revoked: true });
    }

    res.setHeader("Allow", "GET, POST, PATCH");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    if (error.code === "23505") return res.status(409).json({ error: "This unit already has a pending tenant invitation." });
    console.error("Caretaker tenant request failed:", error.message);
    return res.status(500).json({ error: "Could not process the tenant request." });
  }
}
