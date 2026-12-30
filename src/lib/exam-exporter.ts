import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import {
  ExamAttemptRecord,
  ExaminationRecord,
  ExamQuestionSnapshot,
  ExamResponseRecord,
} from "./types";

export interface ResultRow extends ExamAttemptRecord {
  percentage: number;
}

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportExamResultsToCsv(
  exam: ExaminationRecord,
  results: ResultRow[]
): string {
  const examDate = new Date(exam.scheduledStartAt).toLocaleDateString("en-GB");
  const header = [
    "Examination Title",
    "Subject",
    "Examination Date",
    "Student Name",
    "Roll Number",
    "MCQ Marks",
    "Descriptive Marks",
    "Marks Obtained",
    "Maximum Marks",
    "Percentage (%)",
    "Submission Status",
    "Evaluation Status",
  ];

  const rows = results.map((r) => [
    exam.title,
    exam.subject,
    examDate,
    r.studentName,
    r.rollNumber,
    r.mcqScore,
    r.descriptiveScore,
    r.totalScore,
    exam.maxMarks,
    r.percentage.toFixed(2),
    r.status,
    r.evaluationStatus,
  ]);

  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return "\uFEFF" + lines.join("\r\n");
}

export async function exportExamResultsToXlsxBuffer(
  exam: ExaminationRecord,
  results: ResultRow[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "PaperCraft AI";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Exam Results");
  const examDate = new Date(exam.scheduledStartAt).toLocaleDateString("en-GB");

  // Title banner rows
  sheet.addRow([`Examination Report: ${exam.title}`]);
  sheet.getRow(1).font = { bold: true, size: 13, color: { argb: "FF09245E" } };
  sheet.addRow([
    `Subject: ${exam.subject}`,
    `Exam Date: ${examDate}`,
    `Maximum Marks: ${exam.maxMarks}`,
    `Status: ${exam.effectiveStatus}`,
  ]);
  sheet.getRow(2).font = { size: 10, color: { argb: "FF475569" } };
  sheet.addRow([]);

  const headerRow = sheet.addRow([
    "Examination Title",
    "Subject",
    "Examination Date",
    "Student Name",
    "Roll Number",
    "MCQ Marks",
    "Descriptive Marks",
    "Marks Obtained",
    "Maximum Marks",
    "Percentage (%)",
    "Submission Status",
    "Evaluation Status",
  ]);

  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF09245E" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });
  headerRow.height = 24;

  for (const r of results) {
    sheet.addRow([
      exam.title,
      exam.subject,
      examDate,
      r.studentName,
      r.rollNumber,
      r.mcqScore,
      r.descriptiveScore,
      r.totalScore,
      exam.maxMarks,
      Number(r.percentage.toFixed(2)),
      r.status,
      r.evaluationStatus,
    ]);
  }

  sheet.columns = [
    { width: 28 },
    { width: 22 },
    { width: 16 },
    { width: 24 },
    { width: 16 },
    { width: 12 },
    { width: 16 },
    { width: 15 },
    { width: 15 },
    { width: 15 },
    { width: 18 },
    { width: 18 },
  ];

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function exportExamResultsToPdfBuffer(
  exam: ExaminationRecord,
  results: ResultRow[],
  institutionName?: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const examDate = new Date(exam.scheduledStartAt).toLocaleDateString("en-GB");
    const evaluated = results.filter((r) => r.evaluationStatus === "Evaluated");
    const avgScore =
      evaluated.length > 0
        ? (
            evaluated.reduce((s, r) => s + r.totalScore, 0) / evaluated.length
          ).toFixed(2)
        : "—";

    if (institutionName) {
      doc
        .font("Helvetica-Bold")
        .fontSize(11)
        .fillColor("#09245E")
        .text(institutionName.toUpperCase(), { align: "center" });
    }

    doc
      .font("Helvetica-Bold")
      .fontSize(15)
      .fillColor("#09245E")
      .text(`Examination Results Report — ${exam.title}`, { align: "center" });
    doc.moveDown(0.3);

    doc
      .font("Helvetica")
      .fontSize(9.5)
      .fillColor("#334155")
      .text(
        `Subject: ${exam.subject}   |   Date: ${examDate}   |   Maximum Marks: ${exam.maxMarks}   |   Status: ${exam.effectiveStatus}`,
        { align: "center" }
      );
    doc
      .text(
        `Total Submitted: ${results.length}   |   Evaluated: ${evaluated.length}   |   Average Evaluated Score: ${avgScore}`,
        { align: "center" }
      );
    doc.moveDown(1);

    // Table header
    const cols = [
      { label: "Roll No", x: 36, w: 68 },
      { label: "Student Name", x: 106, w: 135 },
      { label: "MCQ", x: 243, w: 42 },
      { label: "Desc", x: 287, w: 42 },
      { label: "Obtained", x: 331, w: 54 },
      { label: "%", x: 387, w: 45 },
      { label: "Evaluation", x: 434, w: 72 },
      { label: "Status", x: 508, w: 52 },
    ];

    const drawHeader = (y: number) => {
      doc.rect(36, y, 523, 20).fill("#09245E");
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#FFFFFF");
      for (const c of cols) {
        doc.text(c.label, c.x + 3, y + 6, { width: c.w - 4, ellipsis: true });
      }
      return y + 22;
    };

    let y = drawHeader(doc.y);

    results.forEach((r, idx) => {
      if (y > 765) {
        doc.addPage();
        y = drawHeader(36);
      }
      if (idx % 2 === 1) {
        doc.rect(36, y, 523, 19).fill("#F8FAFC");
      }
      doc.font("Helvetica").fontSize(8.5).fillColor("#0F172A");
      const vals = [
        r.rollNumber,
        r.studentName,
        String(r.mcqScore),
        String(r.descriptiveScore),
        `${r.totalScore}/${exam.maxMarks}`,
        `${r.percentage.toFixed(1)}%`,
        r.evaluationStatus,
        r.status,
      ];
      cols.forEach((c, ci) => {
        doc.text(vals[ci], c.x + 3, y + 5, { width: c.w - 4, ellipsis: true });
      });
      doc
        .moveTo(36, y + 19)
        .lineTo(559, y + 19)
        .strokeColor("#E2E8F0")
        .lineWidth(0.5)
        .stroke();
      y += 19;
    });

    doc.end();
  });
}

