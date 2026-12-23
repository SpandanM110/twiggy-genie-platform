import { NextResponse } from "next/server";
import { checkEvalRateLimit, createEvalUserAndToken } from "@/lib/auth";
import { evalTokenRequestSchema } from "@/lib/contracts";
import { isEvalModeEnabled } from "@/lib/env";
import { AppError, toErrorPayload } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    if (!isEvalModeEnabled()) {
      throw new AppError(
        "Evaluation token endpoint is disabled in this environment.",
        403,
        "EVAL_MODE_DISABLED",
      );
    }

    // Optional API key guard if EVAL_API_KEY is explicitly configured
    const configuredKey = process.env.EVAL_API_KEY?.trim();
    if (configuredKey) {
      const providedKey = request.headers.get("x-eval-key")?.trim();
      if (providedKey !== configuredKey) {
        throw new AppError("Invalid or missing X-Eval-Key header.", 401, "INVALID_EVAL_KEY");
      }
    }

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "local";

    if (!(await checkEvalRateLimit(ip, 60, 60_000))) {
      throw new AppError("Rate limit exceeded for evaluation tokens.", 429, "RATE_LIMITED");
    }

    const raw = await request.json();
    const parsed = evalTokenRequestSchema.parse(raw);

    const { token, userId, expiresAt } = await createEvalUserAndToken({
      diet: parsed.profile.diet,
      allergens: parsed.profile.allergens,
      city: parsed.profile.city,
      budget: parsed.profile.budget,
    });

    return NextResponse.json(
      {
        token,
        userId,
        expiresAt: expiresAt.toISOString(),
        profile: parsed.profile,
      },
      { status: 201 },
    );
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
