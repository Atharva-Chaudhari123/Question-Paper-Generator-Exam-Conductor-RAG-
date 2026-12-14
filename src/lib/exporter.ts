import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import PDFDocument from "pdfkit";
import { QuestionPaperContent } from "./types";

export interface ExportOptions {
  includeAnswerKey?: boolean;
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
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margins: { top: 52, bottom: 56, left: 52, right: 52 },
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

      const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
      const leftX = doc.page.margins.left;
      const rightX = doc.page.width - doc.page.margins.right;

      const ensureSpace = (neededHeight: number) => {
        if (doc.y + neededHeight > doc.page.height - doc.page.margins.bottom - 20) {
          doc.addPage();
        }
      };

      // Academic Header
      doc
        .font("Helvetica-Bold")
        .fontSize(14)
        .fillColor("#0F172A")
        .text(paper.header.institutionName.toUpperCase(), { align: "center" });

      doc
        .moveDown(0.2)
        .font("Helvetica-Bold")
        .fontSize(11.5)
        .fillColor("#1E293B")
        .text(paper.header.examName, { align: "center" });

      doc
        .moveDown(0.15)
        .font("Helvetica-Bold")
        .fontSize(10.5)
        .fillColor("#2563EB")
        .text(
          `${paper.header.subject}${paper.header.academicTerm ? `  |  ${paper.header.academicTerm}` : ""}`,
          { align: "center" }
        );

      doc.moveDown(0.5);

      // Meta row: Set | Time | Max Marks
      const metaY = doc.y;
      doc
        .moveTo(leftX, metaY)
        .lineTo(rightX, metaY)
        .lineWidth(1)
        .strokeColor("#CBD5E1")
        .stroke();

      doc.y = metaY + 7;
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#0F172A");
      doc.text(`Paper Set: ${paper.header.setLabel || "Set A"}`, leftX, doc.y, {
        width: pageWidth / 3,
        continued: false,
      });
      doc.y = metaY + 7;
      doc.text(
        `Time Allowed: ${formatDuration(paper.header.durationMinutes)}`,
        leftX + pageWidth / 3,
        doc.y,
        { width: pageWidth / 3, align: "center" }
      );
      doc.y = metaY + 7;
      doc.text(
        `Maximum Marks: ${paper.header.totalMarks}`,
        leftX + (2 * pageWidth) / 3,
        doc.y,
        { width: pageWidth / 3, align: "right" }
      );

      const postMetaY = metaY + 24;
      doc
        .moveTo(leftX, postMetaY)
        .lineTo(rightX, postMetaY)
        .lineWidth(1.2)
        .strokeColor("#0F172A")
        .stroke();
      doc.y = postMetaY + 12;

      // General Instructions
      if (paper.generalInstructions && paper.generalInstructions.length > 0) {
        doc
          .font("Helvetica-Bold")
          .fontSize(9.5)
          .fillColor("#0F172A")
          .text("General Instructions:");
        doc.moveDown(0.2);
        doc.font("Helvetica").fontSize(9).fillColor("#334155");
        paper.generalInstructions.forEach((inst, i) => {
          doc.text(`${i + 1}. ${inst}`, { indent: 8, lineGap: 2 });
        });
        doc.moveDown(0.8);
      }

      // Sections & Questions
      for (const section of paper.sections) {
        ensureSpace(55);
        const secY = doc.y;
        doc
          .rect(leftX, secY, pageWidth, 22)
          .fillAndStroke("#F1F5F9", "#CBD5E1");
        doc
          .font("Helvetica-Bold")
          .fontSize(10.5)
          .fillColor("#0F172A")
          .text(section.title, leftX + 8, secY + 5, {
            width: pageWidth - 110,
          });
        const secMarks = section.questions.reduce((s, q) => s + q.marks, 0);
        doc.text(`[${secMarks} Marks]`, rightX - 95, secY + 5, {
          width: 87,
          align: "right",
        });

        doc.y = secY + 26;
        if (section.description) {
          doc
            .font("Helvetica-Oblique")
            .fontSize(8.8)
            .fillColor("#475569")
            .text(section.description, leftX, doc.y);
          doc.moveDown(0.45);
        }

        for (const q of section.questions) {
          ensureSpace(q.type === "MCQ" ? 75 : 46);
          const qStartY = doc.y;

          const questionLabel = `Q${q.questionNumber}.`;
          const marksText = `[${q.marks} ${q.marks === 1 ? "Mark" : "Marks"}]`;

          doc.font("Helvetica-Bold").fontSize(10).fillColor("#0F172A");
          doc.text(questionLabel, leftX, qStartY, { width: 28 });

          doc.font("Helvetica").fontSize(10).fillColor("#0F172A");
          doc.text(q.text, leftX + 28, qStartY, {
            width: pageWidth - 95,
            lineGap: 2.5,
          });
          const afterTextY = doc.y;

          doc
            .font("Helvetica-Bold")
            .fontSize(9.5)
            .fillColor("#1E293B")
            .text(marksText, rightX - 62, qStartY, {
              width: 62,
              align: "right",
            });

          doc.y = Math.max(afterTextY, qStartY + 14) + 3;

          if (options.includeMetadataTags) {
            doc
              .font("Helvetica")
              .fontSize(8)
              .fillColor("#64748B")
              .text(
                `[${q.difficulty} · ${q.bloomLevel} · ${q.unitOrTopic}]`,
                leftX + 28,
                doc.y
              );
            doc.moveDown(0.2);
          }

          if (q.type === "MCQ" && q.options && q.options.length > 0) {
            doc.font("Helvetica").fontSize(9.5).fillColor("#334155");
            q.options.forEach((opt, optIdx) => {
              const letter = String.fromCharCode(97 + optIdx);
              doc.text(`(${letter}) ${opt}`, leftX + 36, doc.y, {
                width: pageWidth - 48,
                lineGap: 1.5,
              });
            });
          }

          doc.moveDown(0.55);
        }

        doc.moveDown(0.4);
      }

