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
    const area = String(req.query?.area || "").trim().slice(0, 120);
    const filter = ["all", "vacant", "sale"].includes(String(req.query?.filter || "")) ? String(req.query.filter) : "all";
    const sort = ["newest", "area_asc", "area_desc"].includes(String(req.query?.sort || "")) ? String(req.query.sort) : "newest";
    const properties = await sql`
      SELECT p.id, p.name, p.address, p.county, p.property_photo_key,
        p.sale_enabled, p.asking_price, p.sale_description,
        caretaker.full_name AS caretaker_name, caretaker.phone AS caretaker_phone, caretaker.email AS caretaker_email,
        COALESCE(unit_summary.total_units, 0)::int AS total_units,
        COALESCE(unit_summary.available_units, 0)::int AS available_units
      FROM properties p
      JOIN landlord_applications la ON la.user_id=p.landlord_id AND la.status='approved'
      JOIN landlord_subscriptions ls ON ls.landlord_id=p.landlord_id
        AND (ls.trial_ends_at > now() OR ls.paid_through > now())
      LEFT JOIN LATERAL (
        SELECT au.full_name, au.phone, au.email
        FROM property_caretakers pc
        JOIN app_users au ON au.id=pc.caretaker_id AND au.is_active=true
        WHERE pc.property_id=p.id AND pc.active=true
        ORDER BY pc.assigned_at DESC
        LIMIT 1
      ) caretaker ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS total_units,
          COUNT(*) FILTER (WHERE vl.published=true
            AND u.status='vacant'::unit_status
            AND NOT EXISTS (
              SELECT 1 FROM tenant_invitations ti
              WHERE ti.unit_id=u.id AND ti.accepted_at IS NULL
                AND ti.revoked_at IS NULL AND ti.expires_at>now()
            )
            AND NOT EXISTS (
              SELECT 1 FROM tenancies t
              WHERE t.unit_id=u.id AND t.actual_end_date IS NULL
                AND t.status IN ('active','notice_given')
            )
          )::int AS available_units
        FROM units u
        LEFT JOIN vacancy_listings vl ON vl.unit_id=u.id
        WHERE u.property_id=p.id
      ) unit_summary ON true
      WHERE p.status='active'
        AND (${q}='' OR p.name ILIKE ${'%' + q + '%'}
          OR p.address ILIKE ${'%' + q + '%'} OR COALESCE(p.county,'') ILIKE ${'%' + q + '%'})
        AND (${area}='' OR COALESCE(p.county,p.address,'') = ${area})
        AND (${filter} <> 'vacant' OR COALESCE(unit_summary.available_units,0)>0)
        AND (${filter} <> 'sale' OR p.sale_enabled=true)
      ORDER BY
        CASE WHEN ${sort}='area_asc' THEN COALESCE(p.county,p.address,'') END ASC NULLS LAST,
        CASE WHEN ${sort}='area_desc' THEN COALESCE(p.county,p.address,'') END DESC NULLS LAST,
        p.created_at DESC
      LIMIT 200
    `;
    const propertyIds = properties.map(property => property.id);
    let photoRows = [];
    let vacancyRows = [];
    if (propertyIds.length) {
      [photoRows, vacancyRows] = await Promise.all([
        sql`
          SELECT property_id,photo_key,sort_order,created_at
          FROM property_photos
          WHERE property_id = ANY(${propertyIds}::uuid[])
          ORDER BY sort_order,created_at
        `,
        sql`
          SELECT vl.id,vl.property_id,vl.headline,vl.description,vl.monthly_rent,vl.bedrooms,u.unit_number
          FROM vacancy_listings vl
          JOIN properties p ON p.id=vl.property_id
          JOIN units u ON u.id=vl.unit_id
          JOIN landlord_subscriptions ls ON ls.landlord_id=vl.landlord_id
            AND (ls.trial_ends_at>now() OR ls.paid_through>now())
          WHERE vl.property_id = ANY(${propertyIds}::uuid[])
            AND vl.published=true AND u.status='vacant'::unit_status
            AND NOT EXISTS (
              SELECT 1 FROM tenant_invitations ti
              WHERE ti.unit_id=u.id AND ti.accepted_at IS NULL
                AND ti.revoked_at IS NULL AND ti.expires_at>now()
            )
            AND NOT EXISTS (
              SELECT 1 FROM tenancies t
              WHERE t.unit_id=u.id AND t.actual_end_date IS NULL
                AND t.status IN ('active','notice_given')
            )
          ORDER BY vl.created_at DESC
        `
      ]);
    }
    const photosByProperty = new Map();
    photoRows.forEach(row => {
      if (!photosByProperty.has(row.property_id)) photosByProperty.set(row.property_id, []);
      photosByProperty.get(row.property_id).push(row.photo_key);
    });
    properties.forEach(property => {
      const keys = photosByProperty.get(property.id) || [];
      if (!keys.length && property.property_photo_key) keys.push(property.property_photo_key);
      photosByProperty.set(property.id, keys);
    });
    const listingsByProperty = new Map();
    vacancyRows.forEach(row => {
      if (!listingsByProperty.has(row.property_id)) listingsByProperty.set(row.property_id, []);
      listingsByProperty.get(row.property_id).push({
        id: row.id, headline: row.headline, description: row.description,
        monthly_rent: Number(row.monthly_rent || 0), bedrooms: row.bedrooms,
        unit_number: row.unit_number
      });
    });
    const results = await Promise.all(properties.map(async property => {
      const keys = photosByProperty.get(property.id) || [];
      const photos = await Promise.all(keys.slice(0, 10).map(async key => {
        try { return await createProfilePhotoDownload(key, 3600); }
        catch (error) {
          console.error("Could not sign public property photo:", error.message);
          return "";
        }
      }));
      return {
        id: property.id, name: property.name, address: property.address, county: property.county,
        total_units: property.total_units, available_units: property.available_units,
        caretaker: Number(property.available_units) > 0 && property.caretaker_name ? { name: property.caretaker_name, phone: property.caretaker_phone || null, email: property.caretaker_email || null } : null,
        sale_enabled: Boolean(property.sale_enabled),
        asking_price: property.sale_enabled ? Number(property.asking_price || 0) : null,
        sale_description: property.sale_enabled ? property.sale_description : "",
        photos: photos.filter(Boolean),
        vacancies: listingsByProperty.get(property.id) || []
      };
    }));
    const areas = [...new Set(properties.map(p => p.county || p.address).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    return res.status(200).json({ properties: results, areas });
  } catch (error) {
    console.error("Public property directory failed:", error.message);
    return res.status(500).json({ error: "Property listings are temporarily unavailable." });
  }
}
