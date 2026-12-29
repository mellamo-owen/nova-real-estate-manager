ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS sale_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS asking_price numeric(14,2),
  ADD COLUMN IF NOT EXISTS sale_description text;

CREATE TABLE IF NOT EXISTS property_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  landlord_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  photo_key text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS property_photos_property_order_idx
  ON property_photos(property_id, sort_order, created_at);

INSERT INTO property_photos(property_id, landlord_id, photo_key, sort_order)
SELECT p.id, p.landlord_id, p.property_photo_key, 0
FROM properties p
WHERE p.property_photo_key IS NOT NULL AND p.property_photo_key <> ''
  AND NOT EXISTS (
    SELECT 1 FROM property_photos pp
    WHERE pp.property_id = p.id AND pp.photo_key = p.property_photo_key
  )
ON CONFLICT (photo_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS property_sale_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  landlord_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS property_sale_enquiries_landlord_created_idx
  ON property_sale_enquiries(landlord_id, created_at DESC);
