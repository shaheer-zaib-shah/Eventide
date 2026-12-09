-- Eventide · 080_sponsorship_packages.sql — the five packages of FR-SPN-01.
-- Starting prices and benefits; the Admin edits them in Sponsorship packages.
INSERT INTO sponsorship_packages (name, rank, price, max_sponsors, benefits) VALUES
  ('Title',         1, 500000, 1, ARRAY['Company name in the event title', 'Logo on the event page and banners', 'Main stall at the venue', '6 social media posts']),
  ('Gold',          2, 250000, 2, ARRAY['Logo on the event page', 'Stall at the venue', '4 social media posts']),
  ('Silver',        3, 120000, 4, ARRAY['Logo on the event page', '2 social media posts']),
  ('Bronze',        4,  60000, 6, ARRAY['Logo on the event page']),
  ('Media Partner', 5,      0, 3, ARRAY['Logo on the event page', 'Press passes for the event']);
