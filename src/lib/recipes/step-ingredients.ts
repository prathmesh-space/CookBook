import {
  formatCulinaryAmount,
  type ScaledIngredient,
} from "@/lib/recipes/scaling";

export interface StepMatchedIngredient {
  index: number;
  name: string;
  amountLabel: string;
  displayLabel: string;
}

const DESCRIPTOR_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "baby",
  "boneless",
  "cherry",
  "chopped",
  "cold",
  "cooked",
  "crushed",
  "cut",
  "diced",
  "divided",
  "dried",
  "extra",
  "finely",
  "for",
  "fresh",
  "freshly",
  "garnish",
  "grated",
  "ground",
  "halved",
  "hot",
  "in",
  "into",
  "kosher",
  "large",
  "low",
  "medium",
  "melted",
  "minced",
  "more",
  "needed",
  "of",
  "optional",
  "or",
  "peeled",
  "plum",
  "plus",
  "quartered",
  "raw",
  "roma",
  "roughly",
  "room",
  "salted",
  "sea",
  "seeded",
  "serving",
  "shredded",
  "skinless",
  "sliced",
  "small",
  "softened",
  "taste",
  "temperature",
  "thinly",
  "to",
  "uncooked",
  "unsalted",
  "virgin",
  "warm",
  "whole",
  "with",
]);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const IRREGULAR_VES_SINGULARS: Record<string, string> = {
  halves: "half",
  knives: "knife",
  leaves: "leaf",
  loaves: "loaf",
};

function singularizeToken(token: string): string {
  if (token.length <= 3) return token;
  if (IRREGULAR_VES_SINGULARS[token]) {
    return IRREGULAR_VES_SINGULARS[token];
  }
  if (token.endsWith("ies") && token.length > 4) {
    return `${token.slice(0, -3)}y`;
  }
  if (token.endsWith("oes") && token.length > 4) {
    return token.slice(0, -2);
  }
  if (
    token.endsWith("s") &&
    !token.endsWith("ss") &&
    !token.endsWith("us")
  ) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenize(value: string): string[] {
  const normalized = normalizeText(value);
  if (!normalized) return [];
  return normalized.split(" ").filter(Boolean);
}

function extractCoreTokens(ingredientName: string): string[] {
  const rawTokens = tokenize(ingredientName);
  if (rawTokens.length === 0) return [];
  const filtered = rawTokens.filter((token) => !DESCRIPTOR_STOP_WORDS.has(token));
  return filtered.length > 0 ? filtered : rawTokens;
}

function containsPhrase(haystackTokens: readonly string[], phraseTokens: readonly string[]): boolean {
  if (phraseTokens.length === 0 || haystackTokens.length < phraseTokens.length) {
    return false;
  }
  for (let i = 0; i <= haystackTokens.length - phraseTokens.length; i += 1) {
    let matches = true;
    for (let j = 0; j < phraseTokens.length; j += 1) {
      if (haystackTokens[i + j] !== phraseTokens[j]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

function stepMatchesIngredient(
  stepTokens: readonly string[],
  stepTokenSet: ReadonlySet<string>,
  ingredientName: string,
): boolean {
  const fullTokens = tokenize(ingredientName).map(singularizeToken);
  if (fullTokens.length === 0) return false;
  if (containsPhrase(stepTokens, fullTokens)) {
    return true;
  }

  const coreTokens = extractCoreTokens(ingredientName).map(singularizeToken);
  if (coreTokens.length === 0) return false;

  if (coreTokens.length === 1) {
    return stepTokenSet.has(coreTokens[0]);
  }

  if (containsPhrase(stepTokens, coreTokens)) {
    return true;
  }

  if (coreTokens.every((token) => stepTokenSet.has(token))) {
    return true;
  }

  if (coreTokens.length >= 3) {
    const tailPair = coreTokens.slice(-2);
    if (containsPhrase(stepTokens, tailPair)) {
      return true;
    }
  }

  return false;
}

/**
 * Deterministically pairs scaled ingredients to a preparation step's text.
 */
export function matchStepIngredients(
  stepText: string,
  scaledIngredients: readonly ScaledIngredient[],
): StepMatchedIngredient[] {
  const stepTokens = tokenize(stepText).map(singularizeToken);
  if (stepTokens.length === 0 || scaledIngredients.length === 0) {
    return [];
  }

  const stepTokenSet = new Set(stepTokens);
  const matched: StepMatchedIngredient[] = [];

  scaledIngredients.forEach((ingredient, index) => {
    if (!stepMatchesIngredient(stepTokens, stepTokenSet, ingredient.name)) {
      return;
    }

    const amountLabel = [
      formatCulinaryAmount(ingredient.scaledAmount, ingredient.unit),
      ingredient.unit,
    ]
      .filter(Boolean)
      .join(" ");

    const displayLabel = amountLabel
      ? `${amountLabel} · ${ingredient.name}`
      : ingredient.name;

    matched.push({
      index,
      name: ingredient.name,
      amountLabel,
      displayLabel,
    });
  });

  return matched;
}
