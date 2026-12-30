"use client";

import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  FileText,
  FileUp,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Type,
  X,
} from "lucide-react";
import {
  detectClientFileType,
  extractTextClientSide,
  readApiError,
  VERCEL_SAFE_UPLOAD_BYTES,
} from "@/lib/client-extract";
import { StudyDocument } from "@/lib/types";

interface ChunkPreview {
  id: string;
  chunkIndex: number;
  unitHint: string | null;
  tokenCount: number;
  content: string;
  hasEmbedding?: boolean;
}

interface FlowStepMaterialsProps {
  documents: StudyDocument[];
  hasGeminiKey?: boolean;
  onRequestGeminiKey?: () => void;
  onRefreshDocuments: () => Promise<StudyDocument[]>;
  onNext: () => void;
  onSubStepSummary?: (summary: string | null) => void;
}

export function FlowStepMaterials({
  documents,
  hasGeminiKey = true,
  onRequestGeminiKey,
  onRefreshDocuments,
  onNext,
  onSubStepSummary,
}: FlowStepMaterialsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [subStep, setSubStep] = useState<"choose" | "details" | "processing" | "library">(
    documents.length > 0 ? "library" : "choose"
  );
  const [uploadMode, setUploadMode] = useState<"file" | "text">("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState("");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [processStage, setProcessStage] = useState("Extracting educational text...");
  const [lastUploadedTitle, setLastUploadedTitle] = useState<string | null>(null);

  // Inspect modal state
  const [inspectDoc, setInspectDoc] = useState<StudyDocument | null>(null);
  const [inspectChunks, setInspectChunks] = useState<ChunkPreview[]>([]);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setError(null);
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    }
    onSubStepSummary?.(file.name);
    setSubStep("details");
  };

  const handleProceedFromText = () => {
    if (!rawText.trim() || rawText.trim().length < 40) {
      setError("Please paste at least a short paragraph (40+ characters) of syllabus or notes.");
      return;
    }
    setError(null);
    onSubStepSummary?.("Pasted Text Notes");
    setSubStep("details");
  };

  const handleProcessUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!subject.trim()) {
      setError("Please enter the subject name.");
      return;
    }
    if (uploadMode === "file" && !selectedFile) {
      setError("Please choose a file to upload.");
      setSubStep("choose");
      return;
    }
    if (uploadMode === "text" && rawText.trim().length < 40) {
      setError("Please paste at least 40 characters of study material.");
      setSubStep("choose");
      return;
    }

    setSubStep("processing");
    setProcessStage("Reading and extracting clean syllabus text...");

    const t1 = setTimeout(
      () => setProcessStage("Splitting into RAG knowledge chunks & detecting units..."),
      1200
    );
    const t2 = setTimeout(
      () => setProcessStage("Generating semantic vector embeddings..."),
      2600
    );

    try {
      const formData = new FormData();
      if (uploadMode === "file" && selectedFile) {
        if (selectedFile.size > VERCEL_SAFE_UPLOAD_BYTES) {
          setProcessStage(
            "Large file detected — extracting PDF/DOCX text cleanly in browser..."
          );
          const clientExtracted = await extractTextClientSide(selectedFile);
          const detectedType = detectClientFileType(selectedFile) || "PDF";
          formData.append("rawText", clientExtracted);
          formData.append("originalFileName", selectedFile.name);
          formData.append("originalFileSize", String(selectedFile.size));
          formData.append("originalFileType", detectedType);
        } else {
          formData.append("file", selectedFile);
        }
      } else {
        formData.append("rawText", rawText.trim());
      }
      formData.append(
        "title",
        title.trim() || selectedFile?.name || `${subject.trim()} Notes`
      );
      formData.append("subject", subject.trim());
      formData.append("academicLevel", "Undergraduate");

      const res = await fetch("/api/documents", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const errMessage = await readApiError(
          res,
          "Failed to process study material."
        );
        setError(errMessage);
        setSubStep("details");
        return;
      }
      const data = await res.json().catch(() => ({}));

      setLastUploadedTitle(data.document?.title || title.trim());
      onSubStepSummary?.(subject.trim());
      await onRefreshDocuments();
      setSelectedFile(null);
      setRawText("");
      setTitle("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      setSubStep("library");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while processing document."
      );
      setSubStep("details");
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
    }
  };

  const handleInspect = async (doc: StudyDocument) => {
    setInspectDoc(doc);
    setInspectChunks([]);
    setLoadingInspect(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}`);
      const data = await res.json();
      if (data.document) setInspectDoc(data.document);
      setInspectChunks(data.chunks || []);
    } finally {
      setLoadingInspect(false);
    }
  };

  const handleDelete = async (doc: StudyDocument) => {
    setDeletingId(doc.id);
    try {
      await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
      if (inspectDoc?.id === doc.id) setInspectDoc(null);
      const updated = await onRefreshDocuments();
      if (updated.length === 0) {
        setSubStep("choose");
      }
    } finally {
      setDeletingId(null);
    }
  };

  const startUploadLoop = () => {
    setError(null);
    setSelectedFile(null);
    setRawText("");
    setTitle("");
    setSubStep("choose");
  };

  // --- SUB-STEP 1A: CHOOSE FILE OR PASTE TEXT ---
  if (subStep === "choose") {
    return (
      <div className="mx-auto w-full max-w-xl animate-in fade-in duration-300">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1769F5]/20 text-[#60a5fa] ring-1 ring-[#1769F5]/40">
            <FileUp className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
              Step 1 of 5 · Study Material
            </p>
            <h2 className="text-xl font-bold text-white sm:text-2xl">
              Add your syllabus, textbook, or notes
            </h2>
          </div>
        </div>

        <div className="rounded-2xl border border-white/15 bg-white/8 p-5 backdrop-blur-xl shadow-2xl">
          {/* Mode selector list (Neon style) */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-black/25 p-1">
            <button
              type="button"
              onClick={() => {
                setUploadMode("file");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition ${
                uploadMode === "file"
                  ? "bg-[#1769F5] text-white shadow-sm"
                  : "text-blue-100/70 hover:text-white"
              }`}
            >
              <FileUp className="h-4 w-4" />
              Upload PDF / DOCX
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadMode("text");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition ${
                uploadMode === "text"
                  ? "bg-[#1769F5] text-white shadow-sm"
                  : "text-blue-100/70 hover:text-white"
              }`}
            >
              <Type className="h-4 w-4" />
              Paste Raw Text
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {uploadMode === "file" ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilePick(e.dataTransfer.files?.[0] || null);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 cursor-pointer rounded-xl border border-dashed border-blue-300/35 bg-[#09245E]/40 p-8 text-center transition hover:border-[#1769F5] hover:bg-[#1769F5]/10"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                className="hidden"
                onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
              />
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1769F5]/20 text-blue-300">
                <FileText className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-white">
                {selectedFile ? selectedFile.name : "Drop PDF, DOCX, or TXT here"}
              </p>
              <p className="mt-1 text-xs text-blue-200/70">
                Click to browse your computer · Syllabus, lecture notes, or reference chapters
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <textarea
                rows={6}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste your syllabus units, module outline, or lecture notes here..."
                className="w-full rounded-xl border border-white/15 bg-[#04102b]/80 p-3.5 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleProceedFromText}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-[#1769F5]/30 transition hover:bg-blue-500"
                >
                  Continue <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {documents.length > 0 && (
            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3.5">
              <button
                type="button"
                onClick={() => setSubStep("library")}
                className="text-xs font-medium text-blue-200 hover:text-white"
              >
                View {documents.length} uploaded document{documents.length > 1 ? "s" : ""}
              </button>
              <button
                type="button"
                onClick={onNext}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300 hover:text-white"
              >
                Skip to Blueprint <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- SUB-STEP 1B: TITLE & SUBJECT ---
  if (subStep === "details") {
    return (
      <div className="mx-auto w-full max-w-xl animate-in fade-in duration-300">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1769F5]/20 text-blue-300 ring-1 ring-[#1769F5]/40">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
              Step 1 of 5 · Label Material
            </p>
            <h2 className="text-xl font-bold text-white sm:text-2xl">
              Name this study material &amp; subject
            </h2>
          </div>
        </div>

        <form
          onSubmit={handleProcessUpload}
          className="space-y-4 rounded-2xl border border-white/15 bg-white/8 p-6 backdrop-blur-xl shadow-2xl"
        >
          {!hasGeminiKey && onRequestGeminiKey && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100">
              <span>
                Add your <strong>Gemini API key</strong> to create vector embeddings.
              </span>
              <button
                type="button"
                onClick={onRequestGeminiKey}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-[#09245E] hover:bg-amber-300"
              >
                <KeyRound className="h-3 w-3" /> Add Gemini Key
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-blue-100">
              Document Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Unit 1-4 Computer Networks Notes"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3.5 py-2.5 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-blue-100">
              Subject Name *
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Computer Networks (CS301)"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3.5 py-2.5 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setSubStep("choose")}
              className="rounded-xl px-3 py-2 text-xs font-medium text-blue-200 hover:bg-white/10 hover:text-white"
            >
              Change file/text
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#1769F5]/30 transition hover:bg-blue-500"
            >
              Proceed <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    );
  }

  // --- SUB-STEP 1C: WAITING ANIMATION ---
  if (subStep === "processing") {
    return (
      <div className="mx-auto w-full max-w-md text-center animate-in fade-in duration-300">
        <div className="rounded-3xl border border-white/15 bg-white/10 p-8 backdrop-blur-xl shadow-2xl">
          <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#1769F5]/30" />
            <span className="absolute inset-2 animate-pulse rounded-full bg-[#1769F5]/20 ring-1 ring-[#1769F5]/50" />
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1769F5] text-white shadow-lg shadow-[#1769F5]/40">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
          </div>

          <h3 className="mt-6 text-lg font-bold text-white">
            Preparing your Knowledge Base
          </h3>
          <p className="mt-2 text-xs font-medium text-blue-200">{processStage}</p>

          <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-[#1769F5] to-cyan-300" />
          </div>
        </div>
      </div>
    );
  }

  // --- SUB-STEP 1D: UPLOADED DOCUMENTS + LOOP ---
  return (
    <div className="mx-auto w-full max-w-3xl animate-in fade-in duration-300">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
            Step 1 of 5 · Study Material Ready
          </p>
          <h2 className="text-xl font-bold text-white sm:text-2xl">
            Your uploaded study materials ({documents.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={startUploadLoop}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
        >
          <Plus className="h-3.5 w-3.5" />
          Upload More Documents
        </button>
      </div>

      {lastUploadedTitle && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-medium text-emerald-100">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            <strong>{lastUploadedTitle}</strong> processed and indexed for AI question generation.
          </span>
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-white/15 bg-white/8 p-5 backdrop-blur-xl shadow-2xl">
        <div className="max-h-[42vh] space-y-2.5 overflow-y-auto pr-1">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-white/15 bg-[#04102b]/70 p-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#1769F5]/25 px-2 py-0.5 text-[10px] font-bold text-blue-200">
                    {doc.fileType}
                  </span>
                  <h3 className="truncate text-sm font-semibold text-white">
                    {doc.title}
                  </h3>
                </div>
                <p className="mt-1 flex items-center gap-2 text-xs text-blue-200/75">
                  <span>{doc.subject}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3 w-3" /> {doc.chunkCount} chunks
                  </span>
                  {typeof doc.embeddedChunkCount === "number" && (
                    <>
                      <span>·</span>
                      <span className="text-emerald-300">
                        {doc.embeddedChunkCount} vectors
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleInspect(doc)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  <Eye className="h-3.5 w-3.5" /> Inspect
                </button>
                <button
                  type="button"
                  disabled={deletingId === doc.id}
                  onClick={() => handleDelete(doc)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {deletingId === doc.id ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={startUploadLoop}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-200 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add another file or note
          </button>

          <button
            type="button"
            disabled={documents.length === 0}
            onClick={onNext}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#1769F5]/30 transition hover:bg-blue-500 disabled:opacity-40"
          >
            Next: Configure Blueprint <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Inspect Modal */}
      {inspectDoc &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <div>
                  <h3 className="text-sm font-bold text-[#09245E]">
                    {inspectDoc.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {inspectDoc.subject} · {inspectDoc.chunkCount} indexed passages
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectDoc(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {loadingInspect ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Loading extracted RAG chunks...
                  </div>
                ) : (
                  inspectChunks.map((chunk) => (
                    <div
                      key={chunk.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                    >
                      <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#1769F5]">
                        <span>
                          Chunk #{chunk.chunkIndex + 1}
                          {chunk.unitHint ? ` · ${chunk.unitHint}` : ""}
                        </span>
                        <span className="text-slate-500">{chunk.tokenCount} words</span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                        {chunk.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
