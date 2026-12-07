ALTER TABLE units
  ADD COLUMN room_type VARCHAR(16) NOT NULL DEFAULT 'apartment',
  ADD CONSTRAINT units_room_type_check CHECK (room_type IN ('apartment', 'shop', 'office'));
