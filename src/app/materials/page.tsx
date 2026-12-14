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
        formData.append("file", selectedFile);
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
      const data = await res.json();

      if (!res.ok) {
        setUploadError(data.error || "Upload failed.");
      } else {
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
    } catch {
      setUploadError("Network error while uploading study material.");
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Study Materials &amp; RAG Vector Library
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload PDF/DOCX files or paste syllabus notes. Passages are chunked,
            embedded with Gemini, and indexed for Hybrid Vector + BM25 retrieval.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-nowrap">
          <button
            type="button"
            onClick={handleReindexEmbeddings}
            disabled={reindexing}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
          >
            {reindexing ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            ) : (
              <Database className="h-4 w-4 text-blue-600" />
            )}
            <span>
              {reindexing
                ? "Embedding..."
                : `Sync Vector Index (${totalEmbedded}/${totalChunks})`}
            </span>
          </button>
          <Link
            href="/generator"
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <Wand2 className="h-4 w-4 shrink-0" />
            Configure Question Paper
          </Link>
        </div>
      </div>

      {needsGeminiKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <span>
            <strong>Gemini API key required for vector embeddings:</strong> Add your
            Gemini API key in Profile &amp; Settings, then click{" "}
            <em>Sync Vector Index</em> to embed your documents.
          </span>
          <Link
            href="/settings"
            className="font-semibold text-blue-700 underline hover:text-blue-800"
          >
            Configure API Key →
          </Link>
        </div>
      )}

      {/* Upload / Paste Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <UploadCloud className="h-5 w-5 text-blue-600" />
            Add Study Material to RAG Index
          </h2>

          <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setUploadMode("file")}
              className={`rounded-md px-3 py-1 transition ${
                uploadMode === "file"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Upload PDF / DOCX
            </button>
            <button
              type="button"
              onClick={() => setUploadMode("text")}
              className={`rounded-md px-3 py-1 transition ${
                uploadMode === "text"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Paste Syllabus / Notes Text
            </button>
          </div>
        </div>

        <form onSubmit={handleUpload} className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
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
                className="flex h-full min-h-[172px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-5 text-center transition hover:border-blue-400 hover:bg-blue-50/40"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                />
                <FileText className="h-9 w-9 text-blue-600" />
                {selectedFile ? (
                  <div className="mt-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatBytes(selectedFile.size)} · Click to change file
                    </p>
                  </div>
                ) : (
                  <div className="mt-2">
                    <p className="text-sm font-semibold text-slate-700">
                      Drop PDF or DOCX here, or click to browse
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Supports text-based PDF, Word (.docx), and TXT/MD files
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
                  placeholder="Paste syllabus units, textbook excerpts, or lecture notes here..."
                  className="h-full min-h-[172px] w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                />
              </div>
            )}
          </div>

          {/* Metadata Inputs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Document Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Unit 1–3 Lecture Notes or Course Syllabus"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Subject / Course
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Computer Networks, Physics"
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Academic Level / Semester
              </label>
              <input
                type="text"
                value={academicLevel}
                onChange={(e) => setAcademicLevel(e.target.value)}
                placeholder="e.g. B.Tech Semester V / Grade 12"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Units / Topics (comma-separated, optional — auto-detected if blank)
              </label>
              <input
                type="text"
                value={unitTags}
                onChange={(e) => setUnitTags(e.target.value)}
                placeholder="e.g. Unit 1: Architecture, Unit 2: Scheduling"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>

            <div className="flex items-center justify-end sm:col-span-2">
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Chunking &amp; Embedding...
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-4 w-4" />
                    Process &amp; Vector Index
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {uploadError && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            {uploadError}
          </div>
        )}
        {uploadSuccess && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
            {uploadSuccess}
          </div>
        )}
      </section>

      {/* Live RAG Retrieval Playground */}
      <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Test RAG Retrieval (Live Vector + BM25 Search)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Query your indexed study materials directly to verify which passages
              and similarity scores the AI retrieves before generating questions.
            </p>
          </div>
          {ragModeLabel && (
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700">
              {ragModeLabel}
            </span>
          )}
        </div>

        <form onSubmit={handleRagSearch} className="mt-4 flex flex-wrap gap-2">
          <input
            type="text"
            value={ragQuery}
            onChange={(e) => setRagQuery(e.target.value)}
            placeholder="Search any concept, definition, formula, or topic across your study materials..."
            className="min-w-[240px] flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden"
          />
          <button
            type="submit"
            disabled={ragSearching || !ragQuery.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {ragSearching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Retrieve Passages
          </button>
        </form>

        {ragResults.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {ragResults.map((res, idx) => (
              <div
                key={res.chunkId}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    #{idx + 1} · {res.documentTitle} (Chunk #{res.chunkIndex + 1})
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                    <span className="rounded bg-indigo-100 px-2 py-0.5 text-indigo-800">
                      Fused {(res.score * 100).toFixed(0)}%
                    </span>
                    {typeof res.vectorScore === "number" && (
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">
                        Vec {(res.vectorScore * 100).toFixed(0)}%
                      </span>
                    )}
                    {typeof res.keywordScore === "number" && (
                      <span className="rounded bg-slate-200 px-2 py-0.5 text-slate-700">
                        BM25 {(res.keywordScore * 100).toFixed(0)}%
                      </span>
                    )}
                  </div>
                </div>
                {res.unitHint && (
                  <p className="mt-1 text-[11px] font-medium text-blue-700">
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
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Uploaded Documents ({filteredDocs.length})
            </h2>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, subject, filename..."
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading study materials...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No matching study materials found. Upload a PDF/DOCX or paste notes above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Document</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Subject &amp; Level</th>
                  <th className="px-4 py-3">RAG Vectors</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{doc.title}</p>
                      <p className="text-xs text-slate-500">
                        {doc.fileName} · {formatBytes(doc.fileSize)}
                      </p>
                      {doc.unitTags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {doc.unitTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                            >
                              {tag}
                            </span>
                          ))}
                          {doc.unitTags.length > 3 && (
                            <span className="text-[10px] text-slate-400">
                              +{doc.unitTags.length - 3} more
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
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
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handlePreview(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          title="Inspect extracted text and RAG chunks"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerReplace(doc.id)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          title="Replace document file"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50"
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
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {previewDoc.title}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewDoc.subject} · {previewDoc.chunkCount} indexed chunks
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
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
                <div className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
                  {previewDoc.extractedText || "No extracted text available."}
                </div>
              ) : (
                previewChunks.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        Chunk #{chunk.chunkIndex + 1}
                        {chunk.unitHint ? ` · ${chunk.unitHint}` : ""}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          chunk.hasEmbedding ? "text-emerald-700" : "text-slate-500"
                        }`}
                      >
                        ~{chunk.tokenCount} tokens ·{" "}
                        {chunk.hasEmbedding
                          ? "Gemini Vector + BM25"
                          : "BM25 Keyword Index"}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                      {chunk.content}
                    </p>
                    {chunk.keywords.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {chunk.keywords.slice(0, 8).map((kw) => (
                          <span
                            key={kw}
                            className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500 ring-1 ring-slate-200"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    )}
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
