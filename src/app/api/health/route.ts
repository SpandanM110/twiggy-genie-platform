import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { sql } from "drizzle-orm";

export async function GET() {
  try {
    const db = await getDb();
    const [rCount] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.restaurants);
    const [dCount] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.dishes);
    return NextResponse.json({
      status: "ok",
      service: "twiggy-genie",
      timestamp: new Date().toISOString(),
      database: "connected",
      restaurants: rCount?.count ?? 0,
      dishes: dCount?.count ?? 0,
      providers: {
        groqConfigured: Boolean(process.env.GROQ_API_KEY),
        freeAiConfigured: Boolean(process.env.FREEAI_API_KEY),
      },
    });
  } catch (err) {
    console.error("Healthcheck error:", err);
    return NextResponse.json(
      { status: "error", database: "disconnected" },
      { status: 503 },
    );
  }
}
