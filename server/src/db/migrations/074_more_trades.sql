-- More trades to choose from. A trade the Platform Admin added before stays as it is.
INSERT INTO trade_categories (name, sort_order) VALUES
  ('Bricklayer and Blocklayer', 11), ('Waterproofer', 12), ('Glazier', 13), ('Insulation Installer', 14), ('HVAC Technician', 15),
  ('Flooring Installer', 16), ('Cabinetmaker and Joiner', 17), ('Steel Fixer', 18), ('Excavation and Earthmoving Operator', 19), ('Scaffolding Contractor', 20),
  ('Demolition Contractor', 21), ('Pest Control Technician', 22), ('Fire Services Technician', 23), ('Fencing Contractor', 24), ('Pool Builder', 25),
  ('Surveyor', 26), ('Termite Manager', 27), ('Gasfitter', 28), ('Cabler', 29), ('Solar Installer', 30), ('Renderer', 31), ('Cleaner', 32)
ON CONFLICT ((lower(name))) DO NOTHING;
