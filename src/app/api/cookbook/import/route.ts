import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { parseWithValidation } from "@/lib/auth/validation";
import type {
  NutritionPerServing,
  ResolvedNutritionIngredient,
} from "@/lib/domain/types";
import { getGeminiApiKey } from "@/lib/env";
import { getCulinaryNutritionService } from "@/lib/nutrition";
import { createGeminiStructuredCaller } from "@/lib/nutrition/providers";
import type { CulinaryNutritionService } from "@/lib/nutrition/usda";
import { isSafeHttpUrl, type ValidatedRecipeAuthorInput } from "@/lib/recipes/authoring";
import {
  buildRecipeImportPrompt,
  createFixtureRecipeTextExtractor,
  extractRecipeFromJsonLd,
  IMPORT_GEMINI_RESPONSE_SCHEMA,
  IMPORT_SYSTEM_INSTRUCTION,
  parseRecipeImportLlmOutput,
  stripHtmlToRecipeText,
} from "@/lib/recipes/importer";
import {
  createSsrfSafeHtmlFetcher,
  type SsrfFetchResult,
} from "@/lib/recipes/ssrf-fetch";

export const runtime = "nodejs";

const importRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("url"),
    url: z.string().trim().min(1, "Enter a recipe URL.").max(2048),
  }),
  z.object({
    mode: z.literal("text"),
    text: z
      .string()
      .trim()
      .min(10, "Paste at least a few lines of recipe text.")
      .max(60_000, "Pasted recipe text is too long."),
    sourceUrl: z.string().trim().max(2048).optional().nullable(),
  }),
]);

export interface CookbookImportHandlerDeps {
  resolveContext?: (request: Request) => Promise<CookBookRouteContext>;
  fetchHtml?: (url: string) => Promise<SsrfFetchResult>;
  extractWithLlm?: (prompt: string) => Promise<string>;
  nutritionService?: CulinaryNutritionService;
}

export interface CookbookImportResponse {
  draft: ValidatedRecipeAuthorInput;
  extractionMethod: "json_ld" | "llm";
  nutritionMeta: {
    resolvedIngredients: ResolvedNutritionIngredient[];
    unresolvedIngredients: string[];
  };
}

function resolveDefaultLlmExtractor(): (prompt: string) => Promise<string> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return createFixtureRecipeTextExtractor();
  }
  return createGeminiStructuredCaller({
    apiKey,
    systemInstruction: IMPORT_SYSTEM_INSTRUCTION,
    temperature: 0.1,
    responseSchema: IMPORT_GEMINI_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
  });
}

export function createCookbookImportHandlers(
  deps: CookbookImportHandlerDeps = {},
) {
  const resolveContext = deps.resolveContext ?? createCookBookRouteContext;
  const fetchHtml = deps.fetchHtml ?? createSsrfSafeHtmlFetcher();

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const session = await context.app.getSession();
    if (!session) {
      return context.applyCookies(
        jsonBackendError({
          code: "unauthorized",
          message: "Sign in to import recipes into your Cookbook.",
        }),
      );
    }

    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid import request payload.",
        }),
      );
    }

    const parsed = parseWithValidation(
      importRequestSchema,
      body.data,
      "Provide a recipe URL or pasted recipe text.",
    );
    if (!parsed.ok) {
      return context.applyCookies(jsonBackendError(parsed.error));
    }

    const extractWithLlm = deps.extractWithLlm ?? resolveDefaultLlmExtractor();

    let draft: ValidatedRecipeAuthorInput | null = null;
    let jsonLdNutrition: NutritionPerServing | null = null;
    let extractionMethod: "json_ld" | "llm" = "llm";

    if (parsed.data.mode === "url") {
      const fetched = await fetchHtml(parsed.data.url);
      if (!fetched.ok) {
        const status = fetched.reason === "invalid_url" ? 400 : 422;
        return context.applyCookies(
          NextResponse.json(
            {
              error: {
                code: fetched.reason,
                message: fetched.message,
              },
            },
            { status },
          ),
        );
      }

      const jsonLd = extractRecipeFromJsonLd(fetched.html, fetched.finalUrl);
      if (jsonLd) {
        draft = jsonLd.draft;
        jsonLdNutrition = jsonLd.jsonLdNutrition;
        extractionMethod = "json_ld";
      } else {
        const stripped = stripHtmlToRecipeText(fetched.html);
        if (!stripped) {
          return context.applyCookies(
            jsonBackendError({
              code: "validation_error",
              message: "No readable recipe content was found at that URL.",
            }),
          );
        }

        let rawLlm: string;
        try {
          rawLlm = await extractWithLlm(
            buildRecipeImportPrompt(stripped, fetched.finalUrl),
          );
        } catch (error) {
          console.error("[cookbook-import]", error);
          return context.applyCookies(
            jsonBackendError({
              code: "backend_error",
              message: "Unable to extract a recipe from that page right now.",
            }),
          );
        }

        const parsedLlm = parseRecipeImportLlmOutput(rawLlm, fetched.finalUrl);
        if (!parsedLlm.ok) {
          return context.applyCookies(jsonBackendError(parsedLlm.error));
        }
        draft = parsedLlm.data;
        extractionMethod = "llm";
      }
    } else {
      const safeSourceUrl =
        parsed.data.sourceUrl && isSafeHttpUrl(parsed.data.sourceUrl)
          ? parsed.data.sourceUrl
          : null;
      let rawLlm: string;
      try {
        rawLlm = await extractWithLlm(
          buildRecipeImportPrompt(parsed.data.text, safeSourceUrl),
        );
      } catch (error) {
        console.error("[cookbook-import]", error);
        return context.applyCookies(
          jsonBackendError({
            code: "backend_error",
            message: "Unable to extract a recipe from the pasted text right now.",
          }),
        );
      }

      const parsedLlm = parseRecipeImportLlmOutput(rawLlm, safeSourceUrl);
      if (!parsedLlm.ok) {
        return context.applyCookies(jsonBackendError(parsedLlm.error));
      }
      draft = parsedLlm.data;
      extractionMethod = "llm";
    }

    let nutritionPerServing: NutritionPerServing | null = jsonLdNutrition;
    let resolvedIngredients: ResolvedNutritionIngredient[] = [];
    let unresolvedIngredients: string[] = [];

    try {
      const nutritionService =
        deps.nutritionService ?? (await getCulinaryNutritionService());
      const computed = await nutritionService.computeRecipeNutrition({
        ingredients: draft.ingredients,
        servings: draft.servings,
      });
      if (computed.nutritionPerServing) {
        nutritionPerServing = computed.nutritionPerServing;
      }
      resolvedIngredients = computed.resolvedIngredients;
      unresolvedIngredients = computed.unresolvedIngredients;
    } catch (error) {
      console.warn("[cookbook-import-nutrition]", error);
    }

    const payload: CookbookImportResponse = {
      draft: {
        ...draft,
        nutritionPerServing,
      },
      extractionMethod,
      nutritionMeta: {
        resolvedIngredients,
        unresolvedIngredients,
      },
    };

    return context.applyCookies(NextResponse.json(payload, { status: 200 }));
  }

  return { POST };
}

const handlers = createCookbookImportHandlers();
export const POST = handlers.POST;
