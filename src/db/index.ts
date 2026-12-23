import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import type { PgDatabase } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema";
import { SCHEMA_DDL } from "./ddl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppDatabase = PgDatabase<any, typeof schema>;

declare global {
  // eslint-disable-next-line no-var
  var __twiggyDb: AppDatabase | undefined;
  // eslint-disable-next-line no-var
  var __twiggyDbReady: Promise<AppDatabase> | undefined;
  // eslint-disable-next-line no-var
  var __twiggyPgClient: ReturnType<typeof postgres> | undefined;
}

export function setDatabaseForTesting(db: AppDatabase): void {
  globalThis.__twiggyDb = db;
  globalThis.__twiggyDbReady = Promise.resolve(db);
}

export function resetDatabaseForTesting(): void {
  globalThis.__twiggyDb = undefined;
  globalThis.__twiggyDbReady = undefined;
}

async function initDatabase(): Promise<AppDatabase> {
  if (globalThis.__twiggyDb) {
    return globalThis.__twiggyDb;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl && (databaseUrl.startsWith("postgres://") || databaseUrl.startsWith("postgresql://"))) {
    const client = postgres(databaseUrl, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 15,
      prepare: false,
    });
    globalThis.__twiggyPgClient = client;
    const db = drizzlePostgres(client, { schema });
    globalThis.__twiggyDb = db;
    return db;
  }

  // Fallback for local zero-config development & tests using embedded PostgreSQL (PGlite)
  const { PGlite } = await import("@electric-sql/pglite");
  const isMemory = databaseUrl === "pglite://memory" || process.env.NODE_ENV === "test";
  const dataDir =
    !isMemory && databaseUrl?.startsWith("pglite://")
      ? databaseUrl.replace("pglite://", "")
      : isMemory
        ? undefined
        : ".twiggy-pglite";

  const pglite = dataDir ? new PGlite(dataDir) : new PGlite();
  await pglite.exec(SCHEMA_DDL);

  const db = drizzlePglite(pglite, { schema });
  globalThis.__twiggyDb = db;

  // Auto-seed dataset once on fresh embedded DB so local preview works immediately
  const existing = await db.select({ id: schema.restaurants.id }).from(schema.restaurants).limit(1);
  if (existing.length === 0) {
    const { seedDatasetIntoDb } = await import("./seed-core");
    await seedDatasetIntoDb(db);
  }

  return db;
}

export async function getDb(): Promise<AppDatabase> {
  if (globalThis.__twiggyDb) {
    return globalThis.__twiggyDb;
  }
  if (!globalThis.__twiggyDbReady) {
    globalThis.__twiggyDbReady = initDatabase();
  }
  return globalThis.__twiggyDbReady;
}

export { schema };
