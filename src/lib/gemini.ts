import { AsyncLocalStorage } from "node:async_hooks";
import { GoogleGenAI } from "@google/genai";

const geminiKeyContext = new AsyncLocalStorage<string | undefined>();
const clientCache = new Map<string, GoogleGenAI>();

export function runWithGeminiKey<T>(
  apiKey: string | null | undefined,
  fn: () => Promise<T>
): Promise<T> {
  const cleaned = apiKey?.trim() || undefined;
  return geminiKeyContext.run(cleaned, fn);
}

export function getActiveGeminiKey(): string | undefined {
  const contextKey = geminiKeyContext.getStore()?.trim();
  if (contextKey && contextKey.length > 10) return contextKey;
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey && envKey.length > 10) return envKey;
  return undefined;
}

export function hasGeminiKey(): boolean {
  return Boolean(getActiveGeminiKey());
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
}

export function getGeminiEmbeddingModel(): string {
  return process.env.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-001";
}

export function getGeminiClient(explicitKey?: string): GoogleGenAI | null {
  const apiKey = explicitKey?.trim() || getActiveGeminiKey();
  if (!apiKey) return null;
  let client = clientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({ apiKey });
    if (clientCache.size > 20) {
      clientCache.clear();
    }
    clientCache.set(apiKey, client);
  }
  return client;
}

export async function verifyGeminiApiKey(
  apiKey: string
): Promise<{ valid: boolean; error?: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed || trimmed.length < 20) {
    return { valid: false, error: "API key looks too short." };
  }
  try {
    const client = new GoogleGenAI({ apiKey: trimmed });
    const res = await client.models.embedContent({
      model: getGeminiEmbeddingModel(),
      contents: "verification check",
    });
    const values = res.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      return { valid: false, error: "Key responded but did not return embeddings." };
    }
    return { valid: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("API_KEY_INVALID") || msg.includes("400") || msg.includes("403")) {
      return { valid: false, error: "Invalid or unauthorized Gemini API key." };
    }
    return { valid: false, error: `Key verification failed: ${msg.slice(0, 140)}` };
  }
}

export async function embedTexts(texts: string[]): Promise<(number[] | null)[]> {
  const client = getGeminiClient();
  if (!client || texts.length === 0) {
    return texts.map(() => null);
  }

  const model = getGeminiEmbeddingModel();
  const results: (number[] | null)[] = new Array(texts.length).fill(null);
  // Batch chunks per single embedContent request to stay well within Free Tier RPM & TPM limits
  const batchSize = 35;

  for (let start = 0; start < texts.length; start += batchSize) {
    const batch = texts.slice(start, start + batchSize).map((t) => t.slice(0, 6000));
    let attempts = 0;

    while (attempts < 4) {
      attempts++;
      try {
        const response = await client.models.embedContent({
          model,
          contents: batch,
        });
        const embeddings = response.embeddings || [];
        batch.forEach((_, offset) => {
          const values = embeddings[offset]?.values;
          results[start + offset] =
            Array.isArray(values) && values.length > 0 ? values : null;
        });
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isRateLimit = msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED");
        console.warn(`[Gemini Batch Embedding Attempt ${attempts}]`, msg.slice(0, 220));
        if (isRateLimit && attempts < 4) {
          const delayMatch = msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
          const waitMs = delayMatch
            ? Math.min(65000, Math.ceil(Number(delayMatch[1]) * 1000) + 1500)
            : 20000;
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        break;
      }
    }
  }

  return results;
}

export async function generateStructuredJSON<T>(
  systemPrompt: string,
  userPrompt: string
): Promise<{ data: T; model: string }> {
  const client = getGeminiClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const primary = getGeminiModel();
  const candidates = Array.from(
    new Set([primary, "gemini-3.5-flash-lite", "gemini-3.5-flash"])
  );

  let lastError: unknown = null;

  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await client.models.generateContent({
          model,
          contents: userPrompt,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            temperature: 0.35,
            httpOptions: { timeout: 25000 },
          },
        });

        const text = response.text?.trim();
        if (!text) {
          throw new Error(`Model ${model} returned an empty response.`);
        }

        const cleaned = text
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/```\s*$/i, "")
          .trim();

        const parsed = JSON.parse(cleaned) as T;
        return { data: parsed, model };
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[Gemini model=${model} attempt=${attempt + 1} failed]`, msg.slice(0, 220));
        if (attempt === 0 && (msg.includes("503") || msg.includes("UNAVAILABLE"))) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All Gemini models failed to generate structured JSON.");
}
