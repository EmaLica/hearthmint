const init = `
CREATE TABLE household (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  locale TEXT NOT NULL DEFAULT 'it',
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  recovery_hash TEXT,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  locale TEXT NOT NULL DEFAULT 'it',
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  color TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent TEXT
);

CREATE TABLE invites (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  created_by INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_by INTEGER REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cash', 'checking', 'savings', 'investment', 'other')),
  scope TEXT NOT NULL CHECK (scope IN ('personal', 'family')),
  opening_balance INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE account_owners (
  account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (account_id, user_id)
);

CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  icon TEXT,
  color TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_by INTEGER NOT NULL REFERENCES users (id),
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'transfer')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  category_id INTEGER REFERENCES categories (id) ON DELETE SET NULL,
  date TEXT NOT NULL,
  note TEXT,
  transfer_account_id INTEGER REFERENCES accounts (id) ON DELETE CASCADE,
  for_family INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX transactions_account_date ON transactions (account_id, date);
CREATE INDEX transactions_transfer_date ON transactions (transfer_account_id, date);
CREATE INDEX transactions_creator_date ON transactions (created_by, date);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`

const inviteCancel = `
ALTER TABLE invites ADD COLUMN cancelled_at TEXT;
`

const family = `
CREATE TABLE deadlines (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  due_date TEXT NOT NULL,
  recurrence TEXT NOT NULL CHECK (recurrence IN ('none', 'monthly', 'quarterly', 'semiannual', 'annual')),
  anchor_day INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',
  responsible_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
  remind_days INTEGER NOT NULL DEFAULT 7,
  done INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);

CREATE TABLE goals (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  target INTEGER NOT NULL CHECK (target > 0),
  due_date TEXT,
  account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_by INTEGER NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE money_requests (
  id INTEGER PRIMARY KEY,
  from_user INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  to_user INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  to_account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'cancelled')),
  created_at TEXT NOT NULL,
  answered_at TEXT,
  from_tx_id TEXT,
  to_tx_id TEXT
);

CREATE TABLE push_subscriptions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE notifications_sent (
  key TEXT PRIMARY KEY,
  sent_at TEXT NOT NULL
);

CREATE INDEX transactions_for_family ON transactions (for_family, date);
`

const personalPayments = `
CREATE TABLE personal_payments (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  due_date TEXT NOT NULL,
  recurrence TEXT NOT NULL CHECK (recurrence IN ('none', 'monthly', 'quarterly', 'semiannual', 'annual')),
  anchor_day INTEGER NOT NULL,
  booking_mode TEXT NOT NULL CHECK (booking_mode IN ('immediate', 'on_payment')),
  account_id INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
  category_id INTEGER REFERENCES categories (id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE personal_payment_occurrences (
  id INTEGER PRIMARY KEY,
  payment_id INTEGER NOT NULL REFERENCES personal_payments (id) ON DELETE CASCADE,
  due_date TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled')),
  transaction_id TEXT UNIQUE REFERENCES transactions (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE UNIQUE INDEX one_pending_payment_occurrence
  ON personal_payment_occurrences (payment_id) WHERE status = 'pending';
CREATE INDEX personal_payments_user_active ON personal_payments (user_id, active, due_date);
`

const budgets = `
CREATE TABLE budgets (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  PRIMARY KEY (user_id, category_id)
);
`

const personalGoals = `
ALTER TABLE goals ADD COLUMN scope TEXT NOT NULL DEFAULT 'family' CHECK (scope IN ('family', 'personal'));
`

const assets = `
CREATE TABLE assets (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('property', 'investment', 'vehicle', 'valuables', 'other', 'mortgage', 'loan', 'debt')),
  created_at TEXT NOT NULL
);

CREATE TABLE asset_values (
  asset_id INTEGER NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  value INTEGER NOT NULL CHECK (value > 0),
  PRIMARY KEY (asset_id, date)
);

CREATE INDEX assets_user ON assets (user_id);
`

const sharing = `
ALTER TABLE users ADD COLUMN share_mode TEXT NOT NULL DEFAULT 'none' CHECK (share_mode IN ('none', 'total', 'detail'));
`

const wishes = `
CREATE TABLE wishes (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  note TEXT,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  due_date TEXT,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'family')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'bought', 'dropped')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE wish_parts (
  id INTEGER PRIMARY KEY,
  wish_id INTEGER NOT NULL REFERENCES wishes (id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  chosen_id INTEGER REFERENCES wish_options (id) ON DELETE SET NULL
);

CREATE TABLE wish_options (
  id INTEGER PRIMARY KEY,
  part_id INTEGER NOT NULL REFERENCES wish_parts (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT,
  shop TEXT,
  price INTEGER CHECK (price > 0),
  shipping INTEGER NOT NULL DEFAULT 0 CHECK (shipping >= 0),
  duties INTEGER NOT NULL DEFAULT 0 CHECK (duties >= 0),
  other_costs INTEGER NOT NULL DEFAULT 0 CHECK (other_costs >= 0),
  original_amount INTEGER,
  original_currency TEXT,
  pros TEXT,
  cons TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE wish_prices (
  id INTEGER PRIMARY KEY,
  option_id INTEGER NOT NULL REFERENCES wish_options (id) ON DELETE CASCADE,
  price INTEGER NOT NULL CHECK (price > 0),
  created_at TEXT NOT NULL
);

CREATE TABLE wish_images (
  option_id INTEGER PRIMARY KEY REFERENCES wish_options (id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX wishes_user ON wishes (user_id, status);
CREATE INDEX wish_parts_wish ON wish_parts (wish_id);
CREATE INDEX wish_options_part ON wish_options (part_id);
CREATE INDEX wish_prices_option ON wish_prices (option_id);
`

