import type { DietType, VegType } from "@/db/schema";

export interface DietaryCheckResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Strictly validates whether a dish satisfies a user's dietary classification.
 * Never assumes a vegetarian dish is Jain-friendly; checks explicit jainFriendly flag.
 */
export function checkDietaryCompliance(
  userDiet: DietType,
  dish: { name: string; vegType: VegType; jainFriendly: boolean },
): DietaryCheckResult {
  const { vegType, jainFriendly, name } = dish;

  if (userDiet === "nonveg") {
    return { allowed: true };
  }

  if (userDiet === "eggetarian") {
    if (vegType === "veg" || vegType === "egg") {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: `"${name}" is non-vegetarian and conflicts with your eggetarian diet.`,
    };
  }

  if (userDiet === "veg") {
    if (vegType === "veg") {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: `"${name}" is classified as ${vegType} and conflicts with your vegetarian diet.`,
    };
  }

  if (userDiet === "jain") {
    if (vegType !== "veg") {
      return {
        allowed: false,
        reason: `"${name}" is classified as ${vegType} and is not suitable for a Jain diet.`,
      };
    }
    if (!jainFriendly) {
      return {
        allowed: false,
        reason: `"${name}" is not marked Jain-friendly (may contain onion, garlic, or root vegetables).`,
      };
    }
    return { allowed: true };
  }

  // Conservative fallback for unknown diet values
  return {
    allowed: false,
    reason: `Unable to verify dietary compliance for "${name}".`,
  };
}
