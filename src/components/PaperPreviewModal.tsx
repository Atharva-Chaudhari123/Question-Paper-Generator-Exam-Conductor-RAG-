"use client";

import React from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import { BloomLevel, QuestionItem, QuestionPaperContent } from "@/lib/types";

const BLOOM_NUM: Record<BloomLevel, string> = {
  Remember: "1",
  Understand: "2",
  Apply: "3",
  Analyze: "4",
  Evaluate: "5",
  Create: "6",
};

function deriveShortName(institutionName: string, explicitShort?: string): string {
  if (explicitShort && explicitShort.trim()) return explicitShort.trim().toUpperCase();
  const ignore = new Set(["of", "and", "the", "for", "in", "at", "dr.", "dr"]);
  const letters = institutionName
    .split(/[\s,]+/)
    .filter((w) => w.length > 0 && !ignore.has(w.toLowerCase()))
    .map((w) => w[0].toUpperCase());
  return (letters.slice(0, 4).join("") || "INST").slice(0, 4);
}

function inferCO(q: QuestionItem, idx: number): string {
  if (q.courseOutcome && q.courseOutcome.trim()) return q.courseOutcome.trim();
  const match = q.unitOrTopic?.match(/(?:unit|module|chapter|co)\s*[-:]?\s*([1-6])/i);
  if (match) return `CO${match[1]}`;
  return `CO${(idx % 4) + 1}`;
}

