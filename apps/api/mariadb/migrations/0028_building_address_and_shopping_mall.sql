ALTER TABLE properties
  MODIFY address_line1 VARCHAR(500) NOT NULL,
  DROP CONSTRAINT properties_type_check,
  ADD CONSTRAINT properties_type_check CHECK (
    property_type IN ('apartment_building','single_family','commercial','shopping_mall','compound','other')
  );
