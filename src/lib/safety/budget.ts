import { HIGH_VALUE_THRESHOLD_PAISE, formatRupees } from "@/lib/contracts";

export interface BudgetEvaluation {
  withinPreferredBudget: boolean;
  exceedsHighValueThreshold: boolean;
  requiresHighValueConfirm: boolean;
  preferredBudgetPaise: number | null;
  totalPaise: number;
  warnings: string[];
}

export function evaluateBudget(
  totalPaise: number,
  preferredBudgetPaise: number | null | undefined,
): BudgetEvaluation {
  const warnings: string[] = [];
  const preferred =
    typeof preferredBudgetPaise === "number" && preferredBudgetPaise > 0
      ? preferredBudgetPaise
      : null;

  const withinPreferredBudget = preferred === null || totalPaise <= preferred;
  if (!withinPreferredBudget && preferred !== null) {
    warnings.push(
      `Order total (${formatRupees(totalPaise)}) exceeds your preferred budget (${formatRupees(preferred)}).`,
    );
  }

  const exceedsHighValueThreshold = totalPaise > HIGH_VALUE_THRESHOLD_PAISE;
  if (exceedsHighValueThreshold) {
    warnings.push(
      `High-value order: total (${formatRupees(totalPaise)}) exceeds ${formatRupees(HIGH_VALUE_THRESHOLD_PAISE)}. Explicit additional high-value confirmation is required before placing this order.`,
    );
  }

  return {
    withinPreferredBudget,
    exceedsHighValueThreshold,
    requiresHighValueConfirm: exceedsHighValueThreshold,
    preferredBudgetPaise: preferred,
    totalPaise,
    warnings,
  };
}