function inferPO(q: QuestionItem): string {
  if (q.programOutcomes && q.programOutcomes.trim()) return q.programOutcomes.trim();
  switch (q.bloomLevel) {
    case "Apply":
      return "PO1, PO2";
    case "Analyze":
      return "PO2, PO4";
    case "Evaluate":
    case "Create":
      return "PO2, PO3";
    default:
      return "PO1";
  }
}

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} Mins.`;
  if (mins === 0) return `${hrs} Hr${hrs > 1 ? "s." : "."}`;
  return `${hrs} Hr${hrs > 1 ? "s" : ""} ${mins} Mins.`;
}

interface PaperPreviewModalProps {
  open: boolean;
  onClose: () => void;
  paper: QuestionPaperContent;
  includeBloom: boolean;
  includeAnswerKey: boolean;
  includeTags: boolean;
  onExport: (format: "pdf" | "docx") => void;
}

export function PaperPreviewModal({
  open,
  onClose,
  paper,
  includeBloom,
  includeAnswerKey,
  includeTags,
  onExport,
}: PaperPreviewModalProps) {
  if (!open || typeof document === "undefined") return null;

  const h = paper.header;
  const shortName = deriveShortName(h.institutionName, h.institutionShortName);
  const todayStr = h.preparationDate || new Date().toLocaleDateString("en-GB");
  const instructions = (paper.generalInstructions || []).filter((i) => i.trim());
  const multipleSections = paper.sections.length > 1;

  // Compute CO & BL summary percentages
  const flatQs: Array<{ q: QuestionItem; idx: number }> = [];
  let qCounter = 0;
  for (const sec of paper.sections) {
    for (const q of sec.questions) {
      flatQs.push({ q, idx: qCounter++ });
    }
  }
  const totalMarks = flatQs.reduce((s, x) => s + (Number(x.q.marks) || 0), 0) || 1;
  const coKeys = ["CO1", "CO2", "CO3", "CO4", "CO5", "CO6"];
  const blKeys = ["1", "2", "3", "4", "5", "6"];
  const coMarks: Record<string, number> = {};
  const blMarks: Record<string, number> = {};

  for (const item of flatQs) {
    const co = inferCO(item.q, item.idx).toUpperCase();
    const bl = BLOOM_NUM[item.q.bloomLevel] || "2";
    coMarks[co] = (coMarks[co] || 0) + (Number(item.q.marks) || 0);
    blMarks[bl] = (blMarks[bl] || 0) + (Number(item.q.marks) || 0);
  }

  let runningRowIdx = 0;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-3.5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Question Paper Print Preview
            </h3>
            <p className="text-xs text-slate-500">
              Review exact table layout, instructions, and CO/BL summary before downloading
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Sheet */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6">
          <div className="mx-auto max-w-[820px] bg-white p-6 shadow-md sm:p-8 text-slate-950">
            {/* 1. Institutional Header */}
            <table className="w-full border-collapse border border-slate-900 text-xs">
              <tbody>
                <tr>
                  <td className="w-[15%] border border-slate-900 p-2 text-center align-middle">
                    <div className="text-lg font-extrabold tracking-tight">
                      {shortName}
                    </div>
                    <div className="mt-1 text-[8px] font-bold uppercase leading-tight">
                      {h.institutionName}
                    </div>
                  </td>
                  <td className="w-[62%] border border-slate-900 p-2 text-center align-middle">
                    {h.organizationName && (
                      <div className="text-[11px] text-slate-700">
                        {h.organizationName}
                      </div>
                    )}
                    <div className="text-sm font-bold">{h.institutionName}</div>
                    <div className="mt-0.5 text-sm font-bold">{h.examName}</div>
                    {h.department && (
                      <div className="mt-0.5 text-xs font-bold text-slate-800">
                        {h.department}
                      </div>
                    )}
                  </td>
                  <td className="w-[23%] border border-slate-900 p-2 align-middle text-[11px]">
                    <div className="font-bold">Academic Year:</div>
                    <div>{h.academicYear || h.academicTerm || "2026–27"}</div>
                    <div className="mt-2 font-bold">
                      {h.semester
                        ? `${h.semester} (${h.setLabel || "Set A"})`
                        : `Paper Set: ${h.setLabel || "Set A"}`}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* 2. Control & Course Metadata */}
            <table className="-mt-px w-full border-collapse border border-slate-900 text-[11px]">
              <tbody>
                <tr>
                  <td colSpan={2} className="border border-slate-900 px-2 py-1 font-semibold">
                    {h.diNo
                      ? `DI No.: ${h.diNo}    Revision: ${h.revision || "00"}`
                      : `Set: ${h.setLabel || "Set A"}    Subject Code: ${h.subjectCode || "—"}`}
                  </td>
                  <td colSpan={2} className="border border-slate-900 px-2 py-1 font-semibold">
                    Date of Preparation: {todayStr}
                  </td>
                </tr>
                <tr>
                  <td className="w-[14%] border border-slate-900 px-2 py-1 font-semibold">
                    Class: {h.className || "—"}
                  </td>
                  <td className="w-[42%] border border-slate-900 px-2 py-1 font-semibold">
                    Course: {h.subject}
                  </td>
                  <td className="w-[24%] border border-slate-900 px-2 py-1 font-semibold">
                    Course Code: {h.subjectCode || "—"}
                  </td>
                  <td className="w-[20%] border border-slate-900 px-2 py-1 font-semibold">
                    Date: {h.examDate || "—"}
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} className="border border-slate-900 px-2 py-1 font-semibold">
                    Maximum Marks: {h.totalMarks}
                  </td>
                  <td colSpan={2} className="border border-slate-900 px-2 py-1 font-semibold">
                    Total Duration: {formatDuration(h.durationMinutes)}
                  </td>
                </tr>
                {instructions.length > 0 && (
                  <tr>
                    <td colSpan={4} className="border border-slate-900 px-2 py-1.5">
                      <span className="font-bold">Note: </span>
                      {instructions
                        .map((inst, idx) => `${String.fromCharCode(97 + idx)}. ${inst}`)
                        .join("    ")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* 3. Unified Questions Table */}
            <table className="-mt-px w-full border-collapse border border-slate-900 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="w-[7%] border border-slate-900 px-2 py-1.5 text-center font-bold">
                    Q. No.
                  </th>
                  <th className="border border-slate-900 px-2 py-1.5 text-left font-bold">
                    Questions
                  </th>
                  <th className="w-[8%] border border-slate-900 px-2 py-1.5 text-center font-bold">
                    Marks
                  </th>
                  {includeBloom && (
                    <>
                      <th className="w-[7%] border border-slate-900 px-2 py-1.5 text-center font-bold">
                        CO
                      </th>
                      <th className="w-[5%] border border-slate-900 px-2 py-1.5 text-center font-bold">
                        BL
                      </th>
                      <th className="w-[10%] border border-slate-900 px-2 py-1.5 text-center font-bold">
                        PO
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {paper.sections.map((sec) => {
                  const secMarks = sec.questions.reduce(
                    (s, q) => s + (Number(q.marks) || 0),
                    0
                  );
                  return (
                    <React.Fragment key={sec.id}>
                      {multipleSections && (
                        <tr className="bg-slate-50">
                          <td
                            colSpan={includeBloom ? 6 : 3}
                            className="border border-slate-900 px-2 py-1 text-[11px] font-bold"
                          >
                            <div className="flex justify-between">
                              <span>{sec.title}</span>
                              <span>[{secMarks} Marks]</span>
                            </div>
                          </td>
                        </tr>
                      )}
                      {sec.questions.map((q) => {
                        const curIdx = runningRowIdx++;
                        return (
                          <React.Fragment key={q.id}>
                            {q.orWithPrevious && (
                              <tr>
                                <td
                                  colSpan={includeBloom ? 6 : 3}
                                  className="border border-slate-900 py-1 text-center text-[11px] font-bold"
                                >
                                  OR
                                </td>
                              </tr>
                            )}
                            <tr>
                              <td className="border border-slate-900 px-2 py-1.5 text-center align-top font-bold">
                                {q.questionNumber}.
                              </td>
                              <td className="border border-slate-900 px-2.5 py-1.5 align-top leading-relaxed">
                                <div>{q.text}</div>
                                {includeTags && (
                                  <div className="mt-1 text-[10px] text-slate-500">
                                    [{q.difficulty} · {q.unitOrTopic}]
                                  </div>
                                )}
                                {q.type === "MCQ" && q.options && q.options.length > 0 && (
                                  <div className="mt-1.5 space-y-0.5 pl-3 text-[11px] text-slate-800">
                                    {q.options.map((opt, optIdx) => (
                                      <div key={optIdx}>
                                        ({String.fromCharCode(97 + optIdx)}) {opt}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="border border-slate-900 px-2 py-1.5 text-center align-top">
                                {q.marks}
                              </td>
                              {includeBloom && (
                                <>
                                  <td className="border border-slate-900 px-1.5 py-1.5 text-center align-top text-[11px]">
                                    {inferCO(q, curIdx)}
                                  </td>
                                  <td className="border border-slate-900 px-1.5 py-1.5 text-center align-top text-[11px]">
                                    {BLOOM_NUM[q.bloomLevel] || "2"}
                                  </td>
                                  <td className="border border-slate-900 px-1.5 py-1.5 text-center align-top text-[11px]">
                                    {inferPO(q)}
                                  </td>
                                </>
                              )}
                            </tr>
                          </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>

            {/* 4. CO & BL Summary Table + Legend */}
            {includeBloom && (
              <div className="mt-3">
                <table className="w-full border-collapse border border-slate-900 text-[11px]">
                  <tbody>
                    <tr className="bg-slate-50">
                      <td
                        colSpan={7}
                        className="border border-slate-900 py-1 text-center font-bold"
                      >
                        Summary of CO &amp; BL mark distribution
                      </td>
                    </tr>
                    <tr>
                      <td className="w-[24%] border border-slate-900 px-2 py-1 font-bold">
                        Course Outcomes
                      </td>
                      {coKeys.map((co) => (
                        <td
                          key={co}
                          className="border border-slate-900 py-1 text-center font-bold"
                        >
                          {co}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-900 px-2 py-1 font-bold">
                        % Marks Allotted
                      </td>
                      {coKeys.map((co) => {
                        const m = coMarks[co] || 0;
                        return (
                          <td
                            key={co}
                            className="border border-slate-900 py-1 text-center"
                          >
                            {m > 0 ? `${Math.round((m / totalMarks) * 100)}%` : "–"}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="border border-slate-900 px-2 py-1 font-bold">
                        Bloom&apos;s Level
                      </td>
                      {blKeys.map((bl) => (
                        <td
                          key={bl}
                          className="border border-slate-900 py-1 text-center font-bold"
                        >
                          BL{bl}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-900 px-2 py-1 font-bold">
                        % Marks Allotted
                      </td>
                      {blKeys.map((bl) => {
                        const m = blMarks[bl] || 0;
                        return (
                          <td
                            key={bl}
                            className="border border-slate-900 py-1 text-center"
                          >
                            {m > 0 ? `${Math.round((m / totalMarks) * 100)}%` : "–"}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>

                <div className="mt-2 space-y-0.5 text-[11px] text-slate-800">
                  <div>
                    <strong>COs:</strong> Course Outcomes &nbsp;&nbsp;&nbsp;&nbsp;
                    <strong>POs:</strong> Programme Outcomes
                  </div>
                  <div>
                    <strong>BL:</strong> Bloom&apos;s Taxonomy Level: &nbsp;
                    1) Remembering &nbsp; 2) Understanding &nbsp; 3) Applying &nbsp;
                    4) Analyzing &nbsp; 5) Evaluating &nbsp; 6) Creating
                  </div>
                </div>
              </div>
            )}

            {/* 5. Optional Answer Key */}
            {includeAnswerKey && (
              <div className="mt-6 border-t-2 border-dashed border-slate-300 pt-4">
                <h4 className="text-center text-xs font-bold uppercase tracking-wider text-slate-900">
                  Teacher Answer Key &amp; Marking Guidance
                </h4>
                <div className="mt-3 space-y-2.5 text-xs">
                  {paper.sections.flatMap((s) =>
                    s.questions.map((q) => (
                      <div key={q.id} className="rounded border border-slate-200 p-2.5">
                        <div className="font-bold text-slate-900">
                          Q{q.questionNumber} [{q.marks} Marks · BL
                          {BLOOM_NUM[q.bloomLevel] || "2"} ({q.bloomLevel})]
                        </div>
                        {q.correctAnswer && (
                          <div className="mt-0.5 font-semibold text-emerald-700">
                            Answer: {q.correctAnswer}
                          </div>
                        )}
                        {q.markingGuidance && (
                          <div className="mt-0.5 text-slate-700">
                            Marking Guidance: {q.markingGuidance}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close Preview
          </button>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onExport("pdf")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={() => onExport("docx")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-blue-600" />
              Export Word (.docx)
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
