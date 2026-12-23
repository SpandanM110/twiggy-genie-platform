import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { SCHEMA_DDL } from "./ddl";
import { getDb } from "./index";
import { seedDatasetIntoDb } from "./seed-core";

function loadEnvFileIfPresent(filename: string) {
  const filePath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvFileIfPresent(".env.local");
  loadEnvFileIfPresent(".env");

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.warn("DATABASE_URL not set; seeding local embedded PGlite instance.");
  } else if (databaseUrl.startsWith("postgres://") || databaseUrl.startsWith("postgresql://")) {
    console.log("Connecting to PostgreSQL / Neon to apply schema DDL...");
    const client = postgres(databaseUrl, { max: 1, prepare: false, ssl: "require" });
    try {
      await client.unsafe(SCHEMA_DDL);
      console.log("Schema DDL applied cleanly.");
    } finally {
      await client.end();
    }
  }

  const db = await getDb();
  const result = await seedDatasetIntoDb(db);
  console.log(
    JSON.stringify(
      {
        status: "ok",
        target: databaseUrl?.includes("neon.tech") ? "neon-postgres" : "postgres",
        restaurantsImported: result.restaurantsImported,
        dishesImported: result.dishesImported,
        warningCount: result.warnings.length,
        warnings: result.warnings.slice(0, 10),
        datasetDir: result.datasetDir,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