      // Optional Answer Key & Marking Guidance
      if (options.includeAnswerKey) {
        doc.addPage();
        doc
          .font("Helvetica-Bold")
          .fontSize(13)
          .fillColor("#0F172A")
          .text("TEACHER ANSWER KEY & MARKING GUIDANCE", { align: "center" });
        doc
          .moveDown(0.2)
          .font("Helvetica")
          .fontSize(9.5)
          .fillColor("#475569")
          .text(`${paper.header.subject} — ${paper.header.examName} (${paper.header.setLabel})`, {
            align: "center",
          });
        doc.moveDown(0.8);

        for (const section of paper.sections) {
          ensureSpace(40);
          doc
            .font("Helvetica-Bold")
            .fontSize(10.5)
            .fillColor("#1E40AF")
            .text(section.title);
          doc.moveDown(0.3);

          for (const q of section.questions) {
            ensureSpace(36);
            doc
              .font("Helvetica-Bold")
              .fontSize(9.5)
              .fillColor("#0F172A")
              .text(
                `Q${q.questionNumber} [${q.marks} Marks · ${q.difficulty} · ${q.bloomLevel}]`
              );
            if (q.correctAnswer) {
              doc
                .font("Helvetica-Bold")
                .fontSize(9)
                .fillColor("#047857")
                .text(`Answer: ${q.correctAnswer}`, { indent: 12 });
            }
            if (q.markingGuidance) {
              doc
                .font("Helvetica")
                .fontSize(9)
                .fillColor("#334155")
                .text(`Marking Scheme: ${q.markingGuidance}`, { indent: 12 });
            }
            doc.moveDown(0.45);
          }
          doc.moveDown(0.3);
        }
      }

      // Page footers
      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(i);
        doc
          .font("Helvetica")
          .fontSize(8.5)
          .fillColor("#64748B")
          .text(
            `${paper.header.subject} · ${paper.header.setLabel}   |   Page ${i + 1} of ${range.count}`,
            leftX,
            doc.page.height - 36,
            { width: pageWidth, align: "center" }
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
          color: "2563EB",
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
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
              bottom: { style: BorderStyle.SINGLE, size: 8, color: "0F172A" },
              left: { style: BorderStyle.NONE },
              right: { style: BorderStyle.NONE },
            },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `Paper Set: ${paper.header.setLabel || "Set A"}`,
                    bold: true,
                    size: 20,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
              bottom: { style: BorderStyle.SINGLE, size: 8, color: "0F172A" },
              left: { style: BorderStyle.NONE },
              right: { style: BorderStyle.NONE },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `Duration: ${formatDuration(paper.header.durationMinutes)}`,
                    bold: true,
                    size: 20,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" },
              bottom: { style: BorderStyle.SINGLE, size: 8, color: "0F172A" },
              left: { style: BorderStyle.NONE },
              right: { style: BorderStyle.NONE },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `Maximum Marks: ${paper.header.totalMarks}`,
                    bold: true,
                    size: 20,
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
        spacing: { before: 200, after: 80 },
        children: [
          new TextRun({
            text: "General Instructions:",
            bold: true,
            size: 20,
            color: "0F172A",
          }),
        ],
      })
    );
    paper.generalInstructions.forEach((inst, i) => {
      children.push(
        new Paragraph({
          spacing: { after: 50 },
          indent: { left: 260 },
          children: [
            new TextRun({
              text: `${i + 1}. ${inst}`,
              size: 19,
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
        spacing: { before: 260, after: 60 },
        children: [
          new TextRun({
            text: `${section.title}   [${secMarks} Marks]`,
            bold: true,
            size: 22,
            color: "0F172A",
          }),
        ],
      })
    );
    if (section.description) {
      children.push(
        new Paragraph({
          spacing: { after: 120 },
          children: [
            new TextRun({
              text: section.description,
              italics: true,
              size: 18,
              color: "475569",
            }),
          ],
        })
      );
    }

    const qRows = section.questions.map((q) => {
      const qParagraphs: Paragraph[] = [
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: `Q${q.questionNumber}. `,
              bold: true,
              size: 20,
            }),
            new TextRun({
              text: q.text,
              size: 20,
            }),
          ],
        }),
      ];

      if (options.includeMetadataTags) {
        qParagraphs.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: `[${q.difficulty} · ${q.bloomLevel} · ${q.unitOrTopic}]`,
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
              indent: { left: 320 },
              spacing: { after: 30 },
              children: [
                new TextRun({
                  text: `(${letter}) ${opt}`,
                  size: 19,
                  color: "334155",
                }),
              ],
            })
          );
        });
      }

      return new TableRow({
        children: [
          new TableCell({
            width: { size: 86, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE },
              bottom: { style: BorderStyle.SINGLE, size: 2, color: "E2E8F0" },
              left: { style: BorderStyle.NONE },
              right: { style: BorderStyle.NONE },
            },
            children: qParagraphs,
          }),
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE },
              bottom: { style: BorderStyle.SINGLE, size: 2, color: "E2E8F0" },
              left: { style: BorderStyle.NONE },
              right: { style: BorderStyle.NONE },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `[${q.marks} ${q.marks === 1 ? "Mark" : "Marks"}]`,
                    bold: true,
                    size: 19,
                    color: "1E293B",
                  }),
                ],
              }),
            ],
          }),
        ],
      });
    });

    if (qRows.length > 0) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: qRows,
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
