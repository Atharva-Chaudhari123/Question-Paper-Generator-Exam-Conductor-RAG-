"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Bot,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { DifficultyBadge } from "@/components/StatusBadges";
import {
  BloomLevel,
  ChatMessageRecord,
  DifficultyLevel,
  QuestionItem,
  QuestionPaperContent,
  QuestionPaperRecord,
} from "@/lib/types";

interface FlowStepWorkspaceProps {
  paperRecord: QuestionPaperRecord;
  onPaperUpdated: (updated: QuestionPaperRecord) => void;
  onBackToBlueprint: () => void;
  onNextToReview: () => void;
}

function renumberSections(sections: QuestionPaperContent["sections"]) {
  let num = 1;
  return sections.map((sec) => ({
    ...sec,
    questions: sec.questions.map((q) => ({ ...q, questionNumber: num++ })),
  }));
}

function findChangedQuestionIds(
  prevPaper: QuestionPaperContent,
  nextPaper: QuestionPaperContent
): string[] {
  const prevById = new Map<string, QuestionItem>();
  const prevByNum = new Map<number, QuestionItem>();
  for (const sec of prevPaper.sections) {
    for (const q of sec.questions) {
      prevById.set(q.id, q);
      prevByNum.set(q.questionNumber, q);
    }
  }

  const changed: string[] = [];
  for (const sec of nextPaper.sections) {
    for (const q of sec.questions) {
      const old = prevById.get(q.id) || prevByNum.get(q.questionNumber);
      if (!old) {
        changed.push(q.id);
        continue;
      }
      const isModified =
        old.text !== q.text ||
        old.marks !== q.marks ||
        old.difficulty !== q.difficulty ||
        old.bloomLevel !== q.bloomLevel ||
        old.unitOrTopic !== q.unitOrTopic ||
        old.correctAnswer !== q.correctAnswer ||
        old.markingGuidance !== q.markingGuidance ||
        JSON.stringify(old.options || []) !== JSON.stringify(q.options || []);
      if (isModified) {
        changed.push(q.id);
      }
    }
  }
  return changed;
}

const BLOOM_OPTIONS: BloomLevel[] = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
  "Evaluate",
  "Create",
];

const DIFF_OPTIONS: DifficultyLevel[] = ["Easy", "Medium", "Hard"];

