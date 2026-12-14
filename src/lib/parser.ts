import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { DocumentFileType } from "./types";

export function detectFileType(fileName: string, mimeType?: string): DocumentFileType | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf") || mimeType === "application/pdf") return "PDF";
  if (
    lower.endsWith(".docx") ||
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "DOCX";
  }
  if (lower.endsWith(".txt") || lower.endsWith(".md") || mimeType?.startsWith("text/")) {
    return "TXT";
  }
  return null;
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  fileType: DocumentFileType
): Promise<string> {
  let rawText = "";

  if (fileType === "PDF") {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const result = await extractText(pdf, { mergePages: true });
    rawText = Array.isArray(result.text) ? result.text.join("\n\n") : result.text;
  } else if (fileType === "DOCX") {
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || "";
  } else {
    rawText = buffer.toString("utf-8");
  }

  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized || normalized.length < 20) {
    throw new Error(
      "Could not extract readable text from this file. Please ensure it is not a scanned image-only PDF."
    );
  }

  return normalized;
}
