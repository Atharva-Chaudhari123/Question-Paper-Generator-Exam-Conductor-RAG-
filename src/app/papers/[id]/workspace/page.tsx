"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { DifficultyBadge, PaperStatusBadge } from "@/components/StatusBadges";
import {
  BloomLevel,
  ChatMessageRecord,
  DifficultyLevel,
  QuestionItem,
  QuestionPaperContent,
  QuestionPaperRecord,
} from "@/lib/types";

const DIFFICULTIES: DifficultyLevel[] = ["Easy", "Medium", "Hard"];
const BLOOMS: BloomLevel[] = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
  "Evaluate",
  "Create",
];

function renumberSections(sections: QuestionPaperContent["sections"]) {
  let num = 1;
  return sections.map((sec) => ({
    ...sec,
    questions: sec.questions.map((q) => ({ ...q, questionNumber: num++ })),
  }));
}

export default function WorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [record, setRecord] = useState<QuestionPaperRecord | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [aiMode, setAiMode] = useState("local-rag-fallback");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Chat state
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);

  // Canvas editing states
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<QuestionItem | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);
  const [editingHeader, setEditingHeader] = useState(false);

  useEffect(() => {
    fetch(`/api/papers/${id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.paper) setRecord(data.paper);
        if (data.messages) setMessages(data.messages);
        if (data.aiMode) setAiMode(data.aiMode);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  const persistPaper = async (nextPaper: QuestionPaperContent) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/papers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paper: nextPaper }),
      });
      const data = await res.json();
      if (data.paper) setRecord(data.paper);
    } finally {
      setSaving(false);
    }
  };

  const handleChatSend = async (promptText?: string) => {
    const text = (promptText ?? chatInput).trim();
    if (!text || chatSending) return;
    setChatSending(true);
    if (!promptText) setChatInput("");

    try {
      const res = await fetch(`/api/papers/${id}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      if (data.paper) setRecord(data.paper);
      if (data.userMessage && data.assistantMessage) {
        setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      }
    } finally {
      setChatSending(false);
    }
  };

  const handleRegenerate = async (questionId: string, instruction?: string) => {
    setRegeneratingId(questionId);
    try {
      const res = await fetch(`/api/papers/${id}/regenerate-question`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId, instruction }),
      });
      const data = await res.json();
      if (data.paper) {
        setRecord(data.paper);
      }
      // Refresh chat messages
      const refreshed = await fetch(`/api/papers/${id}`).then((r) => r.json());
      if (refreshed.messages) setMessages(refreshed.messages);
    } finally {
      setRegeneratingId(null);
    }
  };

  const startEdit = (q: QuestionItem) => {
    setEditingQuestionId(q.id);
    setEditDraft(JSON.parse(JSON.stringify(q)));
  };

  const saveEdit = async () => {
    if (!record || !editDraft) return;
    const nextPaper: QuestionPaperContent = {
      ...record.paper,
      sections: record.paper.sections.map((sec) => ({
        ...sec,
        questions: sec.questions.map((q) =>
          q.id === editDraft.id ? { ...editDraft, needsReview: false } : q
        ),
      })),
    };
    setEditingQuestionId(null);
    setEditDraft(null);
    await persistPaper(nextPaper);
  };

  const toggleQuestionApprove = async (questionId: string) => {
    if (!record) return;
    const nextPaper: QuestionPaperContent = {
      ...record.paper,
      sections: record.paper.sections.map((sec) => ({
        ...sec,
        questions: sec.questions.map((q) =>
          q.id === questionId
            ? { ...q, approved: !q.approved, needsReview: false }
            : q
        ),
      })),
    };
    await persistPaper(nextPaper);
  };

  const moveQuestion = async (
    sectionIdx: number,
    qIdx: number,
    direction: -1 | 1
  ) => {
    if (!record) return;
    const sections = JSON.parse(
      JSON.stringify(record.paper.sections)
    ) as QuestionPaperContent["sections"];
    const qs = sections[sectionIdx].questions;
    const targetIdx = qIdx + direction;
    if (targetIdx < 0 || targetIdx >= qs.length) return;
    [qs[qIdx], qs[targetIdx]] = [qs[targetIdx], qs[qIdx]];
    const nextPaper: QuestionPaperContent = {
      ...record.paper,
      sections: renumberSections(sections),
    };
    await persistPaper(nextPaper);
  };

  const deleteQuestion = async (sectionIdx: number, questionId: string) => {
    if (!record) return;
    const sections = record.paper.sections.map((sec, idx) =>
      idx === sectionIdx
        ? { ...sec, questions: sec.questions.filter((q) => q.id !== questionId) }
        : sec
    );
    await persistPaper({
      ...record.paper,
      sections: renumberSections(sections),
    });
  };

  const addBlankQuestion = async (sectionIdx: number) => {
    if (!record) return;
    const sec = record.paper.sections[sectionIdx];
    const newQ: QuestionItem = {
      id: `q-manual-${crypto.randomUUID().slice(0, 8)}`,
      questionNumber: 1,
      text: `New ${sec.questionType} question on ${record.subject}. Click Edit to customize.`,
      type: sec.questionType,
      marks: sec.marksPerQuestion,
      difficulty: "Medium",
      bloomLevel: "Understand",
      unitOrTopic: record.config.units[0] || record.subject,
      options:
        sec.questionType === "MCQ"
          ? ["Option A", "Option B", "Option C", "Option D"]
          : undefined,
      correctAnswer: sec.questionType === "MCQ" ? "Option A" : undefined,
      markingGuidance: "Award marks for accurate explanation.",
      sourceRefs: [],
      approved: false,
      needsReview: true,
      reviewNote: "Manually added — customize text.",
    };
    const sections = record.paper.sections.map((s, idx) =>
      idx === sectionIdx ? { ...s, questions: [...s.questions, newQ] } : s
    );
    await persistPaper({
      ...record.paper,
      sections: renumberSections(sections),
    });
    startEdit(newQ);
  };

  if (loading) {
    return (
      <div className="flex h-[70vh] items-center justify-center text-sm text-slate-500">
        Loading AI Generation Workspace...
      </div>
    );
  }

  if (!record) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-base font-semibold text-slate-800">
          Question paper not found.
        </p>
        <Link
          href="/papers"
          className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to My Question Papers
        </Link>
      </div>
    );
  }

  const { paper, validation } = record;

  return (
    <div className="flex h-[calc(100vh-0px)] flex-col lg:h-screen">
      {/* Top Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-bold text-slate-900">
                {record.title}
              </h1>
              <PaperStatusBadge status={record.status} />
            </div>
            <p className="text-xs text-slate-500">
              {paper.header.subject} · {paper.header.setLabel} ·{" "}
              {paper.header.durationMinutes} mins
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Live Validation Summary Pill */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              validation.blockingErrors.length > 0
                ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                : validation.warnings.length > 0
                  ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                  : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
            }`}
          >
            {validation.blockingErrors.length > 0 ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>
              {validation.computedTotalMarks}/{validation.configuredTotalMarks} Marks ·{" "}
              {validation.blockingErrors.length} Errors ·{" "}
              {validation.warnings.length} Warnings
            </span>
          </div>

          {saving && (
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
            </span>
          )}

          <Link
            href={`/papers/${id}/review`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
          >
            Review &amp; Validate
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Split Screen Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* LEFT PANEL — AI Chat Co-Author */}
        <aside className="flex min-h-[360px] flex-col border-b border-slate-200 bg-slate-50/70 lg:col-span-4 lg:min-h-0 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  AI Co-Author (RAG)
                </p>
                <p className="text-[11px] text-slate-500">
                  {aiMode === "gemini"
                    ? "Gemini 2.5 Flash Connected"
                    : "Local RAG Command Mode"}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
              Live Sync
            </span>
          </div>

          {/* Chat Feed */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                    msg.role === "user"
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.appliedSummary && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      <Check className="h-3 w-3" />
                      {msg.appliedSummary}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {chatSending && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                Updating question paper canvas...
              </div>
            )}
          </div>

          {/* Quick Instruction Chips + Input */}
          <div className="border-t border-slate-200 bg-white p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {[
                "Make Q2 harder",
                "Make paper more challenging",
                "Add a Short Answer question",
                "Replace Q5 with Unit 4",
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleChatSend(chip)}
                  disabled={chatSending}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                >
                  {chip}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleChatSend();
              }}
              className="flex items-end gap-2"
            >
              <textarea
                rows={2}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleChatSend();
                  }
                }}
                placeholder="Ask AI to edit, regenerate, add, or adjust difficulty (e.g., 'Make Q3 Bloom Analyze level')..."
                className="flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition hover:bg-blue-700 disabled:opacity-40"
                title="Send instruction"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </aside>

        {/* RIGHT PANEL — Editable Question Paper Canvas */}
        <section className="min-h-0 overflow-y-auto bg-slate-100/80 p-4 sm:p-6 lg:col-span-8">
          <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            {/* Academic Header Sheet */}
            <div className="border-b-2 border-slate-900 pb-4 text-center">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setEditingHeader(!editingHeader)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100"
                >
                  <Edit3 className="h-3 w-3" />
                  {editingHeader ? "Done" : "Edit Header"}
                </button>
              </div>

              {editingHeader ? (
                <div className="mt-2 grid grid-cols-1 gap-2 text-left sm:grid-cols-2">
                  <input
                    type="text"
                    value={paper.header.institutionName}
                    onChange={(e) =>
                      setRecord({
                        ...record,
                        paper: {
                          ...paper,
                          header: {
                            ...paper.header,
                            institutionName: e.target.value,
                          },
                        },
                      })
                    }
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                    placeholder="Institution Name"
                  />
                  <input
                    type="text"
                    value={paper.header.examName}
                    onChange={(e) =>
                      setRecord({
                        ...record,
                        paper: {
                          ...paper,
                          header: { ...paper.header, examName: e.target.value },
                        },
                      })
                    }
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                    placeholder="Examination Name"
                  />
                  <input
                    type="text"
                    value={paper.header.subject}
                    onChange={(e) =>
                      setRecord({
                        ...record,
                        paper: {
                          ...paper,
                          header: { ...paper.header, subject: e.target.value },
                        },
                      })
                    }
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                    placeholder="Subject"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={paper.header.setLabel}
                      onChange={(e) =>
                        setRecord({
                          ...record,
                          paper: {
                            ...paper,
                            header: { ...paper.header, setLabel: e.target.value },
                          },
                        })
                      }
                      className="w-24 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                      placeholder="Set"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setEditingHeader(false);
                        persistPaper(record.paper);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Save className="h-3 w-3" /> Save
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-sm font-bold uppercase tracking-wider text-slate-900">
                    {paper.header.institutionName}
                  </p>
                  <p className="mt-0.5 text-base font-bold text-slate-800">
                    {paper.header.examName}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-blue-700">
                    {paper.header.subject}
                    {paper.header.academicTerm
                      ? ` · ${paper.header.academicTerm}`
                      : ""}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs font-semibold text-slate-700">
                    <span>Paper Set: {paper.header.setLabel}</span>
                    <span>Time Allowed: {paper.header.durationMinutes} Minutes</span>
                    <span>Maximum Marks: {paper.header.totalMarks}</span>
                  </div>
                </>
              )}
            </div>

            {/* General Instructions */}
            <div className="mt-4 rounded-xl bg-slate-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                General Instructions
              </p>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs text-slate-600">
                {paper.generalInstructions.map((inst, idx) => (
                  <li key={idx}>{inst}</li>
                ))}
              </ol>
            </div>

            {/* Sections & Questions */}
            <div className="mt-6 space-y-7">
              {paper.sections.map((section, sIdx) => {
                const secMarks = section.questions.reduce(
                  (sum, q) => sum + (Number(q.marks) || 0),
                  0
                );
                return (
                  <div key={section.id} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-100 px-4 py-2.5">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          {section.title}
                        </h2>
                        <p className="text-xs text-slate-600">
                          {section.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-white px-2.5 py-1 text-xs font-bold text-slate-800 ring-1 ring-slate-200">
                          {secMarks} Marks
                        </span>
                        <button
                          type="button"
                          onClick={() => addBlankQuestion(sIdx)}
                          className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add
                        </button>
                      </div>
                    </div>

                    {section.questions.map((q, qIdx) => {
                      const isEditing = editingQuestionId === q.id && editDraft;
                      const isRegen = regeneratingId === q.id;
                      const showSource = expandedSourceId === q.id;

                      return (
                        <div
                          key={q.id}
                          className={`rounded-xl border p-4 transition ${
                            q.approved
                              ? "border-emerald-200 bg-emerald-50/20"
                              : q.needsReview
                                ? "border-amber-300 bg-amber-50/30"
                                : "border-slate-200 bg-white"
                          }`}
                        >
                          {isEditing ? (
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-blue-700">
                                  Editing Q{q.questionNumber}
                                </span>
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingQuestionId(null);
                                      setEditDraft(null);
                                    }}
                                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={saveEdit}
                                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white"
                                  >
                                    <Save className="h-3.5 w-3.5" /> Save Question
                                  </button>
                                </div>
                              </div>

                              <textarea
                                rows={3}
                                value={editDraft.text}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, text: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 p-2.5 text-sm text-slate-900"
                              />

                              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600">
                                    Marks
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    value={editDraft.marks}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        marks: Math.max(1, Number(e.target.value)),
                                      })
                                    }
                                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600">
                                    Difficulty
                                  </label>
                                  <select
                                    value={editDraft.difficulty}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        difficulty: e.target.value as DifficultyLevel,
                                      })
                                    }
                                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                                  >
                                    {DIFFICULTIES.map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600">
                                    Bloom&apos;s Level
                                  </label>
                                  <select
                                    value={editDraft.bloomLevel}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        bloomLevel: e.target.value as BloomLevel,
                                      })
                                    }
                                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                                  >
                                    {BLOOMS.map((b) => (
                                      <option key={b} value={b}>
                                        {b}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600">
                                    Unit / Topic
                                  </label>
                                  <input
                                    type="text"
                                    value={editDraft.unitOrTopic}
                                    onChange={(e) =>
                                      setEditDraft({
                                        ...editDraft,
                                        unitOrTopic: e.target.value,
                                      })
                                    }
                                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                                  />
                                </div>
                              </div>

                              {editDraft.type === "MCQ" && (
                                <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                                  <p className="text-[11px] font-semibold text-slate-700">
                                    MCQ Options &amp; Correct Answer
                                  </p>
                                  {(editDraft.options || []).map((opt, optIdx) => (
                                    <div key={optIdx} className="flex items-center gap-2">
                                      <input
                                        type="radio"
                                        name={`correct-${editDraft.id}`}
                                        checked={editDraft.correctAnswer === opt}
                                        onChange={() =>
                                          setEditDraft({
                                            ...editDraft,
                                            correctAnswer: opt,
                                          })
                                        }
                                      />
                                      <input
                                        type="text"
                                        value={opt}
                                        onChange={(e) => {
                                          const nextOpts = [...(editDraft.options || [])];
                                          const wasCorrect =
                                            editDraft.correctAnswer === nextOpts[optIdx];
                                          nextOpts[optIdx] = e.target.value;
                                          setEditDraft({
                                            ...editDraft,
                                            options: nextOpts,
                                            correctAnswer: wasCorrect
                                              ? e.target.value
                                              : editDraft.correctAnswer,
                                          });
                                        }}
                                        className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600">
                                  Marking Guidance / Answer Key Notes
                                </label>
                                <input
                                  type="text"
                                  value={editDraft.markingGuidance || ""}
                                  onChange={(e) =>
                                    setEditDraft({
                                      ...editDraft,
                                      markingGuidance: e.target.value,
                                    })
                                  }
                                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                          ) : (
                            <div>
                              {/* Question Header Row */}
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-2.5">
                                  <span className="mt-0.5 text-sm font-bold text-slate-900">
                                    Q{q.questionNumber}.
                                  </span>
                                  <p className="text-sm leading-relaxed text-slate-900">
                                    {q.text}
                                  </p>
                                </div>
                                <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-800">
                                  [{q.marks} {q.marks === 1 ? "Mark" : "Marks"}]
                                </span>
                              </div>

                              {/* MCQ Options */}
                              {q.type === "MCQ" && q.options && q.options.length > 0 && (
                                <div className="mt-2.5 grid grid-cols-1 gap-1.5 pl-7 sm:grid-cols-2">
                                  {q.options.map((opt, oIdx) => {
                                    const isCorrect = q.correctAnswer === opt;
                                    return (
                                      <div
                                        key={oIdx}
                                        className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                                          isCorrect
                                            ? "border-emerald-300 bg-emerald-50 font-medium text-emerald-900"
                                            : "border-slate-200 bg-slate-50/70 text-slate-700"
                                        }`}
                                      >
                                        ({String.fromCharCode(97 + oIdx)}) {opt}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Metadata + Actions Bar */}
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 pl-7">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <DifficultyBadge level={q.difficulty} />
                                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                                    {q.bloomLevel}
                                  </span>
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                    {q.unitOrTopic}
                                  </span>
                                  {q.sourceRefs.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedSourceId(showSource ? null : q.id)
                                      }
                                      className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                                    >
                                      <BookOpen className="h-3 w-3" />
                                      RAG Source
                                      {showSource ? (
                                        <ChevronUp className="h-3 w-3" />
                                      ) : (
                                        <ChevronDown className="h-3 w-3" />
                                      )}
                                    </button>
                                  )}
                                  {q.needsReview && (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                      <Sparkles className="h-3 w-3" />
                                      {q.reviewNote || "Needs Review"}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => toggleQuestionApprove(q.id)}
                                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                                      q.approved
                                        ? "bg-emerald-600 text-white"
                                        : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                    }`}
                                    title="Mark question approved by teacher"
                                  >
                                    <Check className="h-3 w-3" />
                                    {q.approved ? "Approved" : "Approve"}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => startEdit(q)}
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                    title="Edit question"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleRegenerate(q.id)}
                                    disabled={isRegen}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                    title="Regenerate this question with RAG"
                                  >
                                    <RefreshCw
                                      className={`h-3 w-3 ${
                                        isRegen ? "animate-spin text-blue-600" : ""
                                      }`}
                                    />
                                    Regen
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => moveQuestion(sIdx, qIdx, -1)}
                                    disabled={qIdx === 0}
                                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                                    title="Move up"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveQuestion(sIdx, qIdx, 1)}
                                    disabled={qIdx === section.questions.length - 1}
                                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                                    title="Move down"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => deleteQuestion(sIdx, q.id)}
                                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                    title="Delete question"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Expanded RAG Source Excerpt */}
                              {showSource && q.sourceRefs.length > 0 && (
                                <div className="mt-2.5 ml-7 rounded-lg border border-blue-100 bg-blue-50/50 p-3 text-xs text-slate-700">
                                  {q.sourceRefs.map((src, idx) => (
                                    <div key={idx}>
                                      <p className="font-semibold text-blue-900">
                                        {src.documentTitle} (Chunk #{src.chunkIndex + 1})
                                      </p>
                                      <p className="mt-1 italic text-slate-600">
                                        &ldquo;{src.excerpt}&rdquo;
                                      </p>
                                    </div>
                                  ))}
                                  {q.markingGuidance && (
                                    <p className="mt-2 border-t border-blue-100 pt-1.5 text-[11px] text-slate-600">
                                      <strong>Marking Guidance:</strong>{" "}
                                      {q.markingGuidance}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
