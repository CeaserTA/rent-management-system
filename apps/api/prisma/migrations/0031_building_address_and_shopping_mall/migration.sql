ALTER TABLE properties
  ALTER COLUMN address_line1 TYPE varchar(500),
  DROP CONSTRAINT properties_property_type_check,
  ADD CONSTRAINT properties_property_type_check CHECK (
    property_type IN ('apartment_building','single_family','commercial','shopping_mall','compound','other')
  );
