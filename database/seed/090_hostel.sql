-- Eventide · 090_hostel.sql — the hostel's nightly prices and rooms (Module 9).
-- The Admin changes prices, payment details and rooms in the app.
INSERT INTO hostel_settings (settings_id, payment_details) VALUES
  (1, 'Pay the hostel office: bank transfer or JazzCash. The Admin adds the account details in Hostel.');

INSERT INTO room_type_prices (room_type, price_per_night) VALUES
  ('single', 2000), ('double', 1200), ('dormitory', 600);

INSERT INTO rooms (name, room_type, capacity, gender) VALUES
  ('A-101', 'single',    1, 'male'),
  ('A-102', 'single',    1, 'male'),
  ('A-201', 'double',    2, 'male'),
  ('A-202', 'double',    2, 'male'),
  ('A-301', 'dormitory', 8, 'male'),
  ('B-101', 'single',    1, 'female'),
  ('B-102', 'single',    1, 'female'),
  ('B-201', 'double',    2, 'female'),
  ('B-202', 'double',    2, 'female'),
  ('B-301', 'dormitory', 8, 'female');
