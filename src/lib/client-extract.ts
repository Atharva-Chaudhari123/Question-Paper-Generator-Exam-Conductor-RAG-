"use client";

export const VERCEL_SAFE_UPLOAD_BYTES = 3.5 * 1024 * 1024; // 3.5 MB (safely below Vercel's 4.5 MB limit)

export function detectClientFileType(file: File): "PDF" | "DOCX" | "TXT" | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".pdf") || file.type === "application/pdf") return "PDF";
  if (
    lower.endsWith(".docx") ||
    file.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "DOCX";
  }
  if (
    lower.endsWith(".txt") ||
    lower.endsWith(".md") ||
    file.type.startsWith("text/")
  ) {
    return "TXT";
  }
  return null;
}

/**
 * Extracts text directly in the browser for files larger than Vercel's 4.5 MB
 * serverless function body limit, so large PDF/DOCX textbooks upload cleanly.
 */
export async function extractTextClientSide(file: File): Promise<string> {
  const fileType = detectClientFileType(file);
  if (!fileType) {
    throw new Error("Unsupported file format. Use PDF, DOCX, or TXT.");
  }

  let rawText = "";
  if (fileType === "TXT") {
    rawText = await file.text();
  } else if (fileType === "PDF") {
    const { getDocumentProxy, extractText } = await import("unpdf");
    const buffer = await file.arrayBuffer();
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const result = await extractText(pdf, { mergePages: true });
    rawText = Array.isArray(result.text)
      ? result.text.join("\n\n")
      : result.text;
  } else if (fileType === "DOCX") {
    const mammoth = await import("mammoth");
    const buffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    rawText = result.value || "";
  }

  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized || normalized.length < 20) {
    throw new Error(
      "Could not extract readable text from this file. Ensure it is not a scanned image-only PDF."
    );
  }

  // Keep extracted text under ~3.8 MB UTF-8 so FormData stays below Vercel's 4.5 MB limit
  return normalized.slice(0, 3_500_000);
}

export async function readApiError(
  res: Response,
  fallback: string
): Promise<string> {
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      // Non-JSON response (e.g. Vercel 413 / 504 gateway page)
    }
  }
  if (res.status === 413) {
    return "File exceeds the 4.5 MB upload limit. Please try again or paste text directly.";
  }
  if (res.status === 504) {
    return "Server timed out while indexing this document. Try a smaller file or add your Gemini API key first.";
  }
  if (res.status === 401) {
    return "Your session expired. Please sign in again.";
  }
  return fallback;
}