const wishMoney = `
ALTER TABLE wishes ADD COLUMN goal_id INTEGER REFERENCES goals (id) ON DELETE SET NULL;
ALTER TABLE wishes ADD COLUMN position INTEGER;

CREATE TABLE wish_purchases (
  id TEXT PRIMARY KEY,
  wish_id INTEGER NOT NULL REFERENCES wishes (id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  account_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  expense_id TEXT REFERENCES transactions (id) ON DELETE SET NULL,
  withdrawal_id TEXT REFERENCES transactions (id) ON DELETE SET NULL,
  goal_id INTEGER REFERENCES goals (id) ON DELETE SET NULL,
  previous_status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  undone_at TEXT
);

ALTER TABLE wish_parts ADD COLUMN purchase_id TEXT REFERENCES wish_purchases (id) ON DELETE SET NULL;

CREATE TABLE wish_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  reserve INTEGER NOT NULL DEFAULT 0 CHECK (reserve >= 0),
  monthly INTEGER NOT NULL DEFAULT 0 CHECK (monthly >= 0)
);

CREATE UNIQUE INDEX wishes_goal ON wishes (goal_id) WHERE goal_id IS NOT NULL;
CREATE INDEX wish_purchases_wish ON wish_purchases (wish_id);
`

const wishReservations = `
CREATE TABLE wish_reservations (
  id INTEGER PRIMARY KEY,
  wish_id INTEGER REFERENCES wishes (id) ON DELETE SET NULL,
  owner_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  wish_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  closed_reason TEXT CHECK (closed_reason IN ('bought', 'dropped', 'private', 'deleted'))
);

CREATE UNIQUE INDEX one_open_wish_reservation ON wish_reservations (wish_id) WHERE closed_at IS NULL;
CREATE INDEX wish_reservations_user ON wish_reservations (user_id);
`

const wishExtras = `
ALTER TABLE wishes ADD COLUMN pause_until TEXT;
ALTER TABLE wishes ADD COLUMN auto_check INTEGER NOT NULL DEFAULT 0;
ALTER TABLE wishes ADD COLUMN check_errors INTEGER NOT NULL DEFAULT 0;
ALTER TABLE wishes ADD COLUMN checked_on TEXT;
ALTER TABLE wish_options ADD COLUMN target_price INTEGER CHECK (target_price > 0);
ALTER TABLE wish_settings ADD COLUMN pause_over INTEGER CHECK (pause_over > 0);
`

const security = `
ALTER TABLE users ADD COLUMN totp_secret TEXT;
ALTER TABLE users ADD COLUMN totp_pending TEXT;
ALTER TABLE users ADD COLUMN totp_step INTEGER NOT NULL DEFAULT 0;
ALTER TABLE push_subscriptions ADD COLUMN session_id INTEGER REFERENCES sessions (id) ON DELETE CASCADE;

CREATE TABLE backup_codes (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL
);

CREATE INDEX backup_codes_user ON backup_codes (user_id);

CREATE TABLE password_resets (
  user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL
);

CREATE TABLE security_events (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  to_read INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX security_events_user ON security_events (user_id, id);
`

// un debito saldato arriva a zero, che la vecchia tabella rifiutava
const debtPayments = `
CREATE TABLE asset_values_new (
  asset_id INTEGER NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  value INTEGER NOT NULL CHECK (value >= 0),
  PRIMARY KEY (asset_id, date)
);
INSERT INTO asset_values_new (asset_id, date, value) SELECT asset_id, date, value FROM asset_values;
DROP TABLE asset_values;
ALTER TABLE asset_values_new RENAME TO asset_values;

CREATE TABLE debt_payments (
  transaction_id TEXT PRIMARY KEY REFERENCES transactions (id) ON DELETE CASCADE,
  asset_id INTEGER NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  value_date TEXT NOT NULL
);

CREATE INDEX debt_payments_asset ON debt_payments (asset_id);
`

export const migrations: string[] = [
  init,
  inviteCancel,
  family,
  personalPayments,
  budgets,
  personalGoals,
  assets,
  sharing,
  wishes,
  wishMoney,
  wishReservations,
  wishExtras,
  security,
  debtPayments,
]
