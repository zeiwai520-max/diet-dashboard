-- Nutrition values are stored per 100 g (basis = 'g') or per 100 ml (basis = 'ml').
-- Amounts everywhere else (entries, stock) are in that same base unit.
CREATE TABLE foods (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT    NOT NULL UNIQUE,
  category       TEXT    NOT NULL DEFAULT 'other',
  basis          TEXT    NOT NULL DEFAULT 'g' CHECK (basis IN ('g', 'ml')),
  kcal           REAL    NOT NULL,
  protein        REAL    NOT NULL,
  carbs          REAL    NOT NULL DEFAULT 0,
  fat            REAL    NOT NULL DEFAULT 0,
  -- Optional countable unit, e.g. 1 盒 = 400 g.
  unit_name      TEXT,
  unit_amount    REAL,
  default_amount REAL    NOT NULL DEFAULT 100,
  -- Can be eaten cold without cooking (dinner rule).
  cold_ok        INTEGER NOT NULL DEFAULT 0,
  -- Comma-separated meals the food may be suggested for; NULL means any meal.
  slots          TEXT,
  -- 1 once the numbers were checked against a package label.
  verified       INTEGER NOT NULL DEFAULT 0,
  source         TEXT,
  notes          TEXT,
  -- Stock: tracked foods are available while stock_amount > 0;
  -- untracked foods use the available flag.
  track_stock    INTEGER NOT NULL DEFAULT 0,
  stock_amount   REAL    NOT NULL DEFAULT 0,
  available      INTEGER NOT NULL DEFAULT 1,
  archived       INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE stock_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  food_id    INTEGER NOT NULL REFERENCES foods (id),
  delta      REAL    NOT NULL,
  reason     TEXT    NOT NULL,
  entry_id   INTEGER,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX stock_events_food ON stock_events (food_id, id);

CREATE TABLE days (
  date     TEXT PRIMARY KEY,
  day_type TEXT NOT NULL CHECK (day_type IN ('strength', 'cardio', 'rest')),
  note     TEXT
);

CREATE TABLE entries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  date       TEXT    NOT NULL,
  food_id    INTEGER NOT NULL REFERENCES foods (id),
  amount     REAL    NOT NULL,
  meal       TEXT    NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'snack', 'dinner', 'preworkout')),
  status     TEXT    NOT NULL CHECK (status IN ('planned', 'eaten')),
  -- Snapshot at logging time, so later edits to a food do not rewrite history.
  kcal       REAL    NOT NULL,
  protein    REAL    NOT NULL,
  carbs      REAL    NOT NULL,
  fat        REAL    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX entries_date ON entries (date);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Targets follow weight-loss-plan.md v2.1 (2026-10-24).
INSERT INTO settings (key, value) VALUES
  ('protein_target', '100'),
  ('phase', 'cut'),
  ('kcal_strength', '1500'),
  ('kcal_cardio', '1450'),
  ('kcal_rest', '1300'),
  ('kcal_maintain', '1800'),
  ('kcal_floor', '1300'),
  ('default_day_type', 'strength');
