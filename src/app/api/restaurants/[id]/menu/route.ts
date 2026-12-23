import { NextResponse } from "next/server";
import { getTokenFromRequest, resolveUserByBearerToken } from "@/lib/auth";
import { getMenu } from "@/lib/commerce";
import { dietSchema } from "@/lib/contracts";
import { toErrorPayload } from "@/lib/errors";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const token = await getTokenFromRequest(request);
    const user = token ? await resolveUserByBearerToken(token) : null;

    const dietParam = url.searchParams.get("diet");
    const parsedDiet = dietParam ? dietSchema.safeParse(dietParam) : null;
    const maxPriceParam = url.searchParams.get("maxPrice");
    const spiceMinParam = url.searchParams.get("spiceLevelMin");
    const includeUnsafe = url.searchParams.get("includeUnsafe") !== "false";

    const menu = await getMenu(id, user, {
      diet: parsedDiet?.success ? parsedDiet.data : undefined,
      maxPrice: maxPriceParam ? Number(maxPriceParam) : undefined,
      spiceLevelMin: spiceMinParam ? Number(spiceMinParam) : undefined,
      includeUnsafe,
    });
    return NextResponse.json(menu);
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
