-- Persist tech-scan / fetch fail reason (blocked vs http vs network).
ALTER TABLE radar_domains
  ADD COLUMN IF NOT EXISTS scan_error TEXT;
