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

export async function embedTexts(
  texts: string[],
  options?: { maxWaitMs?: number }
): Promise<(number[] | null)[]> {
  const client = getGeminiClient();
  if (!client || texts.length === 0) {
    return texts.map(() => null);
  }

  const model = getGeminiEmbeddingModel();
  const results: (number[] | null)[] = new Array(texts.length).fill(null);
  // Batch chunks per single embedContent request (Gemini supports up to 100 per batch)
  const batchSize = 80;
  const maxWaitMs = options?.maxWaitMs ?? 65000;
  const startedAt = Date.now();

  for (let start = 0; start < texts.length; start += batchSize) {
    const batch = texts.slice(start, start + batchSize).map((t) => t.slice(0, 6000));
    let attempts = 0;

    while (attempts < 3) {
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
        if (isRateLimit && attempts < 3) {
          const delayMatch = msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
          const requestedWaitMs = delayMatch
            ? Math.ceil(Number(delayMatch[1]) * 1000) + 1200
            : 15000;
          const elapsed = Date.now() - startedAt;
          if (elapsed + requestedWaitMs > maxWaitMs) {
            // Stop waiting so Vercel/API request finishes cleanly with remaining chunks ready for Sync
            return results;
          }
          await new Promise((r) => setTimeout(r, requestedWaitMs));
          continue;
        }
        break;
      }
    }
  }

  return results;
}

export function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("DEADLINE_EXCEEDED") || raw.includes("504")) {
    return "Gemini request timed out (504 DEADLINE_EXCEEDED) while generating a large paper. Switched/fell back after model timeout — try regenerating or using fewer passages.";
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return "Gemini model is temporarily experiencing high demand (503 UNAVAILABLE).";
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return "Gemini API rate/quota limit reached (429 RESOURCE_EXHAUSTED). Wait a minute or check your Gemini quota.";
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("401") || raw.includes("403")) {
    return "Invalid or unauthorized Gemini API key. Check your key in Profile & Settings.";
  }
  return raw.slice(0, 220);
}

export async function generateStructuredJSON<T>(
  systemPrompt: string,
  userPrompt: string,
  options?: { timeoutMs?: number }
): Promise<{ data: T; model: string }> {
  const client = getGeminiClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const primary = getGeminiModel();
  const candidates = Array.from(
    new Set([
      primary,
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash",
      "gemini-2.0-flash",
    ])
  );
  const timeoutMs = options?.timeoutMs ?? 55000;

  let lastError: unknown = null;

  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const isGemini25 = model.startsWith("gemini-2.5");
        const response = await client.models.generateContent({
          model,
          contents: userPrompt,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            temperature: 0.35,
            ...(isGemini25 ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            httpOptions: { timeout: timeoutMs },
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
        console.warn(
          `[Gemini model=${model} attempt=${attempt + 1} failed]`,
          msg.slice(0, 220)
        );
        const isTransient =
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("504") ||
          msg.includes("DEADLINE_EXCEEDED");
        if (attempt === 0 && (msg.includes("503") || msg.includes("UNAVAILABLE"))) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        if (isTransient) {
          break;
        }
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All Gemini models failed to generate structured JSON.");
}
