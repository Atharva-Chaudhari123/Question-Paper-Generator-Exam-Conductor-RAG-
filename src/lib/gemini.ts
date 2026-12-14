import { GoogleGenAI } from "@google/genai";

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export function hasGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 10);
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
}

export function getGeminiEmbeddingModel(): string {
  return process.env.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-001";
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export async function embedTexts(texts: string[]): Promise<(number[] | null)[]> {
  const client = getGeminiClient();
  if (!client || texts.length === 0) {
    return texts.map(() => null);
  }

  const model = getGeminiEmbeddingModel();
  const results: (number[] | null)[] = new Array(texts.length).fill(null);
  const concurrency = 4;

  for (let start = 0; start < texts.length; start += concurrency) {
    const batch = texts.slice(start, start + concurrency);
    await Promise.all(
      batch.map(async (text, offset) => {
        try {
          const response = await client.models.embedContent({
            model,
            contents: text.slice(0, 6000),
          });
          const values = response.embeddings?.[0]?.values;
          results[start + offset] =
            Array.isArray(values) && values.length > 0 ? values : null;
        } catch (err) {
          console.warn("[Gemini Embedding Error]", err);
          results[start + offset] = null;
        }
      })
    );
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
    try {
      const response = await client.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          temperature: 0.35,
          httpOptions: { timeout: 22000 },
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
      console.warn(`[Gemini model=${model} failed]`, msg);
      // Only try next candidate if model isn't found/supported or transient JSON error
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All Gemini models failed to generate structured JSON.");
}