export async function exportStudentAnswerSheetPdfBuffer(params: {
  exam: ExaminationRecord;
  snapshot: ExamQuestionSnapshot;
  attempt: ExamAttemptRecord;
  responses: ExamResponseRecord[];
}): Promise<Buffer> {
  const { exam, snapshot, attempt, responses } = params;
  const respByQ = new Map(responses.map((r) => [r.questionId, r]));
  const percentage = (
    (attempt.totalScore / Math.max(1, exam.maxMarks)) *
    100
  ).toFixed(2);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor("#09245E")
      .text(snapshot.institutionName.toUpperCase(), { align: "center" });
    doc
      .fontSize(14)
      .text(`Evaluated Answer Sheet — ${exam.title}`, { align: "center" });
    doc.moveDown(0.4);

    doc
      .font("Helvetica")
      .fontSize(9.5)
      .fillColor("#334155")
      .text(
        `Student: ${attempt.studentName} (${attempt.rollNumber})   |   Subject: ${exam.subject}   |   Status: ${attempt.status}`
      );
    doc
      .font("Helvetica-Bold")
      .fillColor("#09245E")
      .text(
        `MCQ: ${attempt.mcqScore}   |   Descriptive: ${attempt.descriptiveScore}   |   Total Score: ${attempt.totalScore} / ${exam.maxMarks} (${percentage}%)   |   Evaluation: ${attempt.evaluationStatus}`
      );
    doc.moveDown(0.8);
    doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor("#CBD5E1").stroke();
    doc.moveDown(0.6);

    for (const sec of snapshot.sections) {
      if (doc.y > 730) doc.addPage();
      doc
        .font("Helvetica-Bold")
        .fontSize(11)
        .fillColor("#1769F5")
        .text(sec.title);
      doc.moveDown(0.3);

      for (const q of sec.questions) {
        if (doc.y > 700) doc.addPage();
        const r = respByQ.get(q.id);
        const awarded =
          r?.awardedMarks !== null && r?.awardedMarks !== undefined
            ? r.awardedMarks
            : r?.autoMcqMarks ?? "Pending";

        doc
          .font("Helvetica-Bold")
          .fontSize(9.5)
          .fillColor("#09245E")
          .text(`Q${q.questionNumber}. (${q.type} · Awarded: ${awarded}/${q.marks})`);
        doc
          .font("Helvetica")
          .fontSize(9.5)
          .fillColor("#0F172A")
          .text(q.text);
        doc.moveDown(0.2);

        if (q.type === "MCQ") {
          doc
            .fontSize(9)
            .fillColor("#334155")
            .text(`Student Answer: ${r?.selectedOption || "Not Answered"}`)
            .text(`Official Key: ${q.correctAnswer || "—"}`);
        } else {
          doc
            .fontSize(9)
            .fillColor("#1E293B")
            .text(
              `Written Answer: ${r?.writtenAnswer?.trim() || "No response submitted."}`
            );
        }

        if (r?.teacherFeedback) {
          doc
            .font("Helvetica-Oblique")
            .fontSize(9)
            .fillColor("#1D4ED8")
            .text(`Faculty Feedback: ${r.teacherFeedback}`);
        }
        doc.moveDown(0.5);
      }
    }

    doc.end();
  });
}
