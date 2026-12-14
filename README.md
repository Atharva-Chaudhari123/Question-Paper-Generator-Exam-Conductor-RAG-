# AI Question Paper Generator

A specialized, syllabus-grounded examination paper creation platform for teachers built with **Next.js (App Router, TypeScript, Tailwind CSS)**, **Neon PostgreSQL (`@neondatabase/serverless`)**, **Hybrid RAG**, and **Google Gemini API**.

## Core Capabilities

1. **Study Materials & RAG Library (`/materials`)**
   - Upload **PDF**, **DOCX**, and **TXT** syllabi, textbooks, and lecture notes.
   - Extracts raw text, splits into overlapping unit-aware chunks, and indexes with Gemini embeddings (`gemini-embedding-001`) + BM25 keyword fallback in Neon PostgreSQL.
   - Supports inspecting extracted RAG chunks, replacing files, and deleting materials.

2. **Question Paper Generator (`/generator`)**
   - Configure subject, exam name, institution, set label, duration, and target total marks.
   - Dynamic section builder (`MCQ`, `Short Answer`, `Long Answer`, `Case Study`) with live marks verification.
   - Difficulty allocation (`Easy`, `Medium`, `Hard`), optional **Bloom's Taxonomy** levels, unit/topic selection, and RAG source selection.

3. **AI Generation Workspace (`/papers/[id]/workspace`)**
   - **Left Panel — AI Co-Author Chat**: Modify difficulty, add/remove questions, swap topics, or regenerate via natural-language instructions.
   - **Right Panel — Editable Paper Canvas**: Edit headers, question stems, marks, MCQ options, marking guidance, reorder/add/delete questions, inspect RAG source citations, and approve individual questions.

4. **Review & Validation (`/papers/[id]/review`)**
   - Deterministic validation engine clearly separating **Blocking Errors** (marks mismatch, empty sections, missing MCQ options/answers, near-duplicate questions) from **Warnings** (difficulty imbalance, uncovered units, unapproved questions).
   - Section marks, difficulty distribution, unit coverage matrix, and pairwise duplicate detection.
   - Explicit teacher approval gate before official export.

5. **My Question Papers & Export (`/papers`)**
   - Search and filter papers (`Draft`, `Under Review`, `Approved`), duplicate existing papers into new sets (`Set B`, `Set C`), and export professionally formatted **PDF** (`pdfkit`) and **Word (.docx)** (`docx`) files with optional Teacher Answer Key & Marking Guidance.

6. **Profile & Settings (`/settings`)**
   - Manage faculty profile, default exam instructions, and application preferences.
   - Auth-ready schema (`teacher_id` scoping across all tables) prepared for drop-in authentication.

## Getting Started

```bash
npm install
cp .env.example .env.local
# Add your Neon DATABASE_URL in .env.local (and in Vercel Environment Variables)
# Users can configure their own Gemini API key in /settings (or set GEMINI_API_KEY)
npm run dev
```

Open `http://localhost:3000`.
