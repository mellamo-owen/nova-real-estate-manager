import { requireUser, requireIdentity, sendAuthError } from "../../lib/auth.js";
import { createProfilePhotoDownload, verifyProfilePhoto } from "../../lib/storage.js";

async function requireLandlord(req) {
  const { sql, user } = await requireUser(req, ["landlord"]);
  const applications = await sql`SELECT status FROM landlord_applications WHERE user_id = ${user.id} ORDER BY created_at DESC LIMIT 1`;
  if (applications[0]?.status !== "approved") return null;
  const subscriptions = await sql`
    SELECT s.trial_ends_at, s.paid_through,
      (SELECT COUNT(*) FROM units u JOIN properties p ON p.id=u.property_id WHERE p.landlord_id=s.landlord_id)::int AS unit_count
    FROM landlord_subscriptions s WHERE s.landlord_id=${user.id} LIMIT 1
  `;
  const subscription = subscriptions[0];
  const now = Date.now();
  const accessAllowed = subscription && (
    (subscription.trial_ends_at && new Date(subscription.trial_ends_at).getTime() > now) ||
    (subscription.paid_through && new Date(subscription.paid_through).getTime() > now) ||
    Number(subscription.unit_count || 0) === 0
  );
  if (!accessAllowed) return { sql, user, locked: true };
  return { sql, user, locked: false };
}

