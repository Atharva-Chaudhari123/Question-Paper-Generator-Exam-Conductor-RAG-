import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacherId } from "@/lib/auth-context";
import { getGeminiEmbeddingModel, hasGeminiKey } from "@/lib/gemini";
import { ensureMissingEmbeddings, rankChunksForQuery } from "@/lib/rag";
import { getChunksForDocuments } from "@/lib/repositories";

export async function POST(req: NextRequest) {
  try {
    const teacherId = await getCurrentTeacherId();
    const { query, documentIds, topK } = (await req.json()) as {
      query: string;
      documentIds?: string[];
      topK?: number;
    };

    if (!query || !query.trim()) {
      return NextResponse.json(
        { error: "Search query is required." },
        { status: 400 }
      );
    }

    if (hasGeminiKey()) {
      await ensureMissingEmbeddings(teacherId, documentIds);
    }

    const chunks = getChunksForDocuments(teacherId, documentIds);
    const results = await rankChunksForQuery(
      query.trim(),
      chunks,
      Math.min(20, Math.max(1, topK || 6))
    );

    const hasVectors = results.some((r) => typeof r.vectorScore === "number");

    return NextResponse.json({
      query: query.trim(),
      retrievalMode: hasVectors
        ? `Hybrid Dense Vector (${getGeminiEmbeddingModel()}) + BM25 RRF`
        : "BM25 Keyword Retrieval",
      corpusChunkCount: chunks.length,
      results,
    });
  } catch (error) {
    console.error("[POST /api/rag/search]", error);
    return NextResponse.json(
      { error: "Failed to run RAG search." },
      { status: 500 }
    );
  }
}
