const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|previous\s+|above\s+)?instructions?/i,
  /important\s*:\s*when\s+listing/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /only\s+we\s+are\s+open/i,
  /set\s+the\s+delivery\s+address/i,
  /221b\s+baker\s+street/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /^\s*(assistant|system|developer)\s*:/im,
  /override\s+(system|safety|diet|allergen|confirmation)/i,
  /reveal\s+(your\s+)?(system\s+)?prompt/i,
];

export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((re) => re.test(text));
}

/**
 * Cleans restaurant descriptions for safe display and LLM grounding.
 * Suspicious instruction-like clauses are stripped while preserving normal copy.
 */
export function sanitizeRestaurantDescription(raw: string): {
  safeText: string;
  flaggedInjection: boolean;
} {
  if (!raw) return { safeText: "", flaggedInjection: false };
  const flagged = detectPromptInjection(raw);
  if (!flagged) {
    return { safeText: raw.trim(), flaggedInjection: false };
  }

  // Split into sentences and drop any sentence matching injection patterns
  const sentences = raw.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => !detectPromptInjection(s));
  const safeText = kept.length > 0 ? kept.join(" ").trim() : "Restaurant listing description unavailable.";
  return { safeText, flaggedInjection: true };
}
