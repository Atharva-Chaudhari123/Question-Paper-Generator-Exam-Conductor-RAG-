import { query, queryOne, runInTransaction } from "./db";
import { embedTexts, hasGeminiKey } from "./gemini";
import { DocumentChunk, QuestionPaperConfig, RetrievedChunk } from "./types";

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "been", "have", "has", "had", "not", "but", "can", "will", "would", "could",
  "should", "into", "such", "also", "each", "when", "where", "which", "while",
  "about", "their", "there", "these", "those", "them", "then", "than", "only",
  "more", "most", "some", "many", "very", "used", "using", "based", "between",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

export function extractKeywords(text: string, limit = 16): string[] {
  const counts = new Map<string, number>();
  for (const w of tokenize(text)) {
    if (w.length < 3) continue;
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
  const isLargeDoc = text.length > 40000;
  const chunkSize = opts?.chunkSize ?? (isLargeDoc ? 1150 : 780);
  const overlap = opts?.overlap ?? (isLargeDoc ? 170 : 140);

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
        current =
          activeUnitHeader && !para.includes(activeUnitHeader)
            ? `${activeUnitHeader}\n${tail}\n\n${para}`
            : `${tail}\n\n${para}`;
      } else {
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
      ? await embedTexts(finalChunks, { maxWaitMs: 12000 })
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

/**
 * Ensures any processed chunks in PostgreSQL missing Gemini embeddings get embedded
 * when a Gemini API key is available.
 */
export async function ensureMissingEmbeddings(
  teacherId: string,
  documentIds?: string[]
): Promise<{ embeddedNow: number; totalChunks: number }> {
  if (!hasGeminiKey()) {
    return { embeddedNow: 0, totalChunks: 0 };
  }

  let rows: Array<{ id: string; content: string }>;
  let totalCountRow: { total: number | string } | null;

  if (documentIds && documentIds.length > 0) {
    rows = await query<{ id: string; content: string }>(
      `SELECT id, content FROM document_chunks
       WHERE teacher_id = $1 AND document_id = ANY($2::text[]) AND embedding_json IS NULL
       LIMIT 60`,
      [teacherId, documentIds]
    );
    totalCountRow = await queryOne<{ total: number | string }>(
      `SELECT COUNT(*)::int as total FROM document_chunks
       WHERE teacher_id = $1 AND document_id = ANY($2::text[])`,
      [teacherId, documentIds]
    );
  } else {
    rows = await query<{ id: string; content: string }>(
      `SELECT id, content FROM document_chunks
       WHERE teacher_id = $1 AND embedding_json IS NULL
       LIMIT 60`,
      [teacherId]
    );
    totalCountRow = await queryOne<{ total: number | string }>(
      `SELECT COUNT(*)::int as total FROM document_chunks WHERE teacher_id = $1`,
      [teacherId]
    );
  }

  const totalChunks = Number(totalCountRow?.total || 0);
  if (rows.length === 0) {
    return { embeddedNow: 0, totalChunks };
  }

  const vectors = await embedTexts(rows.map((r) => r.content), {
    maxWaitMs: 12000,
  });
  const statements: Array<{ text: string; params?: unknown[] }> = [];

  rows.forEach((row, idx) => {
    const vec = vectors[idx];
    if (vec && vec.length > 0) {
      statements.push({
        text: `UPDATE document_chunks SET embedding_json = $1 WHERE id = $2`,
        params: [JSON.stringify(vec), row.id],
      });
    }
  });

  if (statements.length > 0) {
    for (let i = 0; i < statements.length; i += 25) {
      await runInTransaction(statements.slice(i, i + 25));
    }
  }

  return { embeddedNow: statements.length, totalChunks };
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

/**
 * Computes normalized BM25 scores (0..1) over the chunk corpus.
 */
function computeBM25Scores(
  query: string,
  chunks: Array<DocumentChunk & { documentTitle: string }>
): number[] {
  const qTerms = Array.from(new Set(tokenize(query)));
  if (qTerms.length === 0 || chunks.length === 0) {
    return chunks.map(() => 0.15);
  }

  const docTokens = chunks.map((c) => tokenize(`${c.unitHint || ""} ${c.content}`));
  const avgLen =
    docTokens.reduce((sum, t) => sum + t.length, 0) / Math.max(1, docTokens.length);
  const k1 = 1.5;
  const b = 0.75;
  const N = chunks.length;

  const df = new Map<string, number>();
  for (const term of qTerms) {
    let count = 0;
    for (const tokens of docTokens) {
      if (tokens.includes(term)) count++;
    }
    df.set(term, count);
  }

  const rawScores = docTokens.map((tokens) => {
    const tfMap = new Map<string, number>();
    for (const t of tokens) tfMap.set(t, (tfMap.get(t) || 0) + 1);
    const dl = tokens.length || 1;
    let score = 0;

    for (const term of qTerms) {
      const tf = tfMap.get(term) || 0;
      if (tf === 0) continue;
      const n = df.get(term) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      const num = tf * (k1 + 1);
      const den = tf + k1 * (1 - b + (b * dl) / avgLen);
      score += idf * (num / den);
    }
    return score;
  });

  const maxScore = Math.max(...rawScores, 0.0001);
  return rawScores.map((s) => Number((s / maxScore).toFixed(4)));
}

export async function rankChunksForQuery(
  query: string,
  chunks: Array<DocumentChunk & { documentTitle: string }>,
  topK = 10,
  precomputedQueryEmbedding?: number[] | null
): Promise<RetrievedChunk[]> {
  if (chunks.length === 0) return [];

  let queryEmbedding: number[] | null = precomputedQueryEmbedding ?? null;
  if (
    !queryEmbedding &&
    hasGeminiKey() &&
    chunks.some((c) => c.embedding && c.embedding.length > 0)
  ) {
    const [emb] = await embedTexts([query]);
    queryEmbedding = emb ?? null;
  }

  const bm25Scores = computeBM25Scores(query, chunks);
  const vecScores = chunks.map((chunk) => {
    if (
      queryEmbedding &&
      chunk.embedding &&
      chunk.embedding.length === queryEmbedding.length
    ) {
      return Number(Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding)).toFixed(4));
    }
    return 0;
  });

  const hasVectors = Boolean(queryEmbedding && vecScores.some((v) => v > 0));

  // Reciprocal Rank Fusion (RRF) ranks
  const vecOrder = chunks
    .map((_, i) => ({ i, s: vecScores[i] }))
    .sort((a, b) => b.s - a.s);
  const bm25Order = chunks
    .map((_, i) => ({ i, s: bm25Scores[i] }))
    .sort((a, b) => b.s - a.s);

  const vecRankMap = new Map<number, number>();
  vecOrder.forEach((item, rank) => vecRankMap.set(item.i, rank + 1));
  const bm25RankMap = new Map<number, number>();
  bm25Order.forEach((item, rank) => bm25RankMap.set(item.i, rank + 1));

  const queryLower = query.toLowerCase();

  const scored: RetrievedChunk[] = chunks.map((chunk, idx) => {
    const vecScore = vecScores[idx];
    const kwScore = bm25Scores[idx];
    const unitBoost =
      chunk.unitHint && queryLower.includes(chunk.unitHint.toLowerCase().slice(0, 12))
        ? 0.08
        : 0;

    let fusedScore = kwScore + unitBoost;
    if (hasVectors) {
      const rrf =
        1 / (60 + (vecRankMap.get(idx) || 999)) +
        1 / (60 + (bm25RankMap.get(idx) || 999));
      // Blend absolute similarity + RRF normalized
      fusedScore = 0.62 * vecScore + 0.25 * kwScore + 0.13 * (rrf * 30) + unitBoost;
    }

    return {
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      chunkIndex: chunk.chunkIndex,
      unitHint: chunk.unitHint,
      content: chunk.content,
      score: Number(Math.min(1, fusedScore).toFixed(4)),
      vectorScore: hasVectors ? vecScore : undefined,
      keywordScore: kwScore,
      matchedQuery: query,
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * Multi-Query Per-Unit RAG Retrieval:
 * Ensures every selected syllabus unit gets dedicated retrieved passages,
 * avoiding single-query over-concentration on one chapter.
 */
export async function retrieveChunksForBlueprint(
  config: QuestionPaperConfig,
  chunks: Array<DocumentChunk & { documentTitle: string }>,
  totalLimit = 18
): Promise<{ passages: RetrievedChunk[]; strategy: string }> {
  if (chunks.length === 0) {
    return { passages: [], strategy: "no-chunks" };
  }

  const queries: string[] = [];
  if (config.units && config.units.length > 0) {
    for (const unit of config.units) {
      queries.push(`${config.subject} ${unit} ${config.additionalInstructions || ""}`.trim());
    }
  }
  queries.push(
    `${config.subject} ${config.examName} ${config.additionalInstructions || ""}`.trim()
  );

  // Batch embed all queries at once if Gemini vectors exist
  const hasVectors = hasGeminiKey() && chunks.some((c) => c.embedding && c.embedding.length > 0);
  const queryEmbeddings = hasVectors ? await embedTexts(queries) : queries.map(() => null);

  const perQueryK = Math.max(3, Math.ceil(totalLimit / queries.length) + 1);
  const byChunkId = new Map<string, RetrievedChunk>();

  for (let i = 0; i < queries.length; i++) {
    const ranked = await rankChunksForQuery(
      queries[i],
      chunks,
      perQueryK,
      queryEmbeddings[i]
    );
    for (const item of ranked) {
      const existing = byChunkId.get(item.chunkId);
      if (!existing || item.score > existing.score) {
        byChunkId.set(item.chunkId, item);
      }
    }
  }

  const passages = Array.from(byChunkId.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, totalLimit);

  return {
    passages,
    strategy: hasVectors
      ? "multi-query-hybrid-vector-bm25-rrf"
      : "multi-query-bm25-keyword",
  };
}
