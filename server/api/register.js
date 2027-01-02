import { createHash } from "node:crypto";
import { profilePhotoKeyBelongsToSubject, verifyProfilePhoto } from "../../lib/storage.js";
import { requireIdentity, sendAuthError } from "../../lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const { sql, authUser, payload } = await requireIdentity(req);
    const body = req.body || {};
    const existing = await sql`SELECT id, role, profile_photo_key FROM app_users WHERE auth_subject = ${payload.sub} LIMIT 1`;
    const email = String(authUser.email || "").trim().toLowerCase();
    const tenantInvitationToken = String(body.tenantInvitationToken || "").trim();
    const acceptTenantInvitation = body.acceptTenantInvitation === true;
    if (tenantInvitationToken || acceptTenantInvitation) {
      const tokenHash = tenantInvitationToken
        ? createHash("sha256").update(tenantInvitationToken).digest("hex")
        : null;
      const accepted = await sql`
        WITH valid_invite AS (
          SELECT ti.id, ti.unit_id, ti.invited_by, ti.full_name, ti.email, ti.phone, ti.start_date, ti.monthly_rent, ti.deposit_amount
          FROM tenant_invitations ti
          JOIN units u ON u.id=ti.unit_id
          WHERE (
              (${tokenHash}::text IS NOT NULL AND ti.token_hash=${tokenHash})
              OR (${acceptTenantInvitation}::boolean AND lower(ti.email)=${email})
            )
            AND lower(ti.email)=${email}
            AND ti.accepted_at IS NULL AND ti.revoked_at IS NULL AND ti.expires_at>now()
            AND u.status='vacant'::unit_status
            AND NOT EXISTS (
              SELECT 1 FROM tenancies active
              WHERE active.unit_id=u.id AND active.actual_end_date IS NULL
                AND active.status IN ('active'::tenancy_status,'notice_given'::tenancy_status)
            )
            AND NOT EXISTS (
              SELECT 1
              FROM tenancies existing_tenancy
              JOIN app_users existing_profile ON existing_profile.id=existing_tenancy.tenant_id
              WHERE existing_profile.auth_subject=${payload.sub}
                AND existing_tenancy.actual_end_date IS NULL
                AND existing_tenancy.status IN ('active'::tenancy_status,'notice_given'::tenancy_status)
            )
          FOR UPDATE OF ti,u
        ),
        provisioned AS (
          INSERT INTO app_users(auth_subject,full_name,email,phone,role,is_active)
          SELECT ${payload.sub},vi.full_name,vi.email,vi.phone,'tenant'::account_role,true
          FROM valid_invite vi
          ON CONFLICT (auth_subject) DO UPDATE
            SET full_name=COALESCE(NULLIF(app_users.full_name,''),EXCLUDED.full_name),email=app_users.email,
                phone=COALESCE(app_users.phone,EXCLUDED.phone),
                role='tenant'::account_role,updated_at=now()
            WHERE app_users.role IN ('regular_user'::account_role,'tenant'::account_role)
              AND app_users.is_active=true
          RETURNING id
        ),
        created_tenancy AS (
          INSERT INTO tenancies(unit_id,tenant_id,start_date,monthly_rent,deposit_amount,status,created_by)
          SELECT vi.unit_id,pr.id,vi.start_date,vi.monthly_rent,vi.deposit_amount,'active'::tenancy_status,vi.invited_by
          FROM valid_invite vi CROSS JOIN provisioned pr
          RETURNING id,unit_id
        ),
        updated_unit AS (
          UPDATE units SET status='occupied'::unit_status,monthly_rent=(SELECT monthly_rent FROM valid_invite),updated_at=now()
          WHERE id=(SELECT unit_id FROM created_tenancy)
          RETURNING id
        ),
        accepted_invite AS (
          UPDATE tenant_invitations SET accepted_at=now(),accepted_by=(SELECT id FROM provisioned)
          WHERE id=(SELECT id FROM valid_invite) AND EXISTS(SELECT 1 FROM updated_unit)
          RETURNING id
        )
        SELECT pr.id,EXISTS(SELECT 1 FROM accepted_invite) AS accepted
        FROM provisioned pr
      `;
      if (!accepted.length || !accepted[0].accepted) {
        return res.status(403).json({ error: "This tenant invitation is invalid, expired, already used, or your account is not eligible." });
      }
      return res.status(201).json({ registered: true, role: "tenant" });
    }

    const invitationToken = String(body.invitationToken || "").trim();
    if (invitationToken && tenantInvitationToken) return res.status(400).json({ error: "Only one invitation type can be accepted at a time." });
    const profilePhotoKey = String(body.profilePhotoKey || existing[0]?.profile_photo_key || "").trim();
    const profilePhotoType = String(body.profilePhotoType || "").trim().toLowerCase();
    if (body.profilePhotoKey && profilePhotoKey) {
      if (!profilePhotoKeyBelongsToSubject(profilePhotoKey, payload.sub)) return res.status(400).json({ error: "The profile photo upload is not valid for this account." });
      await verifyProfilePhoto(profilePhotoKey, profilePhotoType);
    }

    if (invitationToken) {
      const tokenHash = createHash("sha256").update(invitationToken).digest("hex");
      const fullName = String(body.fullName || authUser.name || "").trim().slice(0, 160);
      if (!fullName) return res.status(400).json({ error: "Enter your full name." });
      const phone = String(body.phone || "").trim().slice(0, 40);
      const accepted = await sql`
        WITH valid_invite AS (
          SELECT id, property_id, invited_by
          FROM caretaker_invitations
          WHERE token_hash=${tokenHash}
            AND lower(email)=${email}
            AND accepted_at IS NULL AND revoked_at IS NULL
            AND expires_at > now()
          FOR UPDATE
        ),
        provisioned AS (
          INSERT INTO app_users(auth_subject,full_name,email,phone,role,is_active,profile_photo_key)
          SELECT ${payload.sub},${fullName},${email},${phone || null},'caretaker'::account_role,true,${profilePhotoKey || null}
          FROM valid_invite
          ON CONFLICT (auth_subject) DO UPDATE
            SET full_name=COALESCE(NULLIF(app_users.full_name,''),EXCLUDED.full_name),
                email=app_users.email,
                phone=COALESCE(app_users.phone,EXCLUDED.phone),
                profile_photo_key=COALESCE(EXCLUDED.profile_photo_key,app_users.profile_photo_key),
                role='caretaker'::account_role,
                updated_at=now()
            WHERE app_users.role IN ('regular_user'::account_role,'caretaker'::account_role)
              AND app_users.is_active=true
          RETURNING id
        ),
        assigned AS (
          INSERT INTO property_caretakers(property_id,caretaker_id,assigned_by,active)
          SELECT vi.property_id,pr.id,vi.invited_by,true
          FROM valid_invite vi CROSS JOIN provisioned pr
          ON CONFLICT (property_id,caretaker_id) DO UPDATE
            SET active=true,assigned_by=EXCLUDED.assigned_by,assigned_at=now()
          RETURNING id
        ),
        accepted_invite AS (
          UPDATE caretaker_invitations
          SET accepted_at=now(),accepted_by=(SELECT id FROM provisioned)
          WHERE id=(SELECT id FROM valid_invite)
            AND EXISTS (SELECT 1 FROM provisioned)
          RETURNING id
        )
        SELECT pr.id, EXISTS(SELECT 1 FROM accepted_invite) AS accepted
        FROM provisioned pr
      `;
      if (!accepted.length || !accepted[0].accepted) {
        return res.status(403).json({
          error: "This invitation is invalid, expired, already used, or your account is not eligible for caretaker access."
        });
      }
      return res.status(201).json({ registered: true, role: "caretaker" });
    }

    if (existing.length) return res.status(200).json({ registered: true, role: existing[0].role });

    const isBootstrapAdmin = email === String(process.env.NOVA_SUPER_ADMIN_EMAIL || "").trim().toLowerCase();
    const accountType = isBootstrapAdmin ? "platform_admin" : body.accountType;
    if (!isBootstrapAdmin && accountType !== "landlord") {
      return res.status(400).json({ error: "Public visitors do not need a Nova account. Only landlords may apply here; caretakers and tenants must use their valid invitation." });
    }

    const fullName = String(body.fullName || authUser.name || "").trim().slice(0, 160);
    const phone = String(body.phone || "").trim().slice(0, 40);
    if (!fullName) return res.status(400).json({ error: "Enter your full name." });
    const location = String(body.location || "").trim().slice(0, 160);
    if (accountType === "landlord" && !/^\+?[0-9\s()-]{9,18}$/.test(phone)) {
      return res.status(400).json({ error: "Enter a valid phone number for landlord verification." });
    }
    if (accountType === "landlord" && !profilePhotoKey) return res.status(400).json({ error: "Upload a profile photo to complete landlord registration." });
    if (accountType === "landlord" && !location) {
      return res.status(400).json({ error: "Enter the town or estate where your properties are located." });
    }

    const portfolio = String(body.propertyPortfolio || "").trim().slice(0, 500) || null;
    const message = String(body.message || "").trim().slice(0, 1200) || null;
    const inserted = await sql`
      WITH provisioned AS (
        INSERT INTO app_users (auth_subject, full_name, email, phone, role, is_active, profile_photo_key)
        VALUES (${payload.sub}, ${fullName}, ${email}, ${phone || null}, ${accountType}::account_role, true, ${profilePhotoKey || null})
        RETURNING id, role
      ),
      application AS (
        INSERT INTO landlord_applications (user_id, phone, property_portfolio, location, message)
        SELECT id, ${phone}, ${portfolio}, ${location || null}, ${message}
        FROM provisioned
        WHERE role = 'landlord'::account_role
        RETURNING id
      )
      SELECT id, role FROM provisioned
    `;
    return res.status(201).json({
      registered: true,
      role: inserted[0].role,
      applicationStatus: accountType === "landlord" ? "pending" : null
    });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    if (error.code === "23505") return res.status(409).json({ error: "This account or invitation has already been used." });
    console.error("Registration failed:", error.message);
    return res.status(500).json({ error: "Could not complete registration." });
  }
}
