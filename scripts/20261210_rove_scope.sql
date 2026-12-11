-- Rove Scope: sales workshop scoping (hours or Fastpris t-shirt).
-- Safe to rerun. Does not grant the app to users (grant via People).

BEGIN;

INSERT INTO apps (key, name)
VALUES ('scope', 'Scope')
ON CONFLICT (key) DO UPDATE
SET name = EXCLUDED.name,
    updated_at = now();

CREATE TABLE IF NOT EXISTS scope_catalogs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scope_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id UUID NOT NULL REFERENCES scope_catalogs (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (catalog_id, name)
);

CREATE INDEX IF NOT EXISTS scope_components_catalog_sort_idx
  ON scope_components (catalog_id, sort_order, name);

CREATE TABLE IF NOT EXISTS scope_features (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  component_id UUID NOT NULL REFERENCES scope_components (id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'story'
    CHECK (kind IN ('story', 'task')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  coach_prompt TEXT NOT NULL DEFAULT '',
  default_prio TEXT NOT NULL DEFAULT 'must'
    CHECK (default_prio IN ('must', 'should', 'could', 'wont')),
  default_hours_pm NUMERIC(8, 2) NOT NULL DEFAULT 0,
  default_hours_spec NUMERIC(8, 2) NOT NULL DEFAULT 0,
  default_hours_ux NUMERIC(8, 2) NOT NULL DEFAULT 0,
  default_hours_be NUMERIC(8, 2) NOT NULL DEFAULT 0,
  default_hours_fe NUMERIC(8, 2) NOT NULL DEFAULT 0,
  default_tshirt TEXT
    CHECK (
      default_tshirt IS NULL
      OR default_tshirt IN ('XS', 'S', 'M', 'L', 'XL')
    ),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scope_features_component_sort_idx
  ON scope_features (component_id, sort_order, name);

CREATE TABLE IF NOT EXISTS scope_price_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'SEK',
  includes_note TEXT NOT NULL DEFAULT '',
  excludes_note TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scope_price_list_sizes (
  price_list_id UUID NOT NULL REFERENCES scope_price_lists (id) ON DELETE CASCADE,
  size TEXT NOT NULL CHECK (size IN ('XS', 'S', 'M', 'L', 'XL')),
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  example TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (price_list_id, size)
);

CREATE TABLE IF NOT EXISTS scope_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id UUID NOT NULL REFERENCES scope_catalogs (id) ON DELETE RESTRICT,
  price_list_id UUID REFERENCES scope_price_lists (id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  prospect_name TEXT NOT NULL DEFAULT '',
  estimate_mode TEXT NOT NULL DEFAULT 'tshirt'
    CHECK (estimate_mode IN ('hours', 'tshirt')),
  risk_percent NUMERIC(5, 2) NOT NULL DEFAULT 20
    CHECK (risk_percent >= 0 AND risk_percent <= 100),
  hubspot_deal_url TEXT NOT NULL DEFAULT '',
  hubspot_deal_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (
      status IN (
        'draft',
        'in_workshop',
        'ready_for_quote',
        'won',
        'archived'
      )
    ),
  customer_id UUID REFERENCES customers (id) ON DELETE SET NULL,
  work_project_id UUID REFERENCES work_projects (id) ON DELETE SET NULL,
  created_by_app_user_id UUID REFERENCES app_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scope_sessions_updated_idx
  ON scope_sessions (updated_at DESC);

CREATE INDEX IF NOT EXISTS scope_sessions_status_idx
  ON scope_sessions (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS scope_session_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES scope_sessions (id) ON DELETE CASCADE,
  feature_id UUID NOT NULL REFERENCES scope_features (id) ON DELETE CASCADE,
  prio TEXT NOT NULL DEFAULT 'must'
    CHECK (prio IN ('must', 'should', 'could', 'wont')),
  hours_pm NUMERIC(8, 2) NOT NULL DEFAULT 0,
  hours_spec NUMERIC(8, 2) NOT NULL DEFAULT 0,
  hours_ux NUMERIC(8, 2) NOT NULL DEFAULT 0,
  hours_be NUMERIC(8, 2) NOT NULL DEFAULT 0,
  hours_fe NUMERIC(8, 2) NOT NULL DEFAULT 0,
  tshirt_size TEXT
    CHECK (
      tshirt_size IS NULL OR tshirt_size IN ('XS', 'S', 'M', 'L', 'XL')
    ),
  note TEXT NOT NULL DEFAULT '',
  open_question TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, feature_id)
);

CREATE INDEX IF NOT EXISTS scope_session_decisions_session_idx
  ON scope_session_decisions (session_id);

DROP TRIGGER IF EXISTS trg_scope_catalogs_updated_at ON scope_catalogs;
CREATE TRIGGER trg_scope_catalogs_updated_at
  BEFORE UPDATE ON scope_catalogs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_scope_components_updated_at ON scope_components;
CREATE TRIGGER trg_scope_components_updated_at
  BEFORE UPDATE ON scope_components
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_scope_features_updated_at ON scope_features;
CREATE TRIGGER trg_scope_features_updated_at
  BEFORE UPDATE ON scope_features
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_scope_price_lists_updated_at ON scope_price_lists;
CREATE TRIGGER trg_scope_price_lists_updated_at
  BEFORE UPDATE ON scope_price_lists
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_scope_sessions_updated_at ON scope_sessions;
CREATE TRIGGER trg_scope_sessions_updated_at
  BEFORE UPDATE ON scope_sessions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_scope_session_decisions_updated_at ON scope_session_decisions;
CREATE TRIGGER trg_scope_session_decisions_updated_at
  BEFORE UPDATE ON scope_session_decisions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Default Fastpris price list (customer slide).
INSERT INTO scope_price_lists (
  key, name, currency, includes_note, excludes_note
)
VALUES (
  'rove_fastpris',
  'Rove Fastpris',
  'SEK',
  'Solution architecture, design and UX, development, testing, demos, deployment, documentation, AI token costs, and bug fixes.',
  'Standing meetings, project management, business development, and investigations are billed on an ongoing basis.'
)
ON CONFLICT (key) DO UPDATE
SET name = EXCLUDED.name,
    includes_note = EXCLUDED.includes_note,
    excludes_note = EXCLUDED.excludes_note,
    updated_at = now();

INSERT INTO scope_price_list_sizes (price_list_id, size, price, example)
SELECT p.id, v.size, v.price, v.example
FROM scope_price_lists p
CROSS JOIN (
  VALUES
    ('XS', 2900::numeric, 'Minor adjustment'),
    ('S', 5800::numeric, 'Small feature or component'),
    ('M', 11600::numeric, 'Medium feature, e.g. a new block'),
    ('L', 23200::numeric, 'Larger feature, e.g. checkout update'),
    ('XL', 46400::numeric, 'Complex flow or integration')
) AS v(size, price, example)
WHERE p.key = 'rove_fastpris'
ON CONFLICT (price_list_id, size) DO UPDATE
SET price = EXCLUDED.price,
    example = EXCLUDED.example;

-- Session-only features (added after scope_sessions exists).
ALTER TABLE scope_features
  ADD COLUMN IF NOT EXISTS session_id UUID
    REFERENCES scope_sessions (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS scope_features_session_idx
  ON scope_features (session_id)
  WHERE session_id IS NOT NULL;

ALTER TABLE scope_session_decisions
  ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '';

-- Session-only components (added after scope_sessions exists).
ALTER TABLE scope_components
  ADD COLUMN IF NOT EXISTS session_id UUID
    REFERENCES scope_sessions (id) ON DELETE CASCADE;

ALTER TABLE scope_components
  DROP CONSTRAINT IF EXISTS scope_components_catalog_id_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS scope_components_catalog_name_unique
  ON scope_components (catalog_id, name)
  WHERE session_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS scope_components_session_name_unique
  ON scope_components (catalog_id, session_id, name)
  WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS scope_components_session_idx
  ON scope_components (session_id)
  WHERE session_id IS NOT NULL;

COMMIT;
