import { GoogleGenAI } from "@google/genai";

let cachedClient: GoogleGenAI | null = null;

export function hasGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 10);
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

export function getGeminiEmbeddingModel(): string {
  return process.env.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-001";
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

export async function embedTexts(texts: string[]): Promise<(number[] | null)[]> {
  const client = getGeminiClient();
  if (!client || texts.length === 0) {
    return texts.map(() => null);
  }

  const model = getGeminiEmbeddingModel();
  const results: (number[] | null)[] = [];

  for (const text of texts) {
    try {
      const response = await client.models.embedContent({
        model,
        contents: text.slice(0, 6000),
      });
      const values = response.embeddings?.[0]?.values;
      results.push(Array.isArray(values) && values.length > 0 ? values : null);
    } catch (err) {
      console.warn("[Gemini Embedding Fallback]", err);
      results.push(null);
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

  const model = getGeminiModel();
  const response = await client.models.generateContent({
    model,
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: "application/json",
      temperature: 0.35,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  // Strip optional markdown fences if any model wraps JSON
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as T;
  return { data: parsed, model };
}
