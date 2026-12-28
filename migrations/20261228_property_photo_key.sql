ALTER TABLE properties ADD COLUMN IF NOT EXISTS property_photo_key text;

CREATE INDEX IF NOT EXISTS properties_property_photo_key_idx
  ON properties(property_photo_key)
  WHERE property_photo_key IS NOT NULL;
