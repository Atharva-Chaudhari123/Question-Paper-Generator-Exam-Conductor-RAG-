"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Database,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from "lucide-react";
import {
  detectClientFileType,
  extractTextClientSide,
  readApiError,
  VERCEL_SAFE_UPLOAD_BYTES,
} from "@/lib/client-extract";
import { DocumentStatusBadge } from "@/components/StatusBadges";
import { RetrievedChunk, StudyDocument } from "@/lib/types";

interface ChunkPreview {
  id: string;
  chunkIndex: number;
  unitHint: string | null;
  tokenCount: number;
  keywords: string[];
  content: string;
  hasEmbedding: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function StudyMaterialsPage() {
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [needsGeminiKey, setNeedsGeminiKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Upload mode: file vs pasted text
  const [uploadMode, setUploadMode] = useState<"file" | "text">("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState("");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [academicLevel, setAcademicLevel] = useState("");
  const [unitTags, setUnitTags] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Live RAG Search Playground
  const [ragQuery, setRagQuery] = useState("");
  const [ragSearching, setRagSearching] = useState(false);
  const [ragModeLabel, setRagModeLabel] = useState<string | null>(null);
  const [ragResults, setRagResults] = useState<RetrievedChunk[]>([]);

  // Preview Modal
  const [previewDoc, setPreviewDoc] = useState<StudyDocument | null>(null);
  const [previewChunks, setPreviewChunks] = useState<ChunkPreview[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Replace file state
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);

  const loadDocuments = async () => {
    try {
      const res = await fetch("/api/documents");
      const data = await res.json();
      setDocuments(data.documents || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/documents").then((res) => res.json()),
      fetch("/api/profile").then((res) => res.json()),
    ])
      .then(([docData, profData]) => {
        if (active) {
          setDocuments(docData.documents || []);
          setNeedsGeminiKey(profData.teacher?.activeAiSource === "local-fallback");
        }
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalChunks = documents.reduce((s, d) => s + (d.chunkCount || 0), 0);
  const totalEmbedded = documents.reduce(
    (s, d) => s + (d.embeddedChunkCount || 0),
    0
  );

  const handleFilePick = (file: File | null) => {
    setUploadError(null);
    setUploadSuccess(null);
    setSelectedFile(file);
    if (file && !title) {
      setTitle(
        file.name.replace(/\.(pdf|docx|txt|md)$/i, "").replace(/[_-]+/g, " ")
      );
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadMode === "file" && !selectedFile) {
      setUploadError("Please choose a PDF, DOCX, or TXT file first.");
      return;
    }
    if (uploadMode === "text" && rawText.trim().length < 20) {
      setUploadError("Please paste at least 20 characters of syllabus or notes text.");
      return;
    }

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const formData = new FormData();
      if (uploadMode === "file" && selectedFile) {
        if (selectedFile.size > VERCEL_SAFE_UPLOAD_BYTES) {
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
        title.trim() || selectedFile?.name || `${subject} Notes`
      );
      formData.append("subject", subject.trim());
      formData.append("academicLevel", academicLevel.trim());
      formData.append("unitTags", unitTags.trim());

      const res = await fetch("/api/documents", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        setUploadError(await readApiError(res, "Upload failed."));
      } else {
        const data = await res.json();
        setUploadSuccess(
          `"${data.document.title}" processed into ${data.document.chunkCount} chunks (${data.document.embeddedChunkCount || 0} vector embeddings).`
        );
        setSelectedFile(null);
        setRawText("");
        setTitle("");
        setUnitTags("");
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
      await loadDocuments();
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : "Network error while uploading study material."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleReindexEmbeddings = async () => {
    setReindexing(true);
    setUploadError(null);
    setUploadSuccess(null);
    try {
      const res = await fetch("/api/documents/reindex", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error || "Failed to index vector embeddings.");
      } else {
        if (data.documents) setDocuments(data.documents);
        setUploadSuccess(
          `Vector RAG ready: embedded ${data.embeddedNow} new chunk(s) (${data.totalChunks} total) using ${data.embeddingModel}.`
        );
      }
    } finally {
      setReindexing(false);
    }
  };

  const handleRagSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragQuery.trim()) return;
    setRagSearching(true);
    try {
      const res = await fetch("/api/rag/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: ragQuery.trim(), topK: 5 }),
      });
      const data = await res.json();
      if (data.results) setRagResults(data.results);
      if (data.retrievalMode) setRagModeLabel(data.retrievalMode);
      await loadDocuments();
    } finally {
      setRagSearching(false);
    }
  };

  const handlePreview = async (doc: StudyDocument) => {
    setPreviewDoc(doc);
    setPreviewChunks([]);
    setLoadingPreview(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}`);
      const data = await res.json();
      if (data.document) setPreviewDoc(data.document);
      setPreviewChunks(data.chunks || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDelete = async (doc: StudyDocument) => {
    if (!confirm(`Delete "${doc.title}" and remove its RAG index?`)) return;
    await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
    if (previewDoc?.id === doc.id) setPreviewDoc(null);
    await loadDocuments();
  };

  const triggerReplace = (docId: string) => {
    setReplacingId(docId);
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replacingId) return;
    const formData = new FormData();
    formData.append("file", file);
    setUploading(true);
    try {
      const res = await fetch(`/api/documents/${replacingId}`, {
        method: "PUT",
        body: formData,
      });
      if (res.ok) {
        setUploadSuccess(
          `Replaced document with "${file.name}" and re-indexed chunks.`
        );
      } else {
        const data = await res.json();
        setUploadError(data.error || "Failed to replace document.");
      }
      await loadDocuments();
    } finally {
      setUploading(false);
      setReplacingId(null);
      if (replaceInputRef.current) replaceInputRef.current.value = "";
    }
  };

  const filteredDocs = documents.filter((d) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      d.title.toLowerCase().includes(q) ||
      d.subject.toLowerCase().includes(q) ||
      d.fileName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#09245E]">
            Study Materials
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Upload syllabi, notes, or textbooks for RAG retrieval
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-nowrap">
          <button
            type="button"
            onClick={handleReindexEmbeddings}
            disabled={reindexing}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#09245E] shadow-xs transition hover:-translate-y-0.5 hover:bg-slate-50 disabled:opacity-50"
          >
            {reindexing ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#1769F5]" />
            ) : (
              <Database className="h-4 w-4 text-[#1769F5]" />
            )}
            <span>
              {reindexing
                ? "Embedding..."
                : `Sync Vectors (${totalEmbedded}/${totalChunks})`}
            </span>
          </button>
          <Link
            href="/generator"
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-2xl bg-[#1769F5] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#1769F5]/20 transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-700"
          >
            <Wand2 className="h-4 w-4 shrink-0" />
            Configure Question Paper
          </Link>
        </div>
      </div>

      {needsGeminiKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
          <span>
            <strong>Gemini API key required for vector embeddings</strong>
          </span>
          <Link
            href="/settings"
            className="font-semibold text-[#1769F5] hover:underline"
          >
            Configure API Key →
          </Link>
        </div>
      )}

      {/* Upload / Paste Card */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#09245E] text-white">
              <UploadCloud className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-[#09245E]">
              Add Study Material
            </h2>
          </div>

          <div className="flex rounded-full bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setUploadMode("file")}
              className={`rounded-full px-3.5 py-1 transition ${
                uploadMode === "file"
                  ? "bg-white text-[#09245E] shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Upload File
            </button>
            <button
              type="button"
              onClick={() => setUploadMode("text")}
              className={`rounded-full px-3.5 py-1 transition ${
                uploadMode === "text"
                  ? "bg-white text-[#09245E] shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Paste Text
            </button>
          </div>
        </div>

        <form onSubmit={handleUpload} className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* File Dropzone or Textarea */}
          <div className="lg:col-span-5">
            {uploadMode === "file" ? (
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0] || null;
                  handleFilePick(file);
                }}
                className="flex h-full min-h-[172px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-5 text-center transition-all duration-200 hover:border-[#1769F5] hover:bg-blue-50/40"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                />
                <FileText className="h-9 w-9 text-[#1769F5]" />
                {selectedFile ? (
                  <div className="mt-2">
                    <p className="text-sm font-semibold text-[#09245E]">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatBytes(selectedFile.size)} · Click to change
                    </p>
                  </div>
                ) : (
                  <div className="mt-2">
                    <p className="text-sm font-semibold text-[#09245E]">
                      Drop PDF, DOCX, or TXT here
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      or click to browse files
                    </p>
                  </div>
                )}
              </label>
            ) : (
              <div className="flex h-full flex-col">
                <textarea
                  rows={7}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste syllabus units or lecture notes..."
                  className="h-full min-h-[172px] w-full rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 text-xs leading-relaxed text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
                />
              </div>
            )}
          </div>

          {/* Metadata Inputs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Unit 1–3 Lecture Notes"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Subject
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Computer Networks"
                required
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Level (optional)
              </label>
              <input
                type="text"
                value={academicLevel}
                onChange={(e) => setAcademicLevel(e.target.value)}
                placeholder="e.g. B.Tech Sem V"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Units / Topics (optional)
              </label>
              <input
                type="text"
                value={unitTags}
                onChange={(e) => setUnitTags(e.target.value)}
                placeholder="Auto-detected if left blank"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div className="flex items-center justify-end sm:col-span-2">
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#09245E] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1769F5] disabled:opacity-50"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Indexing...
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-4 w-4" />
                    Process &amp; Index
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {uploadError && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            {uploadError}
          </div>
        )}
        {uploadSuccess && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
            {uploadSuccess}
          </div>
        )}
      </section>

      {/* Live RAG Retrieval */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#1769F5]/10 text-[#1769F5]">
              <Sparkles className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-[#09245E]">
              Test RAG Search
            </h2>
          </div>
          {ragModeLabel && (
            <span className="rounded-full bg-[#1769F5]/10 px-3 py-1 text-[11px] font-semibold text-[#1769F5]">
              {ragModeLabel}
            </span>
          )}
        </div>

        <form onSubmit={handleRagSearch} className="mt-4 flex flex-wrap gap-2">
          <input
            type="text"
            value={ragQuery}
            onChange={(e) => setRagQuery(e.target.value)}
            placeholder="Search any concept or topic across uploaded notes..."
            className="min-w-[240px] flex-1 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
          />
          <button
            type="submit"
            disabled={ragSearching || !ragQuery.trim()}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#1769F5] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            {ragSearching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Search
          </button>
        </form>

        {ragResults.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {ragResults.map((res, idx) => (
              <div
                key={res.chunkId}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#09245E]">
                    #{idx + 1} · {res.documentTitle} (#{res.chunkIndex + 1})
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                    <span className="rounded-full bg-[#1769F5]/10 px-2 py-0.5 text-[#1769F5]">
                      {(res.score * 100).toFixed(0)}%
                    </span>
                    {typeof res.vectorScore === "number" && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                        Vec {(res.vectorScore * 100).toFixed(0)}%
                      </span>
                    )}
                  </div>
                </div>
                {res.unitHint && (
                  <p className="mt-1 text-[11px] font-medium text-[#1769F5]">
                    {res.unitHint}
                  </p>
                )}
                <p className="mt-1.5 line-clamp-4 text-xs leading-relaxed text-slate-700">
                  {res.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Hidden Replace Input */}
      <input
        ref={replaceInputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md"
        className="hidden"
        onChange={handleReplaceFile}
      />

      {/* Document Table */}
      <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-6 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#09245E] text-white">
              <BookOpen className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-base font-bold text-[#09245E]">
              Uploaded Documents ({filteredDocs.length})
            </h2>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading study materials...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No study materials found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3">Document</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Chunks</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.map((doc) => (
                  <tr key={doc.id} className="transition-colors hover:bg-blue-50/30">
                    <td className="px-6 py-3.5">
                      <p className="font-semibold text-[#09245E]">{doc.title}</p>
                      <p className="text-xs text-slate-500">
                        {doc.fileName} · {formatBytes(doc.fileSize)}
                      </p>
                      {doc.unitTags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {doc.unitTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                            >
                              {tag}
                            </span>
                          ))}
                          {doc.unitTags.length > 3 && (
                            <span className="text-[10px] text-slate-400">
                              +{doc.unitTags.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-lg bg-[#1769F5]/10 px-2.5 py-0.5 text-xs font-bold text-[#1769F5]">
                        {doc.fileType}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-xs font-medium text-slate-800">{doc.subject}</p>
                      <p className="text-[11px] text-slate-500">{doc.academicLevel}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="font-semibold text-slate-800">
                        {doc.chunkCount} chunks
                      </span>
                      <p
                        className={`text-[11px] ${
                          (doc.embeddedChunkCount || 0) === doc.chunkCount &&
                          doc.chunkCount > 0
                            ? "text-emerald-600 font-medium"
                            : "text-amber-600"
                        }`}
                      >
                        {doc.embeddedChunkCount || 0}/{doc.chunkCount} embedded
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <DocumentStatusBadge status={doc.status} />
                      {doc.errorMessage && (
                        <p className="mt-1 max-w-[180px] text-[11px] text-rose-600">
                          {doc.errorMessage}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePreview(doc)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerReplace(doc.id)}
                          className="rounded-xl border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100"
                          title="Replace document"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          className="rounded-xl border border-slate-200 p-1.5 text-rose-600 transition hover:bg-rose-50"
                          title="Delete document"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Inspect Document Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#09245E]">
                  {previewDoc.title}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewDoc.subject} · {previewDoc.chunkCount} chunks
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {loadingPreview ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Loading RAG chunks...
                </div>
              ) : previewChunks.length === 0 ? (
                <div className="whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 text-xs text-slate-600">
                  {previewDoc.extractedText || "No extracted text available."}
                </div>
              ) : (
                previewChunks.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#09245E]">
                        Chunk #{chunk.chunkIndex + 1}
                        {chunk.unitHint ? ` · ${chunk.unitHint}` : ""}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          chunk.hasEmbedding ? "text-emerald-700" : "text-slate-500"
                        }`}
                      >
                        ~{chunk.tokenCount} tokens ·{" "}
                        {chunk.hasEmbedding ? "Vector Indexed" : "BM25 Indexed"}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                      {chunk.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
