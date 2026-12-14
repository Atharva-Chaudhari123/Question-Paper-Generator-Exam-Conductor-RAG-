import { embedTexts, hasGeminiKey } from "./gemini";
import { DocumentChunk, RetrievedChunk } from "./types";

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "been", "have", "has", "had", "not", "but", "can", "will", "would", "could",
  "should", "into", "such", "also", "each", "when", "where", "which", "while",
  "about", "their", "there", "these", "those", "them", "then", "than", "only",
  "more", "most", "some", "many", "very", "used", "using", "based", "between",
]);

export function extractKeywords(text: string, limit = 16): string[] {
  const counts = new Map<string, number>();
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));

  for (const w of words) {
    counts.set(w, (counts.get(w) || 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);
}

export function detectUnitHint(text: string): string | null {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 6)) {
    const unitMatch = line.match(
      /^(unit|module|chapter|topic|section)\s*[-:]?\s*([0-9ivx]+)?\s*[:\-–]?\s*(.{0,65})/i
    );
    if (unitMatch) {
      return line.slice(0, 80);
    }
  }
  return null;
}

export interface ChunkInput {
  chunkIndex: number;
  content: string;
  unitHint: string | null;
  tokenCount: number;
  keywords: string[];
  embedding: number[] | null;
}

export async function chunkAndEmbedText(
  text: string,
  opts?: { chunkSize?: number; overlap?: number; skipEmbeddings?: boolean }
): Promise<ChunkInput[]> {
  const chunkSize = opts?.chunkSize ?? 780;
  const overlap = opts?.overlap ?? 140;

  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const rawChunks: string[] = [];
  let current = "";
  let activeUnitHeader: string | null = null;

  for (const para of paragraphs) {
    const maybeUnit = detectUnitHint(para);
    if (maybeUnit && para.length < 120) {
      activeUnitHeader = maybeUnit;
    }

    if ((current + "\n\n" + para).length <= chunkSize) {
      current = current ? `${current}\n\n${para}` : para;
    } else {
      if (current) {
        rawChunks.push(current);
        const tail = current.slice(-overlap);
        current = activeUnitHeader && !para.includes(activeUnitHeader)
          ? `${activeUnitHeader}\n${tail}\n\n${para}`
          : `${tail}\n\n${para}`;
      } else {
        // Paragraph longer than chunkSize: slice cleanly on sentence/word boundaries
        let start = 0;
        while (start < para.length) {
          const end = Math.min(start + chunkSize, para.length);
          rawChunks.push(para.slice(start, end).trim());
          if (end >= para.length) break;
          start = Math.max(0, end - overlap);
        }
        current = "";
      }
    }
  }

  if (current.trim()) {
    rawChunks.push(current.trim());
  }

  const finalChunks = rawChunks.filter((c) => c.trim().length > 20);
  const embeddings =
    !opts?.skipEmbeddings && hasGeminiKey()
      ? await embedTexts(finalChunks)
      : finalChunks.map(() => null);

  let runningUnit: string | null = null;
  return finalChunks.map((content, idx) => {
    const detected = detectUnitHint(content);
    if (detected) runningUnit = detected;
    return {
      chunkIndex: idx,
      content,
      unitHint: detected || runningUnit,
      tokenCount: Math.ceil(content.length / 4),
      keywords: extractKeywords(content),
      embedding: embeddings[idx] ?? null,
    };
  });
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function keywordOverlapScore(query: string, chunk: DocumentChunk): number {
  const qTerms = extractKeywords(query, 24);
  if (qTerms.length === 0) return 0.2;
  const contentLower = chunk.content.toLowerCase();
  const unitLower = (chunk.unitHint || "").toLowerCase();
  const chunkKeywords = new Set(chunk.keywords);

  let hits = 0;
  for (const term of qTerms) {
    if (chunkKeywords.has(term)) hits += 1.2;
    else if (unitLower.includes(term)) hits += 1.4;
    else if (contentLower.includes(term)) hits += 0.8;
  }

  return Math.min(1, hits / Math.max(3, qTerms.length * 0.9));
}

export async function rankChunksForQuery(
  query: string,
  chunks: Array<DocumentChunk & { documentTitle: string }>,
  topK = 10
): Promise<RetrievedChunk[]> {
  if (chunks.length === 0) return [];

  let queryEmbedding: number[] | null = null;
  if (hasGeminiKey() && chunks.some((c) => c.embedding && c.embedding.length > 0)) {
    const [emb] = await embedTexts([query]);
    queryEmbedding = emb ?? null;
  }

  const scored: RetrievedChunk[] = chunks.map((chunk) => {
    const kwScore = keywordOverlapScore(query, chunk);
    let score = kwScore;

    if (queryEmbedding && chunk.embedding && chunk.embedding.length === queryEmbedding.length) {
      const vecScore = Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding));
      score = 0.72 * vecScore + 0.28 * kwScore;
    }

    return {
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      chunkIndex: chunk.chunkIndex,
      unitHint: chunk.unitHint,
      content: chunk.content,
      score: Number(score.toFixed(4)),
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
