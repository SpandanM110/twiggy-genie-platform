import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  doublePrecision,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const DIET_VALUES = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type DietType = (typeof DIET_VALUES)[number];

export const VEG_TYPE_VALUES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPE_VALUES)[number];

export const ORDER_STATUS_VALUES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUS_VALUES)[number];

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    city: text("city").notNull().default("Bengaluru"),
    diet: text("diet").$type<DietType>().notNull().default("veg"),
    defaultBudgetPaise: integer("default_budget_paise"),
    isEval: boolean("is_eval").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("users_email_idx").on(table.email)],
);

export const userAllergens = pgTable(
  "user_allergens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    allergen: text("allergen").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_allergens_user_allergen_idx").on(table.userId, table.allergen),
    index("user_allergens_user_idx").on(table.userId),
  ],
);

export const userAddresses = pgTable(
  "user_addresses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    address: text("address").notNull(),
    city: text("city").notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("user_addresses_user_idx").on(table.userId)],
);

export const restaurants = pgTable(
  "restaurants",
  {
    // Preserve exact dataset IDs (R001..R120) as externalId AND unique key
    id: text("id").primaryKey(),
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    address: text("address").notNull().default(""),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull().default(4.0),
    openHours: text("open_hours").notNull().default("10:00-23:00"),
    isOpen: boolean("is_open").notNull().default(true),
    priceBand: integer("price_band").notNull().default(2),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("restaurants_external_id_idx").on(table.externalId),
    index("restaurants_city_idx").on(table.city),
    index("restaurants_cuisine_idx").on(table.cuisine),
    index("restaurants_open_idx").on(table.isOpen),
  ],
);

export const dishes = pgTable(
  "dishes",
  {
    // Preserve exact dataset IDs (D0001..D3000)
    id: text("id").primaryKey(),
    externalId: text("external_id").notNull(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    pricePaise: integer("price_paise").notNull(),
    vegType: text("veg_type").$type<VegType>().notNull().default("veg"),
    jainFriendly: boolean("jain_friendly").notNull().default(false),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    spiceLevel: integer("spice_level").notNull().default(1),
    prepMinutes: integer("prep_minutes").notNull().default(20),
    rating: doublePrecision("rating").notNull().default(4.0),
    isAvailable: boolean("is_available").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("dishes_external_id_idx").on(table.externalId),
    index("dishes_restaurant_idx").on(table.restaurantId),
    index("dishes_veg_type_idx").on(table.vegType),
    index("dishes_jain_idx").on(table.jainFriendly),
    index("dishes_price_idx").on(table.pricePaise),
  ],
);

export const carts = pgTable(
  "carts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").references(() => restaurants.id, {
      onDelete: "set null",
    }),
    status: text("status").$type<"ACTIVE" | "ORDERED" | "ABANDONED">().notNull().default("ACTIVE"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("carts_user_status_idx").on(table.userId, table.status)],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
    unitPricePaise: integer("unit_price_paise").notNull(),
    specialInstructions: text("special_instructions").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("cart_items_cart_dish_idx").on(table.cartId, table.dishId),
    index("cart_items_cart_idx").on(table.cartId),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    confirmationId: text("confirmation_id").notNull(),
    status: text("status").$type<OrderStatus>().notNull().default("PLACED"),
    subtotalPaise: integer("subtotal_paise").notNull(),
    deliveryFeePaise: integer("delivery_fee_paise").notNull(),
    totalPaise: integer("total_paise").notNull(),
    etaMinutes: integer("eta_minutes").notNull().default(30),
    deliveryAddress: text("delivery_address").notNull().default(""),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    estimatedDeliveryAt: timestamp("estimated_delivery_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("orders_confirmation_id_idx").on(table.confirmationId),
    index("orders_user_idx").on(table.userId),
    index("orders_restaurant_idx").on(table.restaurantId),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    dishName: text("dish_name").notNull(),
    quantity: integer("quantity").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    specialInstructions: text("special_instructions").notNull().default(""),
  },
  (table) => [index("order_items_order_idx").on(table.orderId)],
);

export const orderConfirmations = pgTable(
  "order_confirmations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    confirmationId: text("confirmation_id").notNull(),
    cartVersion: integer("cart_version").notNull(),
    totalPaise: integer("total_paise").notNull(),
    requiresHighValueConfirm: boolean("requires_high_value_confirm").notNull().default(false),
    deliveryAddress: text("delivery_address").notNull().default(""),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    highValueApprovedAt: timestamp("high_value_approved_at", { withTimezone: true }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("order_confirmations_conf_id_idx").on(table.confirmationId),
    index("order_confirmations_user_idx").on(table.userId),
    index("order_confirmations_cart_idx").on(table.cartId),
  ],
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    label: text("label").notNull().default("session"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("auth_tokens_hash_idx").on(table.tokenHash),
    index("auth_tokens_user_idx").on(table.userId),
  ],
);

export const evalRateLimits = pgTable(
  "eval_rate_limits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientKey: text("client_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("eval_rate_limits_key_created_idx").on(table.clientKey, table.createdAt)],
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New Chat"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("conversations_user_idx").on(table.userId)],
);

export const conversationMessages = pgTable(
  "conversation_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "assistant" | "system" | "tool">().notNull(),
    content: text("content").notNull().default(""),
    toolMetadata: jsonb("tool_metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("conversation_messages_conv_idx").on(table.conversationId)],
);
