import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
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
import { QuestionPaperContent } from "./types";

export interface ExportOptions {
  includeAnswerKey?: boolean;
  includeBloom?: boolean;
  includeMetadataTags?: boolean;
}

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} Mins`;
  if (mins === 0) return `${hrs} Hr${hrs > 1 ? "s" : ""}`;
  return `${hrs} Hr${hrs > 1 ? "s" : ""} ${mins} Mins`;
}

export async function exportPaperToPdfBuffer(
  paper: QuestionPaperContent,
  options: ExportOptions = {}
): Promise<Buffer> {
  const showBloom = Boolean(options.includeBloom || options.includeMetadataTags);
  const showDifficultyAndTopic = Boolean(options.includeMetadataTags);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margins: { top: 44, bottom: 48, left: 44, right: 44 },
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

      let curY = doc.page.margins.top;

      const ensurePageSpace = (needed: number): boolean => {
        if (curY + needed > maxBottomY) {
          doc.addPage();
          curY = doc.page.margins.top;
          return true;
        }
        return false;
      };

      // --- 1. ACADEMIC HEADER ---
      doc.font("Helvetica-Bold").fontSize(14).fillColor("#0F172A");
      const instText = (paper.header.institutionName || "INSTITUTION").toUpperCase();
      doc.text(instText, leftX, curY, { width: pageWidth, align: "center" });
      curY += doc.heightOfString(instText, { width: pageWidth }) + 3;

      doc.font("Helvetica-Bold").fontSize(11).fillColor("#1E293B");
      const examText = paper.header.examName || "Examination";
      doc.text(examText, leftX, curY, { width: pageWidth, align: "center" });
      curY += doc.heightOfString(examText, { width: pageWidth }) + 2;

      doc.font("Helvetica-Bold").fontSize(10.5).fillColor("#1D4ED8");
      const subText = `${paper.header.subject}${paper.header.academicTerm ? `  |  ${paper.header.academicTerm}` : ""}`;
      doc.text(subText, leftX, curY, { width: pageWidth, align: "center" });
      curY += doc.heightOfString(subText, { width: pageWidth }) + 8;

      // Metadata Table Row (Set | Duration | Maximum Marks)
      const metaHeight = 24;
      const colMetaW = pageWidth / 3;
      doc
        .rect(leftX, curY, pageWidth, metaHeight)
        .fillAndStroke("#F8FAFC", "#0F172A");
      doc
        .moveTo(leftX + colMetaW, curY)
        .lineTo(leftX + colMetaW, curY + metaHeight)
        .strokeColor("#CBD5E1")
        .stroke();
      doc
        .moveTo(leftX + colMetaW * 2, curY)
        .lineTo(leftX + colMetaW * 2, curY + metaHeight)
        .strokeColor("#CBD5E1")
        .stroke();

      doc.font("Helvetica-Bold").fontSize(9).fillColor("#0F172A");
      doc.text(`Paper Set: ${paper.header.setLabel || "Set A"}`, leftX + 8, curY + 7, {
        width: colMetaW - 16,
        align: "left",
        lineBreak: false,
      });
      doc.text(
        `Time Allowed: ${formatDuration(paper.header.durationMinutes)}`,
        leftX + colMetaW + 8,
        curY + 7,
        { width: colMetaW - 16, align: "center", lineBreak: false }
      );
      doc.text(
        `Maximum Marks: ${paper.header.totalMarks}`,
        leftX + colMetaW * 2 + 8,
        curY + 7,
        { width: colMetaW - 16, align: "right", lineBreak: false }
      );

      curY += metaHeight + 10;

      // --- 2. GENERAL INSTRUCTIONS BOX (Full width, left-aligned) ---
      const instructions = (paper.generalInstructions || []).filter((i) => i.trim());
      if (instructions.length > 0) {
        const innerW = pageWidth - 20;
        doc.font("Helvetica").fontSize(8.8);
        const lineHeights = instructions.map((inst, idx) =>
          doc.heightOfString(`${idx + 1}. ${inst}`, { width: innerW, lineGap: 1.5 })
        );
        const totalInstH =
          22 + lineHeights.reduce((a, b) => a + b + 3, 0) + 8;

        ensurePageSpace(totalInstH);
        doc
          .rect(leftX, curY, pageWidth, totalInstH)
          .fillAndStroke("#F8FAFC", "#CBD5E1");

        doc
          .font("Helvetica-Bold")
          .fontSize(9)
          .fillColor("#0F172A")
          .text("GENERAL INSTRUCTIONS:", leftX + 10, curY + 7, {
            width: innerW,
            align: "left",
          });

        let instY = curY + 21;
        doc.font("Helvetica").fontSize(8.8).fillColor("#334155");
        instructions.forEach((inst, idx) => {
          const line = `${idx + 1}. ${inst}`;
          doc.text(line, leftX + 10, instY, {
            width: innerW,
            align: "left",
            lineGap: 1.5,
          });
          instY += lineHeights[idx] + 3;
        });

        curY += totalInstH + 12;
      }

      // --- 3. SECTIONS & TABLE FORMAT QUESTIONS ---
      const colQNo = 42;
      const colBloom = showBloom ? 66 : 0;
      const colMarks = 50;
      const colQuestion = pageWidth - colQNo - colBloom - colMarks;

      const drawTableHeader = () => {
        const hdrH = 22;
        doc
          .rect(leftX, curY, pageWidth, hdrH)
          .fillAndStroke("#1E293B", "#1E293B");

        doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#FFFFFF");
        doc.text("Q. No.", leftX + 4, curY + 7, {
          width: colQNo - 8,
          align: "center",
          lineBreak: false,
        });
        doc.text("Question", leftX + colQNo + 8, curY + 7, {
          width: colQuestion - 16,
          align: "left",
          lineBreak: false,
        });
        if (showBloom) {
          doc.text("Bloom's", leftX + colQNo + colQuestion + 4, curY + 7, {
            width: colBloom - 8,
            align: "center",
            lineBreak: false,
          });
        }
        doc.text("Marks", leftX + colQNo + colQuestion + colBloom + 4, curY + 7, {
          width: colMarks - 8,
          align: "center",
          lineBreak: false,
        });
        curY += hdrH;
      };

      for (const section of paper.sections) {
        const secMarks = section.questions.reduce((s, q) => s + (q.marks || 0), 0);
        const secDesc = section.description?.trim() || "";
        doc.font("Helvetica-Oblique").fontSize(8.5);
        const descH = secDesc
          ? doc.heightOfString(secDesc, { width: pageWidth - 16 }) + 6
          : 0;

        // Ensure room for section banner + table header + at least 40pt of first row
        ensurePageSpace(24 + descH + 22 + 44);

        // Section Banner
        doc
          .rect(leftX, curY, pageWidth, 22)
          .fillAndStroke("#EFF6FF", "#93C5FD");
        doc.font("Helvetica-Bold").fontSize(10).fillColor("#0F172A");
        doc.text(section.title, leftX + 8, curY + 6, {
          width: pageWidth - 105,
          align: "left",
          lineBreak: false,
        });
        doc.text(`[${secMarks} Marks]`, rightX - 95, curY + 6, {
          width: 87,
          align: "right",
          lineBreak: false,
        });
        curY += 22;

        if (secDesc) {
          doc
            .rect(leftX, curY, pageWidth, descH)
            .fillAndStroke("#F8FAFC", "#CBD5E1");
          doc.font("Helvetica-Oblique").fontSize(8.3).fillColor("#475569");
          doc.text(secDesc, leftX + 8, curY + 4, {
            width: pageWidth - 16,
            align: "left",
          });
          curY += descH;
        }

        drawTableHeader();

        for (let qIdx = 0; qIdx < section.questions.length; qIdx++) {
          const q = section.questions[qIdx];
          const innerQWidth = colQuestion - 16;

          // Measure Question cell exact height
          doc.font("Helvetica").fontSize(9.5);
          const qTextH = doc.heightOfString(q.text, {
            width: innerQWidth,
            lineGap: 2,
          });

          let metaTagH = 0;
          const metaTagText = showDifficultyAndTopic
            ? `[${q.difficulty} · ${q.unitOrTopic}]`
            : "";
          if (metaTagText) {
            doc.font("Helvetica").fontSize(7.8);
            metaTagH = doc.heightOfString(metaTagText, { width: innerQWidth }) + 3;
          }

          let optionsH = 0;
          const optHeights: number[] = [];
          if (q.type === "MCQ" && q.options && q.options.length > 0) {
            doc.font("Helvetica").fontSize(8.8);
            q.options.forEach((opt, optIdx) => {
              const label = `(${String.fromCharCode(97 + optIdx)}) ${opt}`;
              const h = doc.heightOfString(label, {
                width: innerQWidth - 12,
                lineGap: 1.5,
              });
              optHeights.push(h);
              optionsH += h + 2.5;
            });
            optionsH += 4;
          }

          const rowH = Math.max(26, 12 + qTextH + metaTagH + optionsH);

          const jumped = ensurePageSpace(rowH);
          if (jumped) {
            drawTableHeader();
          }

          const rowBg = qIdx % 2 === 1 ? "#FAFAFA" : "#FFFFFF";
          doc.rect(leftX, curY, pageWidth, rowH).fillAndStroke(rowBg, "#CBD5E1");

          // Vertical cell borders
          const xQStart = leftX + colQNo;
          const xBloomStart = xQStart + colQuestion;
          const xMarksStart = xBloomStart + colBloom;

          doc
            .moveTo(xQStart, curY)
            .lineTo(xQStart, curY + rowH)
            .strokeColor("#CBD5E1")
            .stroke();
          if (showBloom) {
            doc
              .moveTo(xBloomStart, curY)
              .lineTo(xBloomStart, curY + rowH)
              .strokeColor("#CBD5E1")
              .stroke();
          }
          doc
            .moveTo(xMarksStart, curY)
            .lineTo(xMarksStart, curY + rowH)
            .strokeColor("#CBD5E1")
            .stroke();

          // Cell 1: Q. No.
          doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0F172A");
          doc.text(`Q${q.questionNumber}`, leftX + 4, curY + 7, {
            width: colQNo - 8,
            align: "center",
            lineBreak: false,
          });

          // Cell 2: Question Text + Options
          let cellY = curY + 6;
          doc.font("Helvetica").fontSize(9.5).fillColor("#0F172A");
          doc.text(q.text, xQStart + 8, cellY, {
            width: innerQWidth,
            align: "left",
            lineGap: 2,
          });
          cellY += qTextH + 3;

          if (metaTagText) {
            doc.font("Helvetica").fontSize(7.8).fillColor("#64748B");
            doc.text(metaTagText, xQStart + 8, cellY, {
              width: innerQWidth,
              align: "left",
            });
            cellY += metaTagH;
          }

          if (q.type === "MCQ" && q.options && q.options.length > 0) {
            doc.font("Helvetica").fontSize(8.8).fillColor("#334155");
            q.options.forEach((opt, optIdx) => {
              const label = `(${String.fromCharCode(97 + optIdx)}) ${opt}`;
              doc.text(label, xQStart + 16, cellY, {
                width: innerQWidth - 12,
                align: "left",
                lineGap: 1.5,
              });
              cellY += optHeights[optIdx] + 2.5;
            });
          }

          // Cell 3: Bloom's Level (optional)
          if (showBloom) {
            doc.font("Helvetica-Bold").fontSize(8.3).fillColor("#1E40AF");
            doc.text(q.bloomLevel || "—", xBloomStart + 4, curY + 7, {
              width: colBloom - 8,
              align: "center",
            });
          }

          // Cell 4: Marks
          doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0F172A");
          doc.text(`${q.marks}`, xMarksStart + 4, curY + 7, {
            width: colMarks - 8,
            align: "center",
            lineBreak: false,
          });

          curY += rowH;
        }

        curY += 12;
      }

      // --- 4. OPTIONAL ANSWER KEY & MARKING GUIDANCE ---
      if (options.includeAnswerKey) {
        doc.addPage();
        curY = doc.page.margins.top;

        doc.font("Helvetica-Bold").fontSize(13).fillColor("#0F172A");
        doc.text("TEACHER ANSWER KEY & MARKING GUIDANCE", leftX, curY, {
          width: pageWidth,
          align: "center",
        });
        curY += 18;
        doc.font("Helvetica").fontSize(9.5).fillColor("#475569");
        doc.text(
          `${paper.header.subject} — ${paper.header.examName} (${paper.header.setLabel})`,
          leftX,
          curY,
          { width: pageWidth, align: "center" }
        );
        curY += 22;

        for (const section of paper.sections) {
          ensurePageSpace(42);
          doc.font("Helvetica-Bold").fontSize(10).fillColor("#1E40AF");
          doc.text(section.title, leftX, curY, { width: pageWidth });
          curY += 16;

          for (const q of section.questions) {
            const ansText = q.correctAnswer ? `Answer: ${q.correctAnswer}` : "";
            const guideText = q.markingGuidance
              ? `Marking Scheme: ${q.markingGuidance}`
              : "";
            doc.font("Helvetica").fontSize(8.8);
            const ansH = ansText
              ? doc.heightOfString(ansText, { width: pageWidth - 20 }) + 2
              : 0;
            const guideH = guideText
              ? doc.heightOfString(guideText, { width: pageWidth - 20 }) + 2
              : 0;
            const blockH = 16 + ansH + guideH + 6;

            ensurePageSpace(blockH);
            doc.font("Helvetica-Bold").fontSize(9).fillColor("#0F172A");
            doc.text(
              `Q${q.questionNumber} [${q.marks} Marks · ${q.difficulty} · ${q.bloomLevel}]`,
              leftX,
              curY,
              { width: pageWidth }
            );
            curY += 14;
            if (ansText) {
              doc.font("Helvetica-Bold").fontSize(8.8).fillColor("#047857");
              doc.text(ansText, leftX + 12, curY, { width: pageWidth - 20 });
              curY += ansH;
            }
            if (guideText) {
              doc.font("Helvetica").fontSize(8.8).fillColor("#334155");
              doc.text(guideText, leftX + 12, curY, { width: pageWidth - 20 });
              curY += guideH;
            }
            curY += 5;
          }
          curY += 6;
        }
      }

      // --- 5. PAGE FOOTERS (Strictly zero extra page breaks!) ---
      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0;
        doc
          .font("Helvetica")
          .fontSize(8.5)
          .fillColor("#64748B")
          .text(
            `${paper.header.subject} · ${paper.header.setLabel}   |   Page ${i + 1} of ${range.count}`,
            leftX,
            doc.page.height - 28,
            { width: pageWidth, align: "center", lineBreak: false }
          );
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function exportPaperToDocxBuffer(
  paper: QuestionPaperContent,
  options: ExportOptions = {}
): Promise<Buffer> {
  const showBloom = Boolean(options.includeBloom || options.includeMetadataTags);
  const showDifficultyAndTopic = Boolean(options.includeMetadataTags);
  const children: Array<Paragraph | Table> = [];

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: paper.header.institutionName.toUpperCase(),
          bold: true,
          size: 28,
          color: "0F172A",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: paper.header.examName,
          bold: true,
          size: 23,
          color: "1E293B",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `${paper.header.subject}${paper.header.academicTerm ? ` | ${paper.header.academicTerm}` : ""}`,
          bold: true,
          size: 21,
          color: "1D4ED8",
        }),
      ],
    })
  );

  // Header metadata table
  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `Paper Set: ${paper.header.setLabel || "Set A"}`,
                    bold: true,
                    size: 19,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `Duration: ${formatDuration(paper.header.durationMinutes)}`,
                    bold: true,
                    size: 19,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `Maximum Marks: ${paper.header.totalMarks}`,
                    bold: true,
                    size: 19,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
  children.push(metaTable);

  if (paper.generalInstructions && paper.generalInstructions.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 180, after: 60 },
        children: [
          new TextRun({
            text: "GENERAL INSTRUCTIONS:",
            bold: true,
            size: 19,
            color: "0F172A",
          }),
        ],
      })
    );
    paper.generalInstructions.forEach((inst, i) => {
      children.push(
        new Paragraph({
          spacing: { after: 40 },
          indent: { left: 240 },
          children: [
            new TextRun({
              text: `${i + 1}. ${inst}`,
              size: 18,
              color: "334155",
            }),
          ],
        })
      );
    });
  }

  for (const section of paper.sections) {
    const secMarks = section.questions.reduce((s, q) => s + q.marks, 0);
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 50 },
        children: [
          new TextRun({
            text: `${section.title}   [${secMarks} Marks]`,
            bold: true,
            size: 21,
            color: "0F172A",
          }),
        ],
      })
    );
    if (section.description) {
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({
              text: section.description,
              italics: true,
              size: 17,
              color: "475569",
            }),
          ],
        })
      );
    }

    const headerCells: TableCell[] = [
      new TableCell({
        width: { size: 9, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, fill: "1E293B" },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: "Q. No.", bold: true, size: 18, color: "FFFFFF" }),
            ],
          }),
        ],
      }),
      new TableCell({
        width: { size: showBloom ? 65 : 79, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, fill: "1E293B" },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: "Question", bold: true, size: 18, color: "FFFFFF" }),
            ],
          }),
        ],
      }),
    ];

    if (showBloom) {
      headerCells.push(
        new TableCell({
          width: { size: 14, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: "1E293B" },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({ text: "Bloom's", bold: true, size: 18, color: "FFFFFF" }),
              ],
            }),
          ],
        })
      );
    }

    headerCells.push(
      new TableCell({
        width: { size: 12, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, fill: "1E293B" },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: "Marks", bold: true, size: 18, color: "FFFFFF" }),
            ],
          }),
        ],
      })
    );

    const qRows = section.questions.map((q) => {
      const qParagraphs: Paragraph[] = [
        new Paragraph({
          spacing: { after: 50 },
          children: [new TextRun({ text: q.text, size: 19 })],
        }),
      ];

      if (showDifficultyAndTopic) {
        qParagraphs.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: `[${q.difficulty} · ${q.unitOrTopic}]`,
                size: 16,
                color: "64748B",
              }),
            ],
          })
        );
      }

      if (q.type === "MCQ" && q.options && q.options.length > 0) {
        q.options.forEach((opt, idx) => {
          const letter = String.fromCharCode(97 + idx);
          qParagraphs.push(
            new Paragraph({
              indent: { left: 260 },
              spacing: { after: 25 },
              children: [
                new TextRun({
                  text: `(${letter}) ${opt}`,
                  size: 18,
                  color: "334155",
                }),
              ],
            })
          );
        });
      }

      const rowCells: TableCell[] = [
        new TableCell({
          width: { size: 9, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.TOP,
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
          },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({ text: `Q${q.questionNumber}`, bold: true, size: 19 }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: showBloom ? 65 : 79, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.TOP,
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
          },
          children: qParagraphs,
        }),
      ];

      if (showBloom) {
        rowCells.push(
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.TOP,
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: q.bloomLevel || "—",
                    bold: true,
                    size: 17,
                    color: "1E40AF",
                  }),
                ],
              }),
            ],
          })
        );
      }

      rowCells.push(
        new TableCell({
          width: { size: 12, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.TOP,
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
          },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: `${q.marks}`,
                  bold: true,
                  size: 19,
                  color: "0F172A",
                }),
              ],
            }),
          ],
        })
      );

      return new TableRow({ children: rowCells });
    });

    if (qRows.length > 0) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [new TableRow({ children: headerCells, tableHeader: true }), ...qRows],
        })
      );
    }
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
            size: 26,
            color: "0F172A",
          }),
        ],
      })
    );

    for (const section of paper.sections) {
      children.push(
        new Paragraph({
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: section.title,
              bold: true,
              size: 21,
              color: "1E40AF",
            }),
          ],
        })
      );

      for (const q of section.questions) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: `Q${q.questionNumber} [${q.marks} Marks · ${q.difficulty} · ${q.bloomLevel}]`,
                bold: true,
                size: 19,
              }),
            ],
          })
        );
        if (q.correctAnswer) {
          children.push(
            new Paragraph({
              indent: { left: 240 },
              spacing: { after: 30 },
              children: [
                new TextRun({
                  text: `Answer: ${q.correctAnswer}`,
                  bold: true,
                  size: 18,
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
              spacing: { after: 80 },
              children: [
                new TextRun({
                  text: `Marking Guidance: ${q.markingGuidance}`,
                  size: 18,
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