export function FlowStepWorkspace({
  paperRecord,
  onPaperUpdated,
  onBackToBlueprint,
  onNextToReview,
}: FlowStepWorkspaceProps) {
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [aiMode, setAiMode] = useState<string>("local-rag-fallback");
  const [leftTab, setLeftTab] = useState<"chat" | "rag">("chat");
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAnswerKey, setShowAnswerKey] = useState(false);

  // Canvas editing state
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<QuestionItem | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [regenPromptTarget, setRegenPromptTarget] = useState<string | null>(null);
  const [regenInstruction, setRegenInstruction] = useState("");
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const highlightQuestions = (ids: string[]) => {
    if (ids.length === 0) return;
    setHighlightedIds(ids);
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    requestAnimationFrame(() => {
      const el = document.getElementById(`flow-q-${ids[0]}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedIds([]);
    }, 15000);
  };

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/papers/${paperRecord.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.paper) onPaperUpdated(data.paper);
        if (data.messages) setMessages(data.messages);
        if (data.aiMode) setAiMode(data.aiMode);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paperRecord.id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const persistPaper = async (nextPaper: QuestionPaperContent) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/papers/${paperRecord.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paper: nextPaper }),
      });
      const data = await res.json();
      if (data.paper) onPaperUpdated(data.paper);
    } finally {
      setSaving(false);
    }
  };

  const handleChatSend = async (promptText?: string) => {
    const text = (promptText ?? chatInput).trim();
    if (!text || chatSending) return;
    setChatSending(true);
    if (!promptText) setChatInput("");
    const previousPaper = paperRecord.paper;

    try {
      const res = await fetch(`/api/papers/${paperRecord.id}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      if (data.paper) {
        onPaperUpdated(data.paper);
        const changedIds = findChangedQuestionIds(
          previousPaper,
          data.paper.paper
        );
        highlightQuestions(changedIds);
      }
      if (data.userMessage && data.assistantMessage) {
        setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      }
    } finally {
      setChatSending(false);
    }
  };

  const handleRegenerate = async (questionId: string, instruction?: string) => {
    setRegeneratingId(questionId);
    setRegenPromptTarget(null);
    setRegenInstruction("");
    const previousPaper = paperRecord.paper;
    try {
      const res = await fetch(`/api/papers/${paperRecord.id}/regenerate-question`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId, instruction }),
      });
      const data = await res.json();
      if (data.paper) {
        onPaperUpdated(data.paper);
        const changedIds = findChangedQuestionIds(
          previousPaper,
          data.paper.paper
        );
        highlightQuestions(changedIds.length > 0 ? changedIds : [questionId]);
      }
      const refreshed = await fetch(`/api/papers/${paperRecord.id}`).then((r) =>
        r.ok ? r.json() : null
      );
      if (refreshed?.messages) setMessages(refreshed.messages);
    } finally {
      setRegeneratingId(null);
    }
  };

  const startEdit = (q: QuestionItem) => {
    setEditingQuestionId(q.id);
    setEditDraft(JSON.parse(JSON.stringify(q)));
  };

  const saveEdit = async () => {
    if (!editDraft) return;
    const editedId = editDraft.id;
    const nextPaper: QuestionPaperContent = {
      ...paperRecord.paper,
      sections: paperRecord.paper.sections.map((sec) => ({
        ...sec,
        questions: sec.questions.map((q) =>
          q.id === editedId ? { ...editDraft, needsReview: false } : q
        ),
      })),
    };
    setEditingQuestionId(null);
    setEditDraft(null);
    await persistPaper(nextPaper);
    highlightQuestions([editedId]);
  };

  const moveQuestion = async (
    sectionIdx: number,
    qIdx: number,
    direction: -1 | 1
  ) => {
    const sections = JSON.parse(
      JSON.stringify(paperRecord.paper.sections)
    ) as QuestionPaperContent["sections"];
    const qs = sections[sectionIdx].questions;
    const targetIdx = qIdx + direction;
    if (targetIdx < 0 || targetIdx >= qs.length) return;
    [qs[qIdx], qs[targetIdx]] = [qs[targetIdx], qs[qIdx]];
    await persistPaper({
      ...paperRecord.paper,
      sections: renumberSections(sections),
    });
  };

  const deleteQuestion = async (sectionIdx: number, questionId: string) => {
    const sections = paperRecord.paper.sections.map((sec, idx) =>
      idx === sectionIdx
        ? { ...sec, questions: sec.questions.filter((q) => q.id !== questionId) }
        : sec
    );
    await persistPaper({
      ...paperRecord.paper,
      sections: renumberSections(sections),
    });
  };

  const addBlankQuestion = async (sectionIdx: number) => {
    const sec = paperRecord.paper.sections[sectionIdx];
    const newQ: QuestionItem = {
      id: `q-manual-${crypto.randomUUID().slice(0, 8)}`,
      questionNumber: 1,
      text: `New ${sec.questionType} question on ${paperRecord.subject}. Click Edit to customize.`,
      type: sec.questionType,
      marks: sec.marksPerQuestion,
      difficulty: "Medium",
      bloomLevel: "Understand",
      unitOrTopic: paperRecord.config.units[0] || paperRecord.subject,
      options:
        sec.questionType === "MCQ"
          ? ["Option A", "Option B", "Option C", "Option D"]
          : undefined,
      correctAnswer: sec.questionType === "MCQ" ? "Option A" : undefined,
      markingGuidance: "Award marks for accurate explanation.",
      sourceRefs: [],
      approved: false,
      needsReview: true,
    };
    const sections = paperRecord.paper.sections.map((s, idx) =>
      idx === sectionIdx ? { ...s, questions: [...s.questions, newQ] } : s
    );
    await persistPaper({
      ...paperRecord.paper,
      sections: renumberSections(sections),
    });
    startEdit(newQ);
  };

  const { paper, validation } = paperRecord;
  const ragPassages = paper.generationMeta?.retrievedPassages || [];

  return (
    <div className="mx-auto flex h-[79vh] w-full max-w-7xl flex-col overflow-hidden rounded-3xl border border-white/20 bg-white text-slate-900 shadow-2xl animate-in fade-in zoom-in-95 duration-300">
      {/* Pop-up Top Header (NO Approve button here) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToBlueprint}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Blueprint
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-[#09245E]">
              Step 3 · AI Authoring Studio — {paperRecord.title}
            </h2>
            <p className="text-[11px] text-slate-500">
              {paperRecord.subject} · {validation.computedTotalMarks}/
              {paperRecord.totalMarks} Marks · {validation.computedQuestionCount} Questions ·{" "}
              <span className="font-semibold text-[#1769F5]">
                {aiMode === "gemini" ? "Gemini RAG Active" : "Local RAG Synthesizer"}
              </span>
              {saving && " · Saving..."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAnswerKey((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {showAnswerKey ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            {showAnswerKey ? "Hide Key" : "Answer Key"}
          </button>

          <button
            type="button"
            onClick={onNextToReview}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1769F5] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            Next: Review &amp; Approve <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Pop-up Split Body: Left AI Chat Agent | Right Question Paper Canvas */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* LEFT PANEL: AI CHAT AGENT */}
        <div className="flex min-h-0 flex-col border-b border-slate-200 bg-slate-50/50 lg:col-span-5 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setLeftTab("chat")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  leftTab === "chat"
                    ? "bg-white text-[#09245E] shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Bot className="h-3.5 w-3.5 text-[#1769F5]" /> AI Chat
              </button>
              <button
                type="button"
                onClick={() => setLeftTab("rag")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  leftTab === "rag"
                    ? "bg-white text-[#09245E] shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 text-[#1769F5]" /> RAG Context (
                {ragPassages.length})
              </button>
            </div>

            <span className="text-[11px] font-medium text-slate-400">
              Ask AI to edit paper
            </span>
          </div>

          {leftTab === "chat" ? (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.length === 0 && (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
                    Ask me anything to refine your paper — e.g., change question
                    difficulty, swap a topic, add numericals, or rewrite an MCQ.
                  </div>
                )}

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${
                      m.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        m.role === "user"
                          ? "bg-[#1769F5] text-white"
                          : "border border-slate-200 bg-white text-slate-800 shadow-2xs"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      {m.appliedSummary && (
                        <p className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <Sparkles className="h-2.5 w-2.5" /> {m.appliedSummary}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
                {chatSending && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1769F5]" />
                    Updating paper with AI...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="border-t border-slate-200 bg-white p-3">
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {[
                    "Make Section B slightly harder",
                    "Add a numerical problem",
                    "Ensure balanced topic coverage",
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleChatSend(chip)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-medium text-slate-600 hover:border-[#1769F5]/40 hover:bg-blue-50 hover:text-[#1769F5]"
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
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask AI to tweak difficulty, swap Q2, add topics..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#1769F5] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={chatSending || !chatInput.trim()}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#09245E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0d3380] disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {ragPassages.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No retrieved passages recorded for this paper.
                </p>
              ) : (
                ragPassages.map((p, idx) => (
                  <div
                    key={`${p.chunkId}-${idx}`}
                    className="rounded-xl border border-slate-200 bg-white p-3 text-xs"
                  >
                    <div className="mb-1 flex items-center justify-between font-semibold text-[#09245E]">
                      <span className="truncate">{p.documentTitle}</span>
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-[#1769F5]">
                        #{p.chunkIndex + 1}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600">
                      {p.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* RIGHT PANEL: LIVE QUESTION PAPER CANVAS */}
        <div className="min-h-0 overflow-y-auto bg-slate-100/70 p-4 sm:p-6 lg:col-span-7">
          <div className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            {/* Institutional Paper Header */}
            <div className="border-b border-slate-200 pb-4 text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-[#09245E]">
                {paper.header.institutionName}
              </p>
              {paper.header.department && (
                <p className="text-[11px] font-medium text-slate-600">
                  {paper.header.department}
                </p>
              )}
              <h3 className="mt-1 text-base font-bold text-slate-900">
                {paper.header.examName}
              </h3>
              <p className="text-xs font-semibold text-[#1769F5]">
                {paper.header.subject}
                {paper.header.subjectCode ? ` (${paper.header.subjectCode})` : ""}
              </p>
              <div className="mt-2.5 flex flex-wrap justify-center gap-4 text-[11px] text-slate-600">
                <span>Max Marks: {paper.header.totalMarks}</span>
                <span>Duration: {paper.header.durationMinutes} mins</span>
                <span>Set: {paper.header.setLabel}</span>
              </div>
            </div>

            {/* Sections */}
            {paper.sections.map((sec, sIdx) => (
              <div key={sec.id} className="space-y-3">
                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2 border border-slate-200/80">
                  <div>
                    <h4 className="text-xs font-bold text-[#09245E]">
                      {sec.title}
                    </h4>
                    <p className="text-[11px] text-slate-500">{sec.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addBlankQuestion(sIdx)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1769F5] ring-1 ring-slate-200 hover:bg-blue-50"
                  >
                    <Plus className="h-3 w-3" /> Add Q
                  </button>
                </div>

                {sec.questions.map((q, qIdx) => {
                  const isHighlighted = highlightedIds.includes(q.id);
                  return (
                  <div
                    id={`flow-q-${q.id}`}
                    key={q.id}
                    className={`rounded-xl border p-4 transition-all duration-300 ${
                      isHighlighted
                        ? "border-[#1769F5] bg-blue-50/75 ring-2 ring-[#1769F5]/50 shadow-sm"
                        : "border-slate-200 hover:border-blue-200"
                    }`}
                  >
                    {editingQuestionId === q.id && editDraft ? (
                      <div className="space-y-3">
                        <textarea
                          rows={3}
                          value={editDraft.text}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, text: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <select
                            value={editDraft.difficulty}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                difficulty: e.target.value as DifficultyLevel,
                              })
                            }
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                          >
                            {DIFF_OPTIONS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editDraft.bloomLevel}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                bloomLevel: e.target.value as BloomLevel,
                              })
                            }
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                          >
                            {BLOOM_OPTIONS.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={1}
                            value={editDraft.marks}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                marks: Number(e.target.value) || 1,
                              })
                            }
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuestionId(null);
                              setEditDraft(null);
                            }}
                            className="rounded-lg px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={saveEdit}
                            className="rounded-lg bg-[#1769F5] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {isHighlighted && (
                          <div className="mb-2 flex items-center justify-between">
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#1769F5] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-2xs">
                              <Sparkles className="h-2.5 w-2.5" /> Updated
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setHighlightedIds((prev) =>
                                  prev.filter((hid) => hid !== q.id)
                                )
                              }
                              className="text-[10px] font-medium text-[#1769F5] hover:underline"
                            >
                              Dismiss highlight
                            </button>
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-xs font-medium leading-relaxed text-slate-900">
                            <span className="mr-1.5 font-bold text-[#09245E]">
                              Q{q.questionNumber}.
                            </span>
                            {q.text}
                          </p>
                          <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                            [{q.marks}m]
                          </span>
                        </div>

                        {q.options && q.options.length > 0 && (
                          <div className="mt-2 grid grid-cols-1 gap-1 pl-4 text-[11px] text-slate-700 sm:grid-cols-2">
                            {q.options.map((opt, oIdx) => (
                              <div
                                key={oIdx}
                                className={
                                  showAnswerKey && opt === q.correctAnswer
                                    ? "font-semibold text-emerald-700"
                                    : ""
                                }
                              >
                                ({String.fromCharCode(97 + oIdx)}) {opt}
                              </div>
                            ))}
                          </div>
                        )}

                        {showAnswerKey && (q.correctAnswer || q.markingGuidance) && (
                          <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-[11px] text-emerald-900">
                            {q.correctAnswer && (
                              <p>
                                <strong>Ans:</strong> {q.correctAnswer}
                              </p>
                            )}
                            {q.markingGuidance && (
                              <p>
                                <strong>Marking:</strong> {q.markingGuidance}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Metadata & Action Toolbar (NO Approve button here) */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <DifficultyBadge level={q.difficulty} />
                            <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                              {q.bloomLevel}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                              {q.unitOrTopic}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveQuestion(sIdx, qIdx, -1)}
                              disabled={qIdx === 0}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                              title="Move Up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveQuestion(sIdx, qIdx, 1)}
                              disabled={qIdx === sec.questions.length - 1}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                              title="Move Down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(q)}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              disabled={regeneratingId === q.id}
                              onClick={() =>
                                setRegenPromptTarget(
                                  regenPromptTarget === q.id ? null : q.id
                                )
                              }
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#1769F5] hover:bg-blue-50"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${
                                  regeneratingId === q.id ? "animate-spin" : ""
                                }`}
                              />
                              Regen
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteQuestion(sIdx, q.id)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {regenPromptTarget === q.id && (
                          <div className="mt-2 flex gap-2 rounded-lg bg-blue-50/70 p-2">
                            <input
                              type="text"
                              value={regenInstruction}
                              onChange={(e) => setRegenInstruction(e.target.value)}
                              placeholder="Optional instruction (e.g., make it harder, focus on TCP)"
                              className="flex-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleRegenerate(
                                  q.id,
                                  regenInstruction.trim() || undefined
                                )
                              }
                              className="rounded-lg bg-[#1769F5] px-3 py-1 text-xs font-semibold text-white"
                            >
                              Go
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
