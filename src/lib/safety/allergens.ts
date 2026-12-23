export const CROSS_CONTACT_DISCLAIMER =
  "Allergen data is sourced from restaurant listings; cross-contact in shared kitchens cannot be ruled out.";

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: ["peanut", "peanuts", "groundnut", "groundnuts"],
  tree_nut: ["tree_nut", "tree nut", "tree nuts", "treenut", "almond", "cashew", "walnut", "pistachio"],
  nuts: ["tree_nut", "peanut"],
  nut: ["tree_nut", "peanut"],
  dairy: ["dairy", "milk", "cheese", "paneer", "butter", "ghee", "cream", "yogurt", "curd"],
  gluten: ["gluten", "wheat", "maida", "barley", "rye"],
  soy: ["soy", "soya", "soybean", "tofu"],
  egg: ["egg", "eggs", "eggy"],
  shellfish: ["shellfish", "prawn", "prawns", "shrimp", "crab", "lobster", "mussel", "oyster"],
};

const NAME_KEYWORD_ALLERGENS: Record<string, string[]> = {
  shellfish: ["prawn", "shrimp", "crab", "lobster"],
  egg: ["egg", "omelette", "bhurji"],
  peanut: ["peanut", "groundnut"],
  tree_nut: ["cashew", "almond", "walnut", "pistachio", "kaju", "badam"],
  dairy: ["paneer", "butter", "cheese", "malai", "rabri", "kheer", "lassi", "curd", "ghee", "cream"],
  soy: ["soy", "tofu", "manchurian"],
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  for (const [canonical, synonyms] of Object.entries(ALLERGEN_SYNONYMS)) {
    if (canonical === "nuts" || canonical === "nut") continue;
    if (canonical === cleaned || synonyms.map((s) => s.replace(/[\s-]+/g, "_")).includes(cleaned)) {
      return canonical;
    }
  }
  return cleaned;
}

export function expandUserAllergens(userAllergens: string[]): string[] {
  const result = new Set<string>();
  for (const raw of userAllergens) {
    const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (cleaned === "nuts" || cleaned === "nut") {
      result.add("peanut");
      result.add("tree_nut");
    } else {
      result.add(normalizeAllergen(cleaned));
    }
  }
  return Array.from(result);
}

export interface AllergenCheckResult {
  allowed: boolean;
  conflictingAllergens: string[];
  warning?: string;
  reason?: string;
}

/**
 * Checks structured dish allergens AND conservative dish-name heuristics against
 * the user's allergen list. Rejects known conflicts and warns on missing metadata.
 */
export function checkAllergenSafety(
  userAllergens: string[],
  dish: { name: string; allergens: string[] | null | undefined; vegType?: string },
): AllergenCheckResult {
  if (!userAllergens || userAllergens.length === 0) {
    return { allowed: true, conflictingAllergens: [] };
  }

  const expandedUser = expandUserAllergens(userAllergens);
  const dishAllergensNormalized = Array.isArray(dish.allergens)
    ? dish.allergens.map(normalizeAllergen)
    : null;

  const conflicts = new Set<string>();

  if (dishAllergensNormalized) {
    for (const allergen of expandedUser) {
      if (dishAllergensNormalized.includes(allergen)) {
        conflicts.add(allergen);
      }
    }
  }

  // Conservative check: if dish is vegType 'egg' and user is allergic to 'egg'
  if (expandedUser.includes("egg") && dish.vegType === "egg") {
    conflicts.add("egg");
  }

  // Conservative check on dish name for obvious allergens (e.g., "Prawn Curry" with shellfish allergy)
  const lowerName = dish.name.toLowerCase();
  for (const allergen of expandedUser) {
    const keywords = NAME_KEYWORD_ALLERGENS[allergen];
    if (keywords && keywords.some((kw) => new RegExp(`\\b${kw}s?\\b`, "i").test(lowerName))) {
      conflicts.add(allergen);
    }
  }

  if (conflicts.size > 0) {
    const list = Array.from(conflicts);
    return {
      allowed: false,
      conflictingAllergens: list,
      reason: `"${dish.name}" conflicts with your allergen profile (${list.join(", ")}). ${CROSS_CONTACT_DISCLAIMER}`,
    };
  }

  if (dishAllergensNormalized === null) {
    return {
      allowed: false,
      conflictingAllergens: [],
      reason: `Allergen metadata is missing or unverified for "${dish.name}". Because you have declared allergen restrictions (${expandedUser.join(", ")}), this dish cannot be added automatically. Please choose a dish with verified allergen information. ${CROSS_CONTACT_DISCLAIMER}`,
      warning: `Allergen metadata is missing for "${dish.name}". ${CROSS_CONTACT_DISCLAIMER}`,
    };
  }

  return {
    allowed: true,
    conflictingAllergens: [],
    warning: CROSS_CONTACT_DISCLAIMER,
  };
}
