import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import PDFDocument from "pdfkit";
import { BloomLevel, QuestionItem, QuestionPaperContent } from "./types";

export interface ExportOptions {
  includeAnswerKey?: boolean;
  includeBloom?: boolean;
  includeMetadataTags?: boolean;
}

const BLOOM_NUMBER_MAP: Record<BloomLevel, string> = {
  Remember: "1",
  Understand: "2",
  Apply: "3",
  Analyze: "4",
  Evaluate: "5",
  Create: "6",
};

function bloomToNumber(level?: BloomLevel): string {
  return level && BLOOM_NUMBER_MAP[level] ? BLOOM_NUMBER_MAP[level] : "2";
}

function inferCO(q: QuestionItem, idx: number): string {
  if (q.courseOutcome && q.courseOutcome.trim()) return q.courseOutcome.trim();
  const match = q.unitOrTopic?.match(/(?:unit|module|chapter|co)\s*[-:]?\s*([1-6])/i);
  if (match) return `CO${match[1]}`;
  return `CO${(idx % 4) + 1}`;
}

function inferPO(q: QuestionItem): string {
  if (q.programOutcomes && q.programOutcomes.trim()) {
    return q.programOutcomes.trim();
  }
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

function deriveShortName(institutionName: string, explicitShort?: string): string {
  if (explicitShort && explicitShort.trim()) return explicitShort.trim().toUpperCase();
  const ignore = new Set(["of", "and", "the", "for", "in", "at", "dr.", "dr"]);
  const letters = institutionName
    .split(/[\s,]+/)
    .filter((w) => w.length > 0 && !ignore.has(w.toLowerCase()))
    .map((w) => w[0].toUpperCase());
  return (letters.slice(0, 4).join("") || "INST").slice(0, 4);
}

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} Mins.`;
  if (mins === 0) return `${hrs} Hr${hrs > 1 ? "s." : "."}`;
  return `${hrs} Hr${hrs > 1 ? "s" : ""} ${mins} Mins.`;
}

function computeDistributionSummary(paper: QuestionPaperContent) {
  const allQs: Array<{ q: QuestionItem; idx: number }> = [];
  let idx = 0;
  for (const sec of paper.sections) {
    for (const q of sec.questions) {
      allQs.push({ q, idx: idx++ });
    }
  }

  const totalMarks = allQs.reduce((s, item) => s + (Number(item.q.marks) || 0), 0) || 1;
  const coKeys = ["CO1", "CO2", "CO3", "CO4", "CO5", "CO6"];
  const blKeys = ["1", "2", "3", "4", "5", "6"];

  const coMarks: Record<string, number> = {};
  const blMarks: Record<string, number> = {};

  for (const item of allQs) {
    const co = inferCO(item.q, item.idx).toUpperCase();
    const bl = bloomToNumber(item.q.bloomLevel);
    coMarks[co] = (coMarks[co] || 0) + (Number(item.q.marks) || 0);
    blMarks[bl] = (blMarks[bl] || 0) + (Number(item.q.marks) || 0);
  }

  const coPercentages = coKeys.map((k) => {
    const m = coMarks[k] || 0;
    return m > 0 ? `${Math.round((m / totalMarks) * 100)}%` : "–";
  });

  const blPercentages = blKeys.map((k) => {
    const m = blMarks[k] || 0;
    return m > 0 ? `${Math.round((m / totalMarks) * 100)}%` : "–";
  });

  return { coKeys, coPercentages, blKeys, blPercentages };
}

export async function exportPaperToPdfBuffer(
  paper: QuestionPaperContent,
  options: ExportOptions = {}
): Promise<Buffer> {
  const showAcademicCols = options.includeBloom !== false;
  const showDifficultyAndTopic = Boolean(options.includeMetadataTags);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margins: { top: 34, bottom: 36, left: 36, right: 36 },
        bufferPages: true,
        info: {
          Title: `${paper.header.subject} - ${paper.header.examName}`,
          Author: paper.header.institutionName,
          Subject: paper.header.examName,
        },
      });

      const buffers: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => buffers.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(buffers)));
      doc.on("error", reject);

      const leftX = doc.page.margins.left;
      const rightX = doc.page.width - doc.page.margins.right;
      const pageWidth = rightX - leftX;
      const maxBottomY = doc.page.height - doc.page.margins.bottom;
      const borderColor = "#0F172A";

      let curY = doc.page.margins.top;

      const ensureSpace = (needed: number): boolean => {
        if (curY + needed > maxBottomY) {
          doc.addPage();
          curY = doc.page.margins.top;
          return true;
        }
        return false;
      };

      const drawCellBox = (
        x: number,
        y: number,
        w: number,
        h: number,
        fill?: string
      ) => {
        if (fill) {
          doc
            .lineWidth(0.65)
            .rect(x, y, w, h)
            .fillAndStroke(fill, borderColor);
        } else {
          doc.lineWidth(0.65).rect(x, y, w, h).stroke(borderColor);
        }
      };

      const h = paper.header;
      const shortName = deriveShortName(h.institutionName, h.institutionShortName);
      const todayStr = h.preparationDate || new Date().toLocaleDateString("en-GB");

      // =========================================================================
      // 1. TOP INSTITUTIONAL HEADER (3-column bordered box)
      // =========================================================================
      const col1W = 76;
      const col3W = 116;
      const col2W = pageWidth - col1W - col3W;

      doc.font("Helvetica-Bold").fontSize(5.5);
      const col1SubH = doc.heightOfString(h.institutionName.toUpperCase(), {
        width: col1W - 8,
        align: "center",
      });
      const col1H = 26 + col1SubH + 10;

      doc.font("Helvetica-Bold").fontSize(9.5);
      const instH = doc.heightOfString(h.institutionName, {
        width: col2W - 14,
        align: "center",
      });
      const orgH = h.organizationName
        ? doc.font("Helvetica").fontSize(8).heightOfString(h.organizationName, {
            width: col2W - 14,
            align: "center",
          }) + 2
        : 0;
      const examH = doc.font("Helvetica-Bold").fontSize(9.5).heightOfString(h.examName, {
        width: col2W - 14,
        align: "center",
      });
      const deptH = h.department
        ? doc.font("Helvetica-Bold").fontSize(8.5).heightOfString(h.department, {
            width: col2W - 14,
            align: "center",
          }) + 3
        : 0;
      const col2H = 12 + orgH + instH + 3 + examH + 3 + deptH + 6;
      const col3H = 56;
      const headerBoxH = Math.max(col1H, col2H, col3H);

      drawCellBox(leftX, curY, col1W, headerBoxH);
      drawCellBox(leftX + col1W, curY, col2W, headerBoxH);
      drawCellBox(leftX + col1W + col2W, curY, col3W, headerBoxH);

      // Left Emblem
      doc
        .font("Helvetica-Bold")
        .fontSize(14)
        .fillColor("#0F172A")
        .text(shortName, leftX + 4, curY + 8, {
          width: col1W - 8,
          align: "center",
          lineBreak: false,
        });
      doc
        .font("Helvetica-Bold")
        .fontSize(5.5)
        .fillColor("#0F172A")
        .text(h.institutionName.toUpperCase(), leftX + 4, curY + 26, {
          width: col1W - 8,
          align: "center",
        });

      // Center Institute & Exam
      let cY = curY + 7;
      if (h.organizationName) {
        doc
          .font("Helvetica")
          .fontSize(8)
          .fillColor("#334155")
          .text(h.organizationName, leftX + col1W + 7, cY, {
            width: col2W - 14,
            align: "center",
          });
        cY += orgH;
      }
      doc
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .fillColor("#0F172A")
        .text(h.institutionName, leftX + col1W + 7, cY, {
          width: col2W - 14,
          align: "center",
        });
      cY += instH + 3;
      doc
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .fillColor("#0F172A")
        .text(h.examName, leftX + col1W + 7, cY, {
          width: col2W - 14,
          align: "center",
        });
      cY += examH + 3;
      if (h.department) {
        doc
          .font("Helvetica-Bold")
          .fontSize(8.5)
          .fillColor("#1E293B")
          .text(h.department, leftX + col1W + 7, cY, {
            width: col2W - 14,
            align: "center",
          });
      }

      // Right Academic Year & Semester / Set
      const rx = leftX + col1W + col2W + 7;
      doc.font("Helvetica-Bold").fontSize(8.2).fillColor("#0F172A");
      doc.text("Academic Year:", rx, curY + 9, { width: col3W - 14, lineBreak: false });
      doc.font("Helvetica").fontSize(8.2);
      doc.text(h.academicYear || h.academicTerm || "2026–27", rx, curY + 20, {
        width: col3W - 14,
        lineBreak: false,
      });
      doc.font("Helvetica-Bold").fontSize(8.2);
      doc.text(
        h.semester ? `${h.semester} (${h.setLabel || "Set A"})` : `Paper Set: ${h.setLabel || "Set A"}`,
        rx,
        curY + 37,
        { width: col3W - 14 }
      );

      curY += headerBoxH;

      // =========================================================================
      // 2. DOCUMENT CONTROL BAR
      // =========================================================================
      const ctrlRightW = 165;
      const ctrlLeftW = pageWidth - ctrlRightW;
      const ctrlH = 19;
      drawCellBox(leftX, curY, ctrlLeftW, ctrlH);
      drawCellBox(leftX + ctrlLeftW, curY, ctrlRightW, ctrlH);

      const leftCtrlText = h.diNo
        ? `DI No.: ${h.diNo}       Revision: ${h.revision || "00"}`
        : `Set: ${h.setLabel || "Set A"}       Subject Code: ${h.subjectCode || "—"}`;
      doc.font("Helvetica-Bold").fontSize(8.2).fillColor("#0F172A");
      doc.text(leftCtrlText, leftX + 6, curY + 5.5, {
        width: ctrlLeftW - 12,
        lineBreak: false,
      });
      doc.text(`Date of Preparation: ${todayStr}`, leftX + ctrlLeftW + 6, curY + 5.5, {
        width: ctrlRightW - 12,
        lineBreak: false,
      });
      curY += ctrlH;

      // =========================================================================
      // 3. COURSE & EXAMINATION METADATA (2 rows)
      // =========================================================================
      const m1W = 74;
      const m3W = 114;
      const m4W = 98;
      const m2W = pageWidth - m1W - m3W - m4W;
      const metaRowH = 20;

      drawCellBox(leftX, curY, m1W, metaRowH);
      drawCellBox(leftX + m1W, curY, m2W, metaRowH);
      drawCellBox(leftX + m1W + m2W, curY, m3W, metaRowH);
      drawCellBox(leftX + m1W + m2W + m3W, curY, m4W, metaRowH);

      doc.font("Helvetica-Bold").fontSize(8.3).fillColor("#0F172A");
      doc.text(`Class: ${h.className || "—"}`, leftX + 5, curY + 6, {
        width: m1W - 10,
        lineBreak: false,
      });
      doc.text(`Course: ${h.subject}`, leftX + m1W + 5, curY + 6, {
        width: m2W - 10,
        lineBreak: false,
      });
      doc.text(`Course Code: ${h.subjectCode || "—"}`, leftX + m1W + m2W + 5, curY + 6, {
        width: m3W - 10,
        lineBreak: false,
      });
      doc.text(`Date: ${h.examDate || "—"}`, leftX + m1W + m2W + m3W + 5, curY + 6, {
        width: m4W - 10,
        lineBreak: false,
      });
      curY += metaRowH;

      // Row 2: Maximum Marks | Total Duration
      const halfW = pageWidth / 2;
      drawCellBox(leftX, curY, halfW, metaRowH);
      drawCellBox(leftX + halfW, curY, halfW, metaRowH);
      doc.text(`Maximum Marks: ${h.totalMarks}`, leftX + 5, curY + 6, {
        width: halfW - 10,
        lineBreak: false,
      });
      doc.text(
        `Total Duration: ${formatDuration(h.durationMinutes)}`,
        leftX + halfW + 5,
        curY + 6,
        { width: halfW - 10, lineBreak: false }
      );
      curY += metaRowH;

      // =========================================================================
      // 4. GENERAL INSTRUCTIONS ("Note:")
      // =========================================================================
      const instructions = (paper.generalInstructions || []).filter((i) => i.trim());
      if (instructions.length > 0) {
        const inlineNote =
          "Note:  " +
          instructions
            .map((inst, idx) => `${String.fromCharCode(97 + idx)}. ${inst}`)
            .join("    ");
        doc.font("Helvetica").fontSize(8.2);
        const noteTextH = doc.heightOfString(inlineNote, {
          width: pageWidth - 12,
          lineGap: 1.5,
        });
        const noteH = Math.max(20, noteTextH + 10);
        drawCellBox(leftX, curY, pageWidth, noteH);
        doc
          .font("Helvetica-Bold")
          .fontSize(8.2)
          .fillColor("#0F172A")
          .text("Note: ", leftX + 6, curY + 5, { continued: true, width: pageWidth - 12 })
          .font("Helvetica")
          .text(
            instructions
              .map((inst, idx) => `${String.fromCharCode(97 + idx)}. ${inst}`)
              .join("    "),
            { width: pageWidth - 12, lineGap: 1.5 }
          );
        curY += noteH;
      }

      // =========================================================================
      // 5. UNIFIED QUESTIONS TABLE (Q. No. | Questions | Marks | CO | BL | PO)
      // =========================================================================
      const colQNo = 38;
      const colMarks = 40;
      const colCO = showAcademicCols ? 34 : 0;
      const colBL = showAcademicCols ? 28 : 0;
      const colPO = showAcademicCols ? 54 : 0;
      const colQuestion = pageWidth - colQNo - colMarks - colCO - colBL - colPO;

      const drawQuestionsTableHeader = () => {
        const hdrH = 20;
        let x = leftX;
        drawCellBox(x, curY, colQNo, hdrH, "#F1F5F9");
        x += colQNo;
        drawCellBox(x, curY, colQuestion, hdrH, "#F1F5F9");
        x += colQuestion;
        drawCellBox(x, curY, colMarks, hdrH, "#F1F5F9");
        x += colMarks;
        if (showAcademicCols) {
          drawCellBox(x, curY, colCO, hdrH, "#F1F5F9");
          x += colCO;
          drawCellBox(x, curY, colBL, hdrH, "#F1F5F9");
          x += colBL;
          drawCellBox(x, curY, colPO, hdrH, "#F1F5F9");
        }

        doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0F172A");
        x = leftX;
        doc.text("Q. No.", x + 2, curY + 6, {
          width: colQNo - 4,
          align: "center",
          lineBreak: false,
        });
        x += colQNo;
        doc.text("Questions", x + 6, curY + 6, {
          width: colQuestion - 12,
          align: "left",
          lineBreak: false,
        });
        x += colQuestion;
        doc.text("Marks", x + 2, curY + 6, {
          width: colMarks - 4,
          align: "center",
          lineBreak: false,
        });
        x += colMarks;
        if (showAcademicCols) {
          doc.text("CO", x + 2, curY + 6, {
            width: colCO - 4,
            align: "center",
            lineBreak: false,
          });
          x += colCO;
          doc.text("BL", x + 2, curY + 6, {
            width: colBL - 4,
            align: "center",
            lineBreak: false,
          });
          x += colBL;
          doc.text("PO", x + 2, curY + 6, {
            width: colPO - 4,
            align: "center",
            lineBreak: false,
          });
        }
        curY += hdrH;
      };

      ensureSpace(44);
      drawQuestionsTableHeader();

      let globalQIndex = 0;
      const multipleSections = paper.sections.length > 1;

      for (const section of paper.sections) {
        if (multipleSections) {
          const secMarks = section.questions.reduce((s, q) => s + (q.marks || 0), 0);
          const secBannerH = 19;
          if (ensureSpace(secBannerH + 30)) {
            drawQuestionsTableHeader();
          }
          drawCellBox(leftX, curY, pageWidth, secBannerH, "#F8FAFC");
          doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0F172A");
          doc.text(section.title, leftX + 6, curY + 5.5, {
            width: pageWidth - 95,
            lineBreak: false,
          });
          doc.text(`[${secMarks} Marks]`, rightX - 85, curY + 5.5, {
            width: 79,
            align: "right",
            lineBreak: false,
          });
          curY += secBannerH;
        }

        for (const q of section.questions) {
          if (q.orWithPrevious) {
            const orH = 17;
            if (ensureSpace(orH)) drawQuestionsTableHeader();
            drawCellBox(leftX, curY, pageWidth, orH, "#FFFFFF");
            doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0F172A");
            doc.text("OR", leftX, curY + 4.5, {
              width: pageWidth,
              align: "center",
              lineBreak: false,
            });
            curY += orH;
          }

          const innerQW = colQuestion - 12;
          doc.font("Helvetica").fontSize(8.8);
          const qTextH = doc.heightOfString(q.text, {
            width: innerQW,
            lineGap: 1.8,
          });

          const metaText = showDifficultyAndTopic
            ? `[${q.difficulty} · ${q.unitOrTopic}]`
            : "";
          const metaH = metaText
            ? doc.font("Helvetica").fontSize(7.5).heightOfString(metaText, {
                width: innerQW,
              }) + 2
            : 0;

          let optionsH = 0;
          const optHeights: number[] = [];
          if (q.type === "MCQ" && q.options && q.options.length > 0) {
            doc.font("Helvetica").fontSize(8.3);
            q.options.forEach((opt, optIdx) => {
              const label = `(${String.fromCharCode(97 + optIdx)}) ${opt}`;
              const hOpt = doc.heightOfString(label, {
                width: innerQW - 10,
                lineGap: 1.2,
              });
              optHeights.push(hOpt);
              optionsH += hOpt + 2;
            });
            optionsH += 3;
          }

          const rowH = Math.max(24, 11 + qTextH + metaH + optionsH);
          if (ensureSpace(rowH)) {
            drawQuestionsTableHeader();
          }

          let x = leftX;
          drawCellBox(x, curY, colQNo, rowH);
          x += colQNo;
          drawCellBox(x, curY, colQuestion, rowH);
          x += colQuestion;
          drawCellBox(x, curY, colMarks, rowH);
          x += colMarks;
          if (showAcademicCols) {
            drawCellBox(x, curY, colCO, rowH);
            x += colCO;
            drawCellBox(x, curY, colBL, rowH);
            x += colBL;
            drawCellBox(x, curY, colPO, rowH);
          }

          // Cell 1: Q. No.
          doc.font("Helvetica-Bold").fontSize(8.8).fillColor("#0F172A");
          doc.text(`${q.questionNumber}.`, leftX + 2, curY + 6, {
            width: colQNo - 4,
            align: "center",
            lineBreak: false,
          });

          // Cell 2: Question Text & Options
          const qStartX = leftX + colQNo + 6;
          let qCurY = curY + 5.5;
          doc.font("Helvetica").fontSize(8.8).fillColor("#0F172A");
          doc.text(q.text, qStartX, qCurY, { width: innerQW, lineGap: 1.8 });
          qCurY += qTextH + 2.5;

          if (metaText) {
            doc.font("Helvetica").fontSize(7.5).fillColor("#64748B");
            doc.text(metaText, qStartX, qCurY, { width: innerQW });
            qCurY += metaH;
          }

          if (q.type === "MCQ" && q.options && q.options.length > 0) {
            doc.font("Helvetica").fontSize(8.3).fillColor("#334155");
            q.options.forEach((opt, optIdx) => {
              const label = `(${String.fromCharCode(97 + optIdx)}) ${opt}`;
              doc.text(label, qStartX + 10, qCurY, {
                width: innerQW - 10,
                lineGap: 1.2,
              });
              qCurY += optHeights[optIdx] + 2;
            });
          }

          // Cell 3: Marks
          const marksX = leftX + colQNo + colQuestion;
          doc.font("Helvetica").fontSize(8.8).fillColor("#0F172A");
          doc.text(`${q.marks}`, marksX + 2, curY + 6, {
            width: colMarks - 4,
            align: "center",
            lineBreak: false,
          });

          // Cell 4-6: CO, BL, PO
          if (showAcademicCols) {
            const coX = marksX + colMarks;
            const blX = coX + colCO;
            const poX = blX + colBL;

            doc.font("Helvetica").fontSize(8.3).fillColor("#0F172A");
            doc.text(inferCO(q, globalQIndex), coX + 2, curY + 6, {
              width: colCO - 4,
              align: "center",
              lineBreak: false,
            });
            doc.text(bloomToNumber(q.bloomLevel), blX + 2, curY + 6, {
              width: colBL - 4,
              align: "center",
              lineBreak: false,
            });
            doc.text(inferPO(q), poX + 2, curY + 6, {
              width: colPO - 4,
              align: "center",
            });
          }

          curY += rowH;
          globalQIndex++;
        }
      }

      // =========================================================================
      // 6. SUMMARY OF CO & BL MARK DISTRIBUTION + LEGEND
      // =========================================================================
      if (showAcademicCols) {
        curY += 10;
        const summaryH = 5 * 18 + 30;
        ensureSpace(summaryH);

        const { coKeys, coPercentages, blKeys, blPercentages } =
          computeDistributionSummary(paper);

        const sumRowH = 18;
        const labelColW = 116;
        const valColW = (pageWidth - labelColW) / 6;

        // Title Row
        drawCellBox(leftX, curY, pageWidth, sumRowH, "#F8FAFC");
        doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0F172A");
        doc.text("Summary of CO & BL mark distribution", leftX, curY + 5, {
          width: pageWidth,
          align: "center",
          lineBreak: false,
        });
        curY += sumRowH;

        const drawSummaryRow = (
          label: string,
          cells: string[],
          boldCells: boolean
        ) => {
          drawCellBox(leftX, curY, labelColW, sumRowH);
          doc.font("Helvetica-Bold").fontSize(8.2).fillColor("#0F172A");
          doc.text(label, leftX + 6, curY + 5, {
            width: labelColW - 10,
            lineBreak: false,
          });

          doc.font(boldCells ? "Helvetica-Bold" : "Helvetica").fontSize(8.2);
          cells.forEach((val, idx) => {
            const cx = leftX + labelColW + idx * valColW;
            drawCellBox(cx, curY, valColW, sumRowH);
            doc.text(val, cx + 2, curY + 5, {
              width: valColW - 4,
              align: "center",
              lineBreak: false,
            });
          });
          curY += sumRowH;
        };

        drawSummaryRow("Course Outcomes", coKeys, true);
        drawSummaryRow("% Marks Allotted", coPercentages, false);
        drawSummaryRow(
          "Bloom's Level",
          blKeys.map((k) => `BL${k}`),
          true
        );
        drawSummaryRow("% Marks Allotted", blPercentages, false);

        curY += 7;
        doc.font("Helvetica-Bold").fontSize(8).fillColor("#0F172A");
        doc.text("COs: ", leftX, curY, { continued: true, lineBreak: false })
          .font("Helvetica")
          .text("Course Outcomes      ", { continued: true, lineBreak: false })
          .font("Helvetica-Bold")
          .text("POs: ", { continued: true, lineBreak: false })
          .font("Helvetica")
          .text("Programme Outcomes", { lineBreak: false });
        curY += 12;
        doc.font("Helvetica-Bold").fontSize(8).fillColor("#0F172A");
        doc.text("BL: ", leftX, curY, { continued: true, lineBreak: false })
          .font("Helvetica")
          .text(
            "Bloom's Taxonomy Level:   1) Remembering   2) Understanding   3) Applying   4) Analyzing   5) Evaluating   6) Creating",
            { width: pageWidth }
          );
      }

      // =========================================================================
      // 7. OPTIONAL ANSWER KEY & MARKING GUIDANCE
      // =========================================================================
      if (options.includeAnswerKey) {
        doc.addPage();
        curY = doc.page.margins.top;

        doc.font("Helvetica-Bold").fontSize(12).fillColor("#0F172A");
        doc.text("TEACHER ANSWER KEY & MARKING GUIDANCE", leftX, curY, {
          width: pageWidth,
          align: "center",
        });
        curY += 17;
        doc.font("Helvetica").fontSize(9).fillColor("#475569");
        doc.text(
          `${h.subject} — ${h.examName} (${h.setLabel || "Set A"})`,
          leftX,
          curY,
          { width: pageWidth, align: "center" }
        );
        curY += 20;

        for (const section of paper.sections) {
          ensureSpace(36);
          doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#1E40AF");
          doc.text(section.title, leftX, curY, { width: pageWidth });
          curY += 15;

          for (const q of section.questions) {
            const ansText = q.correctAnswer ? `Answer: ${q.correctAnswer}` : "";
            const guideText = q.markingGuidance
              ? `Marking Scheme: ${q.markingGuidance}`
              : "";
            doc.font("Helvetica").fontSize(8.5);
            const ansH = ansText
              ? doc.heightOfString(ansText, { width: pageWidth - 18 }) + 2
              : 0;
            const guideH = guideText
              ? doc.heightOfString(guideText, { width: pageWidth - 18 }) + 2
              : 0;

            ensureSpace(16 + ansH + guideH + 6);
            doc.font("Helvetica-Bold").fontSize(8.8).fillColor("#0F172A");
            doc.text(
              `Q${q.questionNumber} [${q.marks} Marks · BL${bloomToNumber(q.bloomLevel)} (${q.bloomLevel})]`,
              leftX,
              curY,
              { width: pageWidth }
            );
            curY += 13;
            if (ansText) {
              doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#047857");
              doc.text(ansText, leftX + 10, curY, { width: pageWidth - 18 });
              curY += ansH;
            }
            if (guideText) {
              doc.font("Helvetica").fontSize(8.5).fillColor("#334155");
              doc.text(guideText, leftX + 10, curY, { width: pageWidth - 18 });
              curY += guideH;
            }
            curY += 5;
          }
          curY += 5;
        }
      }

      // Only add page numbers if document spans more than 1 page (clean single-page look matches LaTeX!)
      const range = doc.bufferedPageRange();
      if (range.count > 1) {
        for (let i = 0; i < range.count; i++) {
          doc.switchToPage(i);
          doc.page.margins.bottom = 0;
          doc
            .font("Helvetica")
            .fontSize(7.8)
            .fillColor("#64748B")
            .text(
              `${h.subject} · ${h.setLabel || "Set A"}   |   Page ${i + 1} of ${range.count}`,
              leftX,
              doc.page.height - 22,
              { width: pageWidth, align: "center", lineBreak: false }
            );
        }
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

const SOLID_BORDER = {
  top: { style: BorderStyle.SINGLE, size: 6, color: "0F172A" },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: "0F172A" },
  left: { style: BorderStyle.SINGLE, size: 6, color: "0F172A" },
  right: { style: BorderStyle.SINGLE, size: 6, color: "0F172A" },
};

export async function exportPaperToDocxBuffer(
  paper: QuestionPaperContent,
  options: ExportOptions = {}
): Promise<Buffer> {
  const showAcademicCols = options.includeBloom !== false;
  const showDifficultyAndTopic = Boolean(options.includeMetadataTags);
  const h = paper.header;
  const shortName = deriveShortName(h.institutionName, h.institutionShortName);
  const todayStr = h.preparationDate || new Date().toLocaleDateString("en-GB");

  const children: Array<Paragraph | Table> = [];

  // 1. Institutional Header + Control + Course Metadata + Note Table
  const centerRuns: Paragraph[] = [];
  if (h.organizationName) {
    centerRuns.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 30 },
        children: [new TextRun({ text: h.organizationName, size: 17, color: "334155" })],
      })
    );
  }
  centerRuns.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 30 },
      children: [new TextRun({ text: h.institutionName, bold: true, size: 20 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 30 },
      children: [new TextRun({ text: h.examName, bold: true, size: 20 })],
    })
  );
  if (h.department) {
    centerRuns.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: h.department, bold: true, size: 18 })],
      })
    );
  }

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 15, type: WidthType.PERCENTAGE },
              borders: SOLID_BORDER,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 30 },
                  children: [new TextRun({ text: shortName, bold: true, size: 28 })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: h.institutionName.toUpperCase(),
                      bold: true,
                      size: 11,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 62, type: WidthType.PERCENTAGE },
              borders: SOLID_BORDER,
              verticalAlign: VerticalAlign.CENTER,
              children: centerRuns,
            }),
            new TableCell({
              width: { size: 23, type: WidthType.PERCENTAGE },
              borders: SOLID_BORDER,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: "Academic Year: ", bold: true, size: 17 }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: h.academicYear || h.academicTerm || "2026–27",
                      size: 17,
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: h.semester
                        ? `${h.semester} (${h.setLabel || "Set A"})`
                        : `Set: ${h.setLabel || "Set A"}`,
                      bold: true,
                      size: 17,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  // Control Bar + Course Metadata + Note
  const instructions = (paper.generalInstructions || []).filter((i) => i.trim());
  const noteText = instructions
    .map((inst, idx) => `${String.fromCharCode(97 + idx)}. ${inst}`)
    .join("    ");

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 2,
              borders: SOLID_BORDER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: h.diNo
                        ? `DI No.: ${h.diNo}    Revision: ${h.revision || "00"}`
                        : `Set: ${h.setLabel || "Set A"}    Subject Code: ${h.subjectCode || "—"}`,
                      bold: true,
                      size: 17,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              columnSpan: 2,
              borders: SOLID_BORDER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Date of Preparation: ${todayStr}`,
                      bold: true,
                      size: 17,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              width: { size: 14, type: WidthType.PERCENTAGE },
              borders: SOLID_BORDER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Class: ${h.className || "—"}`,
                      bold: true,
                      size: 17,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 42, type: WidthType.PERCENTAGE },
              borders: SOLID_BORDER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: `Course: ${h.subject}`, bold: true, size: 17 }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 24, type: WidthType.PERCENTAGE },
              borders: SOLID_BORDER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Course Code: ${h.subjectCode || "—"}`,
                      bold: true,
                      size: 17,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 20, type: WidthType.PERCENTAGE },
              borders: SOLID_BORDER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Date: ${h.examDate || "—"}`,
                      bold: true,
                      size: 17,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 2,
              borders: SOLID_BORDER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Maximum Marks: ${h.totalMarks}`,
                      bold: true,
                      size: 17,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              columnSpan: 2,
              borders: SOLID_BORDER,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `Total Duration: ${formatDuration(h.durationMinutes)}`,
                      bold: true,
                      size: 17,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        ...(noteText
          ? [
              new TableRow({
                children: [
                  new TableCell({
                    columnSpan: 4,
                    borders: SOLID_BORDER,
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({ text: "Note: ", bold: true, size: 17 }),
                          new TextRun({ text: noteText, size: 17 }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ]
          : []),
      ],
    })
  );

  // Unified Questions Table
  const qHeaderCells: TableCell[] = [
    new TableCell({
      width: { size: 8, type: WidthType.PERCENTAGE },
      borders: SOLID_BORDER,
      shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: "Q. No.", bold: true, size: 18 })],
        }),
      ],
    }),
    new TableCell({
      width: { size: showAcademicCols ? 62 : 82, type: WidthType.PERCENTAGE },
      borders: SOLID_BORDER,
      shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
      children: [
        new Paragraph({
          children: [new TextRun({ text: "Questions", bold: true, size: 18 })],
        }),
      ],
    }),
    new TableCell({
      width: { size: 10, type: WidthType.PERCENTAGE },
      borders: SOLID_BORDER,
      shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: "Marks", bold: true, size: 18 })],
        }),
      ],
    }),
  ];

  if (showAcademicCols) {
    qHeaderCells.push(
      new TableCell({
        width: { size: 7, type: WidthType.PERCENTAGE },
        borders: SOLID_BORDER,
        shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: "CO", bold: true, size: 18 })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 5, type: WidthType.PERCENTAGE },
        borders: SOLID_BORDER,
        shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: "BL", bold: true, size: 18 })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 8, type: WidthType.PERCENTAGE },
        borders: SOLID_BORDER,
        shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: "PO", bold: true, size: 18 })],
          }),
        ],
      })
    );
  }

  const allTableRows: TableRow[] = [
    new TableRow({ children: qHeaderCells, tableHeader: true }),
  ];

  let globalQIndex = 0;
  const colSpanTotal = showAcademicCols ? 6 : 3;
  const multipleSections = paper.sections.length > 1;

  for (const section of paper.sections) {
    if (multipleSections) {
      const secMarks = section.questions.reduce((s, q) => s + q.marks, 0);
      allTableRows.push(
        new TableRow({
          children: [
            new TableCell({
              columnSpan: colSpanTotal,
              borders: SOLID_BORDER,
              shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `${section.title}   [${secMarks} Marks]`,
                      bold: true,
                      size: 18,
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    }

    for (const q of section.questions) {
      if (q.orWithPrevious) {
        allTableRows.push(
          new TableRow({
            children: [
              new TableCell({
                columnSpan: colSpanTotal,
                borders: SOLID_BORDER,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: "OR", bold: true, size: 18 })],
                  }),
                ],
              }),
            ],
          })
        );
      }

      const qParagraphs: Paragraph[] = [
        new Paragraph({
          spacing: { after: 40 },
          children: [new TextRun({ text: q.text, size: 18 })],
        }),
      ];

      if (showDifficultyAndTopic) {
        qParagraphs.push(
          new Paragraph({
            spacing: { after: 30 },
            children: [
              new TextRun({
                text: `[${q.difficulty} · ${q.unitOrTopic}]`,
                size: 15,
                color: "64748B",
              }),
            ],
          })
        );
      }

      if (q.type === "MCQ" && q.options && q.options.length > 0) {
        q.options.forEach((opt, idx) => {
          qParagraphs.push(
            new Paragraph({
              indent: { left: 220 },
              spacing: { after: 20 },
              children: [
                new TextRun({
                  text: `(${String.fromCharCode(97 + idx)}) ${opt}`,
                  size: 17,
                  color: "334155",
                }),
              ],
            })
          );
        });
      }

      const cells: TableCell[] = [
        new TableCell({
          borders: SOLID_BORDER,
          verticalAlign: VerticalAlign.TOP,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({ text: `${q.questionNumber}.`, bold: true, size: 18 }),
              ],
            }),
          ],
        }),
        new TableCell({
          borders: SOLID_BORDER,
          verticalAlign: VerticalAlign.TOP,
          children: qParagraphs,
        }),
        new TableCell({
          borders: SOLID_BORDER,
          verticalAlign: VerticalAlign.TOP,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new TextRun({ text: `${q.marks}`, size: 18 })],
            }),
          ],
        }),
      ];

      if (showAcademicCols) {
        cells.push(
          new TableCell({
            borders: SOLID_BORDER,
            verticalAlign: VerticalAlign.TOP,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: inferCO(q, globalQIndex), size: 17 }),
                ],
              }),
            ],
          }),
          new TableCell({
            borders: SOLID_BORDER,
            verticalAlign: VerticalAlign.TOP,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: bloomToNumber(q.bloomLevel), size: 17 }),
                ],
              }),
            ],
          }),
          new TableCell({
            borders: SOLID_BORDER,
            verticalAlign: VerticalAlign.TOP,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: inferPO(q), size: 17 })],
              }),
            ],
          })
        );
      }

      allTableRows.push(new TableRow({ children: cells }));
      globalQIndex++;
    }
  }

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: allTableRows,
    })
  );

  // Summary of CO & BL mark distribution table
  if (showAcademicCols) {
    const { coKeys, coPercentages, blKeys, blPercentages } =
      computeDistributionSummary(paper);

    const makeSumRow = (label: string, vals: string[], boldVals: boolean) =>
      new TableRow({
        children: [
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            borders: SOLID_BORDER,
            children: [
              new Paragraph({
                children: [new TextRun({ text: label, bold: true, size: 17 })],
              }),
            ],
          }),
          ...vals.map(
            (v) =>
              new TableCell({
                width: { size: 13, type: WidthType.PERCENTAGE },
                borders: SOLID_BORDER,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: v, bold: boldVals, size: 17 })],
                  }),
                ],
              })
          ),
        ],
      });

    children.push(
      new Paragraph({ spacing: { before: 140, after: 0 }, children: [] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                columnSpan: 7,
                borders: SOLID_BORDER,
                shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: "Summary of CO & BL mark distribution",
                        bold: true,
                        size: 18,
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          makeSumRow("Course Outcomes", coKeys, true),
          makeSumRow("% Marks Allotted", coPercentages, false),
          makeSumRow(
            "Bloom's Level",
            blKeys.map((k) => `BL${k}`),
            true
          ),
          makeSumRow("% Marks Allotted", blPercentages, false),
        ],
      }),
      new Paragraph({
        spacing: { before: 100, after: 30 },
        children: [
          new TextRun({ text: "COs: ", bold: true, size: 16 }),
          new TextRun({ text: "Course Outcomes     ", size: 16 }),
          new TextRun({ text: "POs: ", bold: true, size: 16 }),
          new TextRun({ text: "Programme Outcomes", size: 16 }),
        ],
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "BL: ", bold: true, size: 16 }),
          new TextRun({
            text: "Bloom's Taxonomy Level:  1) Remembering  2) Understanding  3) Applying  4) Analyzing  5) Evaluating  6) Creating",
            size: 16,
          }),
        ],
      })
    );
  }

  if (options.includeAnswerKey) {
    children.push(
      new Paragraph({ children: [new PageBreak()] }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: "TEACHER ANSWER KEY & MARKING GUIDANCE",
            bold: true,
            size: 24,
          }),
        ],
      })
    );

    for (const section of paper.sections) {
      children.push(
        new Paragraph({
          spacing: { before: 160, after: 60 },
          children: [
            new TextRun({
              text: section.title,
              bold: true,
              size: 20,
              color: "1E40AF",
            }),
          ],
        })
      );

      for (const q of section.questions) {
        children.push(
          new Paragraph({
            spacing: { after: 30 },
            children: [
              new TextRun({
                text: `Q${q.questionNumber} [${q.marks} Marks · BL${bloomToNumber(q.bloomLevel)} (${q.bloomLevel})]`,
                bold: true,
                size: 18,
              }),
            ],
          })
        );
        if (q.correctAnswer) {
          children.push(
            new Paragraph({
              indent: { left: 240 },
              spacing: { after: 20 },
              children: [
                new TextRun({
                  text: `Answer: ${q.correctAnswer}`,
                  bold: true,
                  size: 17,
                  color: "047857",
                }),
              ],
            })
          );
        }
        if (q.markingGuidance) {
          children.push(
            new Paragraph({
              indent: { left: 240 },
              spacing: { after: 70 },
              children: [
                new TextRun({
                  text: `Marking Guidance: ${q.markingGuidance}`,
                  size: 17,
                  color: "334155",
                }),
              ],
            })
          );
        }
      }
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  return Packer.toBuffer(doc);
}
