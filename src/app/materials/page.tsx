"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from "lucide-react";
import { DocumentStatusBadge } from "@/components/StatusBadges";
import { StudyDocument } from "@/lib/types";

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
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Upload form states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Operating Systems (CS301)");
  const [academicLevel, setAcademicLevel] = useState("B.Tech Semester V");
  const [unitTags, setUnitTags] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    fetch("/api/documents")
      .then((res) => res.json())
      .then((data) => {
        if (active) setDocuments(data.documents || []);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFilePick = (file: File | null) => {
    setUploadError(null);
    setUploadSuccess(null);
    setSelectedFile(file);
    if (file && !title) {
      setTitle(file.name.replace(/\.(pdf|docx|txt|md)$/i, "").replace(/[_-]+/g, " "));
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError("Please choose a PDF, DOCX, or TXT file first.");
      return;
    }

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("title", title.trim() || selectedFile.name);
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
          `"${data.document.title}" processed into ${data.document.chunkCount} RAG chunks.`
        );
        setSelectedFile(null);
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
        setUploadSuccess(`Replaced document with "${file.name}" and re-indexed chunks.`);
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
            Study Materials &amp; Knowledge Library
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload syllabi, textbooks, and lecture notes (PDF / DOCX). Content is
            extracted, chunked, and indexed for RAG question generation.
          </p>
        </div>
        <Link
          href="/generator"
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Wand2 className="h-4 w-4" />
          Configure Question Paper
        </Link>
      </div>

      {/* Upload Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <UploadCloud className="h-5 w-5 text-blue-600" />
          Upload New Study Material
        </h2>

        <form onSubmit={handleUpload} className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* File Dropzone */}
          <div className="lg:col-span-5">
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0] || null;
                handleFilePick(file);
              }}
              className="flex h-full min-h-[168px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-5 text-center transition hover:border-blue-400 hover:bg-blue-50/40"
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
                placeholder="e.g. CS301 Unit 4 File Systems & I/O Notes"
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
                    Extracting &amp; Indexing...
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-4 w-4" />
                    Upload &amp; Process Material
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
            No matching study materials found. Upload a PDF or DOCX above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Document</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Subject &amp; Level</th>
                  <th className="px-4 py-3">RAG Index</th>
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
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {doc.chunkCount} chunks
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
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600 whitespace-pre-wrap">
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
                      <span className="text-[11px] text-slate-500">
                        ~{chunk.tokenCount} tokens ·{" "}
                        {chunk.hasEmbedding ? "Vector + BM25" : "BM25 Keyword Index"}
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
