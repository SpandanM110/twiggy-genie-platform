/**
 * Idempotent PostgreSQL DDL matching src/db/schema.ts.
 * Used for both initial bootstrapping and PGlite integration tests.
 */
export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  city text NOT NULL DEFAULT 'Bengaluru',
  diet text NOT NULL DEFAULT 'veg',
  default_budget_paise integer,
  is_eval boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users (email);

CREATE TABLE IF NOT EXISTS user_allergens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  allergen text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS user_allergens_user_allergen_idx ON user_allergens (user_id, allergen);
CREATE INDEX IF NOT EXISTS user_allergens_user_idx ON user_allergens (user_id);

CREATE TABLE IF NOT EXISTS user_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text NOT NULL,
  address text NOT NULL,
  city text NOT NULL,
  lat double precision,
  lng double precision,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_addresses_user_idx ON user_addresses (user_id);

CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY,
  external_id text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  city text NOT NULL,
  cuisine text NOT NULL,
  address text NOT NULL DEFAULT '',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  rating double precision NOT NULL DEFAULT 4.0,
  open_hours text NOT NULL DEFAULT '10:00-23:00',
  is_open boolean NOT NULL DEFAULT true,
  price_band integer NOT NULL DEFAULT 2,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS restaurants_external_id_idx ON restaurants (external_id);
CREATE INDEX IF NOT EXISTS restaurants_city_idx ON restaurants (city);
CREATE INDEX IF NOT EXISTS restaurants_cuisine_idx ON restaurants (cuisine);
CREATE INDEX IF NOT EXISTS restaurants_open_idx ON restaurants (is_open);

CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY,
  external_id text NOT NULL,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_paise integer NOT NULL,
  veg_type text NOT NULL DEFAULT 'veg',
  jain_friendly boolean NOT NULL DEFAULT false,
  allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
  spice_level integer NOT NULL DEFAULT 1,
  prep_minutes integer NOT NULL DEFAULT 20,
  rating double precision NOT NULL DEFAULT 4.0,
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS dishes_external_id_idx ON dishes (external_id);
CREATE INDEX IF NOT EXISTS dishes_restaurant_idx ON dishes (restaurant_id);
CREATE INDEX IF NOT EXISTS dishes_veg_type_idx ON dishes (veg_type);
CREATE INDEX IF NOT EXISTS dishes_jain_idx ON dishes (jain_friendly);
CREATE INDEX IF NOT EXISTS dishes_price_idx ON dishes (price_paise);

CREATE TABLE IF NOT EXISTS carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES restaurants(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'ACTIVE',
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS carts_user_status_idx ON carts (user_id, status);

CREATE TABLE IF NOT EXISTS cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  quantity integer NOT NULL DEFAULT 1,
  unit_price_paise integer NOT NULL,
  special_instructions text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cart_items_cart_dish_idx ON cart_items (cart_id, dish_id);
CREATE INDEX IF NOT EXISTS cart_items_cart_idx ON cart_items (cart_id);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id),
  confirmation_id text NOT NULL,
  status text NOT NULL DEFAULT 'PLACED',
  subtotal_paise integer NOT NULL,
  delivery_fee_paise integer NOT NULL,
  total_paise integer NOT NULL,
  eta_minutes integer NOT NULL DEFAULT 30,
  delivery_address text NOT NULL DEFAULT '',
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  estimated_delivery_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS orders_confirmation_id_idx ON orders (confirmation_id);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id);
CREATE INDEX IF NOT EXISTS orders_restaurant_idx ON orders (restaurant_id);

CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id),
  dish_name text NOT NULL,
  quantity integer NOT NULL,
  unit_price_paise integer NOT NULL,
  special_instructions text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

CREATE TABLE IF NOT EXISTS order_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_id uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  confirmation_id text NOT NULL,
  cart_version integer NOT NULL,
  total_paise integer NOT NULL,
  requires_high_value_confirm boolean NOT NULL DEFAULT false,
  delivery_address text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL,
  approved_at timestamptz,
  high_value_approved_at timestamptz,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE order_confirmations ADD COLUMN IF NOT EXISTS approved_at timestamptz;
ALTER TABLE order_confirmations ADD COLUMN IF NOT EXISTS high_value_approved_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS order_confirmations_conf_id_idx ON order_confirmations (confirmation_id);
CREATE INDEX IF NOT EXISTS order_confirmations_user_idx ON order_confirmations (user_id);
CREATE INDEX IF NOT EXISTS order_confirmations_cart_idx ON order_confirmations (cart_id);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  label text NOT NULL DEFAULT 'session',
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_tokens_hash_idx ON auth_tokens (token_hash);
CREATE INDEX IF NOT EXISTS auth_tokens_user_idx ON auth_tokens (user_id);

CREATE TABLE IF NOT EXISTS eval_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eval_rate_limits_key_created_idx ON eval_rate_limits (client_key, created_at);

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New Chat',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_user_idx ON conversations (user_id);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL DEFAULT '',
  tool_metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversation_messages_conv_idx ON conversation_messages (conversation_id);
`;
