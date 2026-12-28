import { createHash, randomBytes } from "node:crypto";
import { requireUser, sendAuthError } from "../../lib/auth.js";

async function landlordAccess(req) {
  const { sql, user } = await requireUser(req, ["landlord"]);
  const application = await sql`SELECT status FROM landlord_applications WHERE user_id = ${user.id} ORDER BY created_at DESC LIMIT 1`;
  if (application[0]?.status !== "approved") return null;
  const subscription = await sql`
    SELECT trial_ends_at, paid_through,
      (SELECT COUNT(*) FROM units u JOIN properties p ON p.id=u.property_id WHERE p.landlord_id=${user.id})::int AS unit_count
    FROM landlord_subscriptions WHERE landlord_id=${user.id} LIMIT 1
  `;
  const plan = subscription[0];
  const now = Date.now();
  const allowed = plan && (
    (plan.trial_ends_at && new Date(plan.trial_ends_at).getTime() > now) ||
    (plan.paid_through && new Date(plan.paid_through).getTime() > now) ||
    Number(plan.unit_count || 0) === 0
  );
  if (!allowed) return { sql, user, locked: true };
  return { sql, user, locked: false };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (!["GET", "POST", "PATCH"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, PATCH");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const access = await landlordAccess(req);
    if (!access) return res.status(403).json({ error: "Approved landlord access is required." });
    if (access.locked) return res.status(402).json({ error: "Your subscription must be active to manage caretaker access." });
    const { sql, user } = access;

    if (req.method === "GET") {
      const [assignments, invitations] = await Promise.all([
        sql`
          SELECT pc.id, pc.property_id, pc.assigned_at, p.name AS property_name,
                 au.id AS caretaker_id, au.full_name, au.email, au.phone, au.profile_photo_key
          FROM property_caretakers pc
          JOIN properties p ON p.id=pc.property_id
          JOIN app_users au ON au.id=pc.caretaker_id
          WHERE p.landlord_id=${user.id} AND pc.active=true
          ORDER BY p.name, au.full_name
        `,
        sql`
          SELECT ci.id, ci.email, ci.full_name, ci.property_id, p.name AS property_name,
                 ci.expires_at, ci.created_at
          FROM caretaker_invitations ci
          JOIN properties p ON p.id=ci.property_id
          WHERE p.landlord_id=${user.id}
            AND ci.accepted_at IS NULL AND ci.revoked_at IS NULL AND ci.expires_at > now()
          ORDER BY ci.created_at DESC
        `
      ]);
      return res.status(200).json({ assignments, invitations });
    }

    if (req.method === "POST") {
      const email = String(req.body?.email || "").trim().toLowerCase().slice(0, 254);
      const fullName = String(req.body?.fullName || "").trim().slice(0, 160) || null;
      const propertyId = String(req.body?.propertyId || "");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "Enter a valid caretaker email address." });
      }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(propertyId)) {
        return res.status(400).json({ error: "Choose a valid property from your portfolio." });
      }
      const property = await sql`
        SELECT id, name FROM properties WHERE id=${propertyId}::uuid AND landlord_id=${user.id} LIMIT 1
      `;
      if (!property.length) return res.status(404).json({ error: "Choose a property in your own portfolio." });

      const existingUser = await sql`SELECT id, role, is_active FROM app_users WHERE lower(email)=${email} LIMIT 1`;
      if (existingUser.length && !existingUser[0].is_active) return res.status(403).json({ error: "This Nova account is inactive and cannot accept an invitation." });
      if (existingUser.length && !["regular_user", "caretaker"].includes(existingUser[0].role)) {
        return res.status(409).json({ error: "This email is already assigned to a different Nova account type." });
      }
      const existingAssignment = existingUser.length ? await sql`
        SELECT id FROM property_caretakers
        WHERE property_id=${propertyId}::uuid AND caretaker_id=${existingUser[0].id} AND active=true LIMIT 1
      ` : [];
      if (existingAssignment.length) return res.status(409).json({ error: "This person is already assigned to that property." });

      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      const invitation = await sql`
        INSERT INTO caretaker_invitations(property_id, invited_by, email, full_name, token_hash)
        VALUES(${propertyId}::uuid,${user.id},${email},${fullName},${tokenHash})
        ON CONFLICT (property_id, lower(email)) WHERE accepted_at IS NULL AND revoked_at IS NULL
        DO UPDATE SET invited_by=EXCLUDED.invited_by, full_name=EXCLUDED.full_name,
          token_hash=EXCLUDED.token_hash, expires_at=now()+interval '7 days', created_at=now()
        RETURNING id, expires_at
      `;
      return res.status(201).json({
        invitation: invitation[0],
        propertyName: property[0].name,
        invitePath: "/?caretakerInvite=" + encodeURIComponent(rawToken) + "&caretakerEmail=" + encodeURIComponent(email)
      });
    }

    const assignmentId = String(req.body?.assignmentId || "");
    if (assignmentId) {
      if (!/^[0-9a-f-]{36}$/i.test(assignmentId)) return res.status(400).json({ error: "A valid assignment ID is required." });
      const deactivated = await sql`
        WITH changed AS (
          UPDATE property_caretakers pc SET active=false
          FROM properties p
          WHERE pc.id=${assignmentId}::uuid AND pc.property_id=p.id
            AND p.landlord_id=${user.id} AND pc.active=true
          RETURNING pc.id
        ),
        audit AS (
          INSERT INTO audit_events(actor_id,entity_type,entity_id,action,details)
          SELECT ${user.id},'caretaker_assignment',changed.id,'caretaker_access_removed','{}'::jsonb
          FROM changed RETURNING id
        )
        SELECT id FROM changed
      `;
      if (!deactivated.length) return res.status(404).json({ error: "Active caretaker assignment not found." });
      return res.status(200).json({ deactivated: true });
    }
    const invitationId = String(req.body?.invitationId || "");
    if (!/^[0-9a-f-]{36}$/i.test(invitationId)) return res.status(400).json({ error: "A valid invitation ID is required." });
    const revoked = await sql`
      UPDATE caretaker_invitations ci SET revoked_at=now()
      FROM properties p
      WHERE ci.id=${invitationId}::uuid AND ci.property_id=p.id
        AND p.landlord_id=${user.id} AND ci.accepted_at IS NULL AND ci.revoked_at IS NULL
      RETURNING ci.id
    `;
    if (!revoked.length) return res.status(404).json({ error: "Active invitation not found." });
    return res.status(200).json({ revoked: true });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Caretaker invitation request failed:", error.message);
    return res.status(500).json({ error: "Could not manage caretaker invitations." });
  }
}
