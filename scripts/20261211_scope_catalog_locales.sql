-- Scope catalog locales: source language + persisted translations for workshops.
-- Safe to rerun.

BEGIN;

ALTER TABLE scope_catalogs
  ADD COLUMN IF NOT EXISTS source_locale TEXT NOT NULL DEFAULT 'en';

ALTER TABLE scope_catalogs
  DROP CONSTRAINT IF EXISTS scope_catalogs_source_locale_check;

ALTER TABLE scope_catalogs
  ADD CONSTRAINT scope_catalogs_source_locale_check
  CHECK (source_locale IN ('en', 'sv', 'pl'));

ALTER TABLE scope_sessions
  ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'en';

ALTER TABLE scope_sessions
  DROP CONSTRAINT IF EXISTS scope_sessions_locale_check;

ALTER TABLE scope_sessions
  ADD CONSTRAINT scope_sessions_locale_check
  CHECK (locale IN ('en', 'sv', 'pl'));

CREATE TABLE IF NOT EXISTS scope_component_translations (
  component_id UUID NOT NULL REFERENCES scope_components (id) ON DELETE CASCADE,
  locale TEXT NOT NULL CHECK (locale IN ('en', 'sv', 'pl')),
  name TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (component_id, locale)
);

CREATE TABLE IF NOT EXISTS scope_feature_translations (
  feature_id UUID NOT NULL REFERENCES scope_features (id) ON DELETE CASCADE,
  locale TEXT NOT NULL CHECK (locale IN ('en', 'sv', 'pl')),
  name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  coach_prompt TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (feature_id, locale)
);

CREATE INDEX IF NOT EXISTS scope_component_translations_locale_idx
  ON scope_component_translations (locale);

CREATE INDEX IF NOT EXISTS scope_feature_translations_locale_idx
  ON scope_feature_translations (locale);

-- Existing Litium seed is English.
UPDATE scope_catalogs
SET source_locale = 'en'
WHERE key = 'litium'
  AND source_locale IS DISTINCT FROM 'en';

COMMIT;
