import { NextResponse } from "next/server";
import { getTokenFromRequest, resolveUserByBearerToken } from "@/lib/auth";
import { searchRestaurants } from "@/lib/commerce";
import { dietSchema } from "@/lib/contracts";
import { toErrorPayload } from "@/lib/errors";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const token = await getTokenFromRequest(request);
    const user = token ? await resolveUserByBearerToken(token) : null;

    const dietParam = url.searchParams.get("diet");
    const parsedDiet = dietParam ? dietSchema.safeParse(dietParam) : null;
    const maxPriceParam = url.searchParams.get("maxPrice");
    const minRatingParam = url.searchParams.get("minRating");
    const maxEtaParam = url.searchParams.get("maxEtaMinutes");
    const limitParam = url.searchParams.get("limit");

    const result = await searchRestaurants(
      {
        query: url.searchParams.get("q") ?? url.searchParams.get("query") ?? undefined,
        city: url.searchParams.get("city") ?? undefined,
        cuisine: url.searchParams.get("cuisine") ?? undefined,
        diet: parsedDiet?.success ? parsedDiet.data : undefined,
        vegOnly: url.searchParams.get("vegOnly") === "true",
        maxPrice: maxPriceParam ? Number(maxPriceParam) : undefined,
        minRating: minRatingParam ? Number(minRatingParam) : undefined,
        openOnly: url.searchParams.get("openOnly") !== "false",
        maxEtaMinutes: maxEtaParam ? Number(maxEtaParam) : undefined,
        limit: limitParam ? Number(limitParam) : 30,
      },
      user,
    );

    return NextResponse.json(result);
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
