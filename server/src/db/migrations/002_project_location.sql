-- Project map (feature 1.1 map view): where each site is, so it can show on the map
ALTER TABLE projects
  ADD COLUMN latitude  numeric(9, 6) CHECK (latitude BETWEEN -90 AND 90),
  ADD COLUMN longitude numeric(9, 6) CHECK (longitude BETWEEN -180 AND 180),
  ADD CONSTRAINT projects_location_pair CHECK ((latitude IS NULL) = (longitude IS NULL));