export default async function handler(req, res) {
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured" });

  try {
    const access = await requireLandlord(req);
    if (!access) return res.status(403).json({ error: "Approved landlord access is required." });
    if (access.locked) return res.status(402).json({ error: "Your Nova subscription has expired. Submit payment and wait for Super Admin approval to continue." });

    const { sql, user } = access;
    if (req.method === "GET") {
      const properties = await sql`
        SELECT p.id, p.name, p.address, p.county, p.status, p.created_at,
          p.sale_enabled, p.asking_price, p.sale_description,
          COALESCE(u.unit_count,0)::int AS units,
          COALESCE(u.occupied_count,0)::int AS occupied,
          COALESCE(c.caretaker_names,'Unassigned') AS caretaker,
          p.property_photo_key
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
      const saleEnquiries = await sql`
        SELECT e.id, e.full_name, e.phone, e.message, e.status, e.created_at,
          p.id AS property_id, p.name AS property_name, p.address, p.county
        FROM property_sale_enquiries e
        JOIN properties p ON p.id=e.property_id
        WHERE e.landlord_id=${user.id}
        ORDER BY e.created_at DESC
        LIMIT 100
      `;
      const units = await sql`
        SELECT u.id, u.unit_number, u.monthly_rent, u.bedrooms, u.floor_label,
          CASE WHEN EXISTS (SELECT 1 FROM tenant_invitations ti WHERE ti.unit_id=u.id AND ti.accepted_at IS NULL AND ti.revoked_at IS NULL AND ti.expires_at>now()) THEN 'reserved' ELSE u.status::text END AS status,
          p.id AS property_id, p.name AS building,
          CASE WHEN EXISTS (SELECT 1 FROM tenant_invitations ti WHERE ti.unit_id=u.id AND ti.accepted_at IS NULL AND ti.revoked_at IS NULL AND ti.expires_at>now()) THEN 'Invitation pending' ELSE tenant.full_name END AS tenant, tenant.phone,
          vl.id AS vacancy_listing_id, vl.headline AS vacancy_headline,
          vl.description AS vacancy_description, COALESCE(vl.published,false) AS vacancy_published
        FROM units u
        JOIN properties p ON p.id=u.property_id
        LEFT JOIN vacancy_listings vl ON vl.unit_id=u.id
        LEFT JOIN LATERAL (
          SELECT au.full_name, au.phone
          FROM tenancies t JOIN app_users au ON au.id=t.tenant_id
          WHERE t.unit_id=u.id AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given')
          ORDER BY t.start_date DESC LIMIT 1
        ) tenant ON true
        WHERE p.landlord_id=${user.id}
        ORDER BY p.name, u.unit_number
      `;
      const propertiesWithPhotos = await Promise.all(properties.map(async (property) => {
        if (!property.property_photo_key) return { ...property, image_url: "" };
        try { return { ...property, image_url: await createProfilePhotoDownload(property.property_photo_key, 3600) }; }
        catch (error) { return { ...property, image_url: "" }; }
      }));
      return res.status(200).json({ properties: propertiesWithPhotos, units, saleEnquiries });
    }

    const body = req.body || {};
    const type = String(body.type || "");
    if (type === "property") {
      const name = String(body.name || "").trim().slice(0,120);
      const address = String(body.location || "").trim().slice(0,240);
      const unitCount = Number(body.unitCount);
      const monthlyRent = Number(body.monthlyRent);
      const legacyPhotoKey = String(body.propertyPhotoKey || "").trim();
      const legacyPhotoType = String(body.propertyPhotoType || "").trim().toLowerCase();
      if (Array.isArray(body.propertyPhotoKeys) && body.propertyPhotoKeys.length > 10) {
        return res.status(400).json({ error: "You can add up to 10 property photos." });
      }
      const propertyPhotoKeys = Array.isArray(body.propertyPhotoKeys)
        ? body.propertyPhotoKeys.map(value => String(value || "").trim()).filter(Boolean)
        : (legacyPhotoKey ? [legacyPhotoKey] : []);
      const propertyPhotoTypes = Array.isArray(body.propertyPhotoTypes)
        ? body.propertyPhotoTypes.slice(0, 10).map(value => String(value || "").trim().toLowerCase())
        : (legacyPhotoKey ? [legacyPhotoType] : []);
      const propertyPhotoKey = propertyPhotoKeys[0] || null;
      const saleEnabled = body.saleEnabled === true;
      const askingPrice = body.askingPrice === "" || body.askingPrice == null ? null : Number(body.askingPrice);
      const saleDescription = String(body.saleDescription || "").trim().slice(0, 1200);
      if (name.length < 2 || address.length < 2) return res.status(400).json({ error: "Enter a property name and location." });
      if (!Number.isInteger(unitCount) || unitCount < 1 || unitCount > 500) return res.status(400).json({ error: "Enter a valid unit count between 1 and 500." });
      if (!Number.isFinite(monthlyRent) || monthlyRent <= 0) return res.status(400).json({ error: "Enter a valid monthly rent for each unit." });
      const { payload } = await requireIdentity(req);
      if (propertyPhotoKeys.length > 10) return res.status(400).json({ error: "You can add up to 10 property photos." });
      if (saleEnabled && (!Number.isFinite(askingPrice) || askingPrice <= 0)) return res.status(400).json({ error: "Enter a valid asking price for the property sale listing." });
      if (!saleEnabled && askingPrice !== null && (!Number.isFinite(askingPrice) || askingPrice < 0)) return res.status(400).json({ error: "Enter a valid asking price." });
      for (let index = 0; index < propertyPhotoKeys.length; index += 1) {
        const key = propertyPhotoKeys[index];
        const contentType = propertyPhotoTypes[index] || "";
        if (!key.startsWith(payload.sub + "/properties/") || key.includes("..")) return res.status(400).json({ error: "Upload a valid apartment photo before saving this property." });
        await verifyProfilePhoto(key, contentType);
      }
      const rows = await sql`
        WITH created_property AS (
          INSERT INTO properties(landlord_id,name,address,status,property_photo_key,sale_enabled,asking_price,sale_description)
          VALUES(${user.id},${name},${address},'active',${propertyPhotoKey},${saleEnabled},${saleEnabled ? askingPrice : null},${saleEnabled ? saleDescription : null})
          RETURNING id,name,address,county,status,created_at,property_photo_key,sale_enabled,asking_price,sale_description
        ),
        created_photos AS (
          INSERT INTO property_photos(property_id,landlord_id,photo_key,sort_order)
          SELECT cp.id,${user.id},uploaded.photo_key,uploaded.photo_order::int - 1
          FROM created_property cp
          CROSS JOIN unnest(${propertyPhotoKeys}::text[]) WITH ORDINALITY AS uploaded(photo_key,photo_order)
          RETURNING id
        ),
        created_units AS (
          INSERT INTO units(property_id,unit_number,monthly_rent,status)
          SELECT cp.id,'Unit ' || gs.unit_index,${monthlyRent},'vacant'::unit_status
          FROM created_property cp
          CROSS JOIN generate_series(1,${unitCount}) AS gs(unit_index)
          RETURNING id
        )
        SELECT cp.*, (SELECT COUNT(*)::int FROM created_units) AS units FROM created_property cp
      `;
      if (!rows.length || Number(rows[0].units) !== unitCount) {
        console.error("Property unit creation count mismatch:", { requested: unitCount, created: Number(rows[0]?.units || 0) });
        return res.status(500).json({ error: "The property was not saved with the requested number of units. Please try again." });
      }
      return res.status(201).json({ property: { ...rows[0], units: Number(rows[0].units), occupied: 0, caretaker: "Unassigned" } });
    }

    if (type === "sale") {
      const propertyId = String(body.propertyId || "");
      const saleEnabled = body.saleEnabled === true;
      const askingPrice = body.askingPrice === "" || body.askingPrice == null ? null : Number(body.askingPrice);
      const saleDescription = String(body.saleDescription || "").trim().slice(0, 1200);
      if (!/^[0-9a-f-]{36}$/i.test(propertyId)) return res.status(400).json({ error: "Choose a valid property." });
      if (saleEnabled && (!Number.isFinite(askingPrice) || askingPrice <= 0)) return res.status(400).json({ error: "Enter a valid asking price." });
      const updated = await sql`
        UPDATE properties
        SET sale_enabled=${saleEnabled},
            asking_price=${saleEnabled ? askingPrice : null},
            sale_description=${saleEnabled ? saleDescription : null}
        WHERE id=${propertyId}::uuid AND landlord_id=${user.id}
        RETURNING id,sale_enabled,asking_price,sale_description
      `;
      if (!updated.length) return res.status(404).json({ error: "Property not found in your portfolio." });
      return res.status(200).json({ property: updated[0] });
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

    if (type === "vacancy") {
      const unitId = String(body.unitId || "");
      const headline = String(body.headline || "").trim().slice(0, 140);
      const description = String(body.description || "").trim().slice(0, 1200);
      const published = body.published !== false;
      if (!/^[0-9a-f-]{36}$/i.test(unitId)) return res.status(400).json({ error: "Choose a valid unit." });
      if (published && (headline.length < 6 || description.length < 20)) {
        return res.status(400).json({ error: "Add a clear listing headline and at least 20 characters describing the home." });
      }
      if (!published) {
        const hidden = await sql`
          UPDATE vacancy_listings vl SET published=false,updated_at=now()
          WHERE vl.unit_id=${unitId}::uuid AND vl.landlord_id=${user.id}
          RETURNING vl.id
        `;
        if (!hidden.length) return res.status(404).json({ error: "No vacancy listing for this unit was found in your portfolio." });
        return res.status(200).json({ published: false });
      }
      const rows = await sql`
        WITH eligible AS (
          SELECT u.id,u.property_id,u.monthly_rent,u.bedrooms
          FROM units u
          JOIN properties p ON p.id=u.property_id
          WHERE u.id=${unitId}::uuid
            AND p.landlord_id=${user.id}
            AND u.status='vacant'
            AND NOT EXISTS (
              SELECT 1 FROM tenancies t
              WHERE t.unit_id=u.id AND t.actual_end_date IS NULL
                AND t.status IN ('active','notice_given')
            )
            AND NOT EXISTS (
              SELECT 1 FROM tenant_invitations ti
              WHERE ti.unit_id=u.id AND ti.accepted_at IS NULL
                AND ti.revoked_at IS NULL AND ti.expires_at>now()
            )
          FOR UPDATE OF u
        )
        INSERT INTO vacancy_listings(unit_id,property_id,landlord_id,headline,description,monthly_rent,bedrooms,published)
        SELECT id,property_id,${user.id},${headline},${description},monthly_rent,bedrooms,true
        FROM eligible
        ON CONFLICT (unit_id) DO UPDATE
          SET headline=EXCLUDED.headline,description=EXCLUDED.description,
              monthly_rent=EXCLUDED.monthly_rent,bedrooms=EXCLUDED.bedrooms,
              published=true,updated_at=now()
          WHERE vacancy_listings.landlord_id=EXCLUDED.landlord_id
        RETURNING id,headline,description,published
      `;
      if (!rows.length) return res.status(409).json({ error: "This unit is not available to publish. Check that it is vacant and has no active tenancy or pending tenant invitation." });
      return res.status(200).json({ listing: rows[0] });
    }

    return res.status(400).json({ error: "Choose a supported portfolio record type." });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    if (error.code === "23505") return res.status(409).json({ error: "That unit number already exists for this property." });
    console.error("Portfolio request failed:", error.message);
    return res.status(500).json({ error: "Could not process the portfolio request." });
  }
}
