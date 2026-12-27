# CareerNavigate – Complete AI Response Quality and Resume Grounding Audit

**Project:** CareerNavigate (`CareerNavigate1-main`)  
**Audit Date:** 2026-12-27  
**Scope:** Strictly read-only technical audit of PDF extraction, resume grounding, AI prompts, response validation, and hallucination risks across all 7 AI-powered features. No source code, prompts, dependencies, or UI files were modified.

---

## Table of Contents
- [Executive Summary](#executive-summary)
- [Part 1 – Resume Upload and Extraction](#part-1--resume-upload-and-extraction)
- [Part 2 – Audit of All Seven AI Features](#part-2--audit-of-all-seven-ai-features)
- [Part 3 – AI Prompt and Context Inspection](#part-3--ai-prompt-and-context-inspection)
- [Part 4 – Resume Grounding and Hallucination Checks](#part-4--resume-grounding-and-hallucination-checks)
- [Part 5 – Feature Quality Test Cases](#part-5--feature-quality-test-cases)
- [Part 6 – Accuracy and Reliability Assessment](#part-6--accuracy-and-reliability-assessment)
- [Part 7 – Prioritized Minimum Necessary Recommendations](#part-7--prioritized-minimum-necessary-recommendations)

---

## Executive Summary

CareerNavigate uses **Puter.js v2** (`gpt-4o`, `gpt-4o-mini`, and default model) across `/upload` and the 7 Career Command Center views in `/resume/:id`.

**Core Finding (`VERIFIED FROM SOURCE CODE`):**
- During initial analysis on `/upload`, **text-based PDFs** have all pages extracted via `pdfjs-dist` (`extractTextFromPdf`) and passed in full to `gpt-4o`.
- However, **two architectural gaps severely weaken downstream resume grounding**:
  1. **Scanned/image PDFs are not blocked:** When `extractTextFromPdf` returns empty or `< 50` characters, `upload.tsx:46-50` only logs a warning and **still sends the near-empty text to `gpt-4o`**, inviting hallucinated analysis.
  2. **Extracted `resumeText` is discarded after `/upload`:** `upload.tsx:55-63` does **not** save `resumeText` into Puter KV (`resume:${uuid}`). Consequently, **LinkedIn Optimizer** and **Career Path** never see the actual resume text (only the `feedback` summary JSON), and **LinkedIn Optimizer** reads a non-existent `feedback.job_title` field.

---

## Part 1 – Resume Upload and Extraction

**Files Inspected:** `app/routes/upload.tsx`, `app/lib/pdf2img.ts`, `app/components/FileUploader.tsx`, `app/routes/resume.tsx` (`VERIFIED FROM SOURCE CODE`)

1. **How the uploaded PDF is read:**
   - `FileUploader.tsx` restricts uploads via `react-dropzone` to `application/pdf` (`.pdf`), max `20 MB`.
   - `upload.tsx` uploads the PDF to Puter FS (`fs.upload([file])`), renders page 1 to a PNG (`convertPdfToImage(file)`, `scale: 4`), uploads the PNG, and calls `extractTextFromPdf(file)` (`pdf2img.ts:88-108`) which loops over `1..pdf.numPages` and concatenates `page.getTextContent()` items.
2. **Text extraction vs. images:** `extractTextFromPdf` extracts actual text from text-based PDFs across all pages, while `convertPdfToImage` converts only page 1 into a PNG preview.
3. **Scanned/image-based PDFs:** **Not supported.** No OCR (`img2txt` or Tesseract) is invoked during `/upload`.
4. **Empty or insufficient extraction (`upload.tsx:46-50`):**
   - Checks `if (!resumeText || resumeText.length < 50)`, logs `console.warn(...)`, and **proceeds anyway** to call `ai.chat` with empty/short `resumeText`.
5. **Validation before AI:** None beyond the non-blocking `console.warn`.
6. **Complete vs. partial resume passed:** On `/upload`, the complete extracted `resumeText` is appended to `finalPrompt` (`upload.tsx:70`). After `/upload`, `resumeText` is **not** persisted in `kv.set('resume:${uuid}')` (`upload.tsx:55-65`).
7. **Association & stale/cached data risk:** Each upload generates a fresh `generateUUID()` (`upload.tsx:52`) and reads `kv.get('resume:${id}')` in `resume.tsx:45`, so old resumes are not mixed across IDs. However, `resume.tsx` does not pass `companyName`, `jobTitle`, or `jobDescription` down to any child component.

---

## Part 2 – Audit of All Seven AI Features

### A. AI Career Assistant (`app/components/Chatbot.tsx`)
- **Resume context (`Chatbot.tsx:26-36, 62-79`):** System prompt embeds `JSON.stringify(feedback).slice(0, 3000)`. On the **first user message only** (`messages.length === 2`), it attaches `{ type: "file", puter_path: resumePath }`. Subsequent turns send text history only.
- **Conversation context:** Preserved in local React `messages` state (`role: system | assistant | user`). Not persisted to KV.
- **Grounding & hallucination risk:** The prompt does **not** instruct the AI to rely strictly on resume evidence or admit missing information. If the Puter file attachment is not retained across turns or `feedback` is truncated at 3,000 chars, later turns may generalize or guess missing experience.

### B. LinkedIn Optimizer (`app/components/LinkedInOptimizer.tsx`)
- **Resume source (`LinkedInOptimizer.tsx:25-28`):** Does **not** receive `resumeText` or `resumePath`. Builds `resumeContext` solely from:
  - `feedback?.job_title || 'Professional'`
  - `feedback?.skill_gap?.found_skills?.slice(0, 5).join(', ') || 'General Skills'`
- **Missing `job_title` bug (`VERIFIED FROM SOURCE CODE`):** `AIResponseFormat` in `constants/index.ts` does **not** define `job_title`. Therefore `feedback?.job_title` is **always `undefined`**, defaulting to `'Professional'`. If the user uploaded a resume without a job description, `found_skills` is also empty, reducing `resumeContext` to `'Professional'` + `'General Skills'`.
- **Hallucination risk:** High. Prompts `gpt-4o-mini` to write a "viral, keyword-rich Headline" and an "About story" (`LinkedInOptimizer.tsx:36-40`) without access to the user's education, projects, or work history, and bypasses `usePuterStore` by calling `window.puter.ai.chat` directly.

### C. Job Finder (`app/components/JobRecommendations.tsx` + `app/routes/api.jobs.ts`)
- **External job source:** **Yes**, `POST /api/jobs` calls `https://serpapi.com/search?engine=google_jobs` when `process.env.SERPAPI_API_KEY` is configured (`api.jobs.ts:99-135`), returning up to 10 listings (`title`, `company_name`, `location`, `link`).
- **Matching mechanism (`JobRecommendations.tsx:18-45`):** Sends `JSON.stringify(feedback).slice(0, 1500)` to `gpt-4o` to extract a **single generic 2–3 word title** (defaulting to `"Software Engineer"` if parsing fails), then queries SerpAPI for that title (appending `" internship"` in `intern` mode) with hardcoded `location=India`, `google_domain=google.co.in`, `gl=in`.
- **Grounding & limitations:** Matching does **not** compare individual resume skills, years of experience, or candidate location against job descriptions. Live SerpAPI listings could not be verified without an active key and browser run (`UNABLE TO VERIFY`).

### D. ATS Score Analysis (`app/components/ATS.tsx` + `constants/index.ts` + `upload.tsx`)
- **Score calculation (`constants/index.ts:171-256`):** `overallScore` and all 5 category scores (`ATS`, `toneAndStyle`, `content`, `structure`, `skills`) are **100% LLM-generated** by `gpt-4o` in a single JSON response.
- **Deterministic checks:** **None.** No deterministic parser checks contact info, section headers, keyword density, or math consistency between `overallScore` and category scores.
- **Evidence & consistency:** The prompt does not require quoting resume text or proving keyword matches, and `upload.tsx` performs no post-parse schema/range validation. The same resume can receive varying scores across runs (`SUSPECTED ISSUE`), and this score is **not** equivalent to an employer ATS.

### E. Content Review (`app/components/Details.tsx` + `constants/index.ts`)
- **What is evaluated (`Details.tsx:108-160`):** Displays 4 accordion categories (`toneAndStyle`, `content`, `structure`, `skills`) with 3–4 `tip` + `explanation` pairs each.
- **Section-level coverage:** Does **not** guarantee separate evaluation of Professional Summary, Education, Projects, Internships, Certifications, or Achievements.
- **Grounding:** `upload.tsx` passes full `resumeText`, so `gpt-4o` *can* reference real bullets, but the prompt in `constants/index.ts` lacks explicit rules forbidding invented metrics, responsibilities, or technologies.

### F. Skill Gap Analysis (`app/components/SkillGap.tsx` + `app/lib/courseraCourses.ts` + `constants/index.ts`)
- **Skill identification:** When `jobDescription` is non-empty, `prepareInstructions()` asks `gpt-4o` to populate `skill_gap.found_skills` and `skill_gap.missing_skills`. If `jobDescription` is empty, `skill_gap` is optional (`skill_gap?: ...`) and may be omitted.
- **Equivalent terminology:** No deterministic synonym/alias normalization (e.g., `ReactJS` vs `React`) is performed in code; it relies entirely on `gpt-4o`.
- **Course links (`courseraCourses.ts`):** Maps missing skills against 12 verified `coursera.org/learn/*` courses (HTTP 200 verified in prior check) with honest `Free to Audit / Preview` badges, falling back to `https://www.coursera.org/courses?query=<skill>` for unmapped skills—preventing fabricated course URLs.

### G. Career Path (`app/components/CareerPath.tsx`)
- **Resume context (`CareerPath.tsx:22-30`):** Sends `JSON.stringify(feedback)` (not raw `resumeText`) to `ai.chat(prompt)` with **no model specified**.
- **Prompt & grounding:** Does not pass candidate experience level, education details, or ask for realistic timelines; any role can be suggested based on `feedback` alone.
- **JSON parsing bug (`CareerPath.tsx:45-48`):** Calls `JSON.parse(response.message.content as string)` directly **without stripping markdown fences** (` ```json `). If the model wraps output in backticks, `JSON.parse` throws and the component renders empty (`paths = []`).

---

## Part 3 – AI Prompt and Context Inspection

| Feature | File & Function | Model | Inputs / Resume Fields Passed | Evidence / Anti-Hallucination Rules? | Response Validation & Fallback |
|---|---|---|---|---|---|
| **Resume Analyzer (ATS, Details, SkillGap)** | `upload.tsx` `handleAnalyze` + `constants/index.ts` `prepareInstructions` | `gpt-4o` | Full `resumeText` (text PDFs), `jobTitle`, `jobDescription` | **No** explicit "do not invent" or "cite quote" rule | Strips ` ```json `, extracts `{...}`, `JSON.parse`; no schema/range validation; throws error on invalid JSON |
| **AI Career Assistant** | `Chatbot.tsx` `handleSend` | `gpt-4o` | `feedback` JSON (`slice(0, 3000)`), `resumePath` file on turn 1 only, chat history | **No** | Normalizes string/array content; on error shows generic network message |
| **LinkedIn Optimizer** | `LinkedInOptimizer.tsx` `generateProfile` / `generateNetworking` | `gpt-4o-mini` | `feedback?.job_title` (always missing → `'Professional'`), top 5 `found_skills`, `targetRole` (company input) | **No** | Strips ` ```json `, `JSON.parse`; alerts on error |
| **Job Finder** | `JobRecommendations.tsx` `fetchRealJobs` + `api.jobs.ts` | `gpt-4o` + SerpAPI | `feedback` JSON (`slice(0, 1500)`), `mode` (`job`/`intern`) | Extracts 2–3 word generic title only | Extracts `{...}`, falls back to `"Software Engineer"`; SerpAPI empty → `"No results found."` |
| **Career Path** | `CareerPath.tsx` `fetchCareerPaths` | Default (`ai.chat(prompt)`) | `JSON.stringify(feedback)` | **No** | Raw `JSON.parse` (fails on markdown fences); logs error, renders empty |

---

## Part 4 – Resume Grounding and Hallucination Checks

1. **Can features identify present vs. absent info?** Only `/upload` sees `resumeText` directly (and only for text-based PDFs). Downstream features (`LinkedInOptimizer`, `CareerPath`, `JobRecommendations`) only see `feedback` JSON.
2. **Where fabrication can occur (`VERIFIED FROM SOURCE CODE`):**
   - Scanned PDFs (`resumeText.length < 50`) still invoke `gpt-4o` (`upload.tsx:46-50`).
   - `LinkedInOptimizer` generates headlines/bios from `'Professional'` + `'General Skills'` when `found_skills` is empty.
   - `prepareInstructions` does not forbid inventing metrics or unverified skills in `Details` tips.
3. **Cross-user data leakage:** Resume records are stored in Puter KV (`resume:${uuid}`) under the authenticated user's Puter account, isolating data per Puter account.

---

## Part 5 – Feature Quality Test Cases

*(No live browser or Puter AI calls were executed in this read-only audit; all runtime behavior is marked `NOT TESTED`.)*

| Scenario | Expected Correct Behaviour | Code-Level Readiness | Live Status |
|---|---|---|---|
| 1. Complete resume (edu, skills, projects, internship) | Extracts all pages; analyzes full text; displays grounded scores, tips, and relevant jobs/paths | Extraction works for text PDFs; `LinkedInOptimizer` & `CareerPath` lack raw `resumeText` | **NOT TESTED** |
| 2. Minimal-info resume | Acknowledges sparse content, scores conservatively, avoids inventing projects/experience | Prompt allows low scores but lacks explicit "do not invent" instruction | **NOT TESTED** |
| 3. Scanned PDF (no extractable text) | Aborts with clear message or runs OCR before AI analysis | **FAILS IN CODE**: logs `console.warn` (`upload.tsx:47`) and calls `gpt-4o` anyway | **PARTIAL (Code defect confirmed)** |
| 4. Fresher / no work experience | Evaluates projects/education without expecting senior roles | `CareerPath` has no level guardrail; `JobRecommendations` defaults to `"Software Engineer"` | **NOT TESTED** |
| 5. Missing technical skills | Lists missing skills in `skill_gap.missing_skills` with relevant Coursera links | `courseraCourses.ts` URLs verified HTTP 200; LLM extraction unverified live | **NOT TESTED** |
| 6. Specific target job description | Compares resume against JD for `found_skills` & `missing_skills` | Prompt passes `jobDescription` when provided (`constants/index.ts:238-246`) | **NOT TESTED** |
| 7. Mismatched skills vs target role | Lowers `skills` & `ATS` scores and lists role gaps | Prompt instructs low scores when appropriate, but no deterministic check | **NOT TESTED** |
| 8. Ambiguous/incomplete statements | Flags vague bullets in `Details` without fabricating metrics | Prompt does not forbid fabricated example metrics | **NOT TESTED** |

---

## Part 6 – Accuracy and Reliability Assessment

| AI Feature | Classification | Code-Level Justification |
|---|---|---|
| **AI Career Assistant** | **Partially resume-grounded** | Attaches `resumePath` file on turn 1 (`Chatbot.tsx:64-75`) and truncates `feedback` to 3,000 chars, with no anti-hallucination prompt rules. |
| **LinkedIn Optimizer** | **Mostly generic AI generation** | Never receives `resumeText`; reads non-existent `feedback?.job_title` (`LinkedInOptimizer.tsx:26`); falls back to `'Professional'` / `'General Skills'`. |
| **Job Finder** | **External-data-dependent and unverified** | Calls real SerpAPI via `/api/jobs`, but matches only via a single AI-extracted 2–3 word title and hardcoded India location; live output unverified. |
| **ATS Score Analysis** | **Partially resume-grounded** | Sees full text on `/upload` (when text PDF), but 100% LLM-scored with no deterministic rules, score consistency check, or evidence citations. |
| **Content Review** | **Partially resume-grounded** | Sees full text on `/upload`, but does not enforce section-by-section coverage or prohibit invented metrics. |
| **Skill Gap Analysis** | **Resume-grounded but insufficiently validated** | `found_skills`/`missing_skills` are unvalidated LLM output, paired with a URL-verified Coursera catalog (`courseraCourses.ts`). |
| **Career Path** | **Mostly generic AI generation** | Receives `feedback` JSON only (no raw resume text), specifies no model, and uses fragile raw `JSON.parse` (`CareerPath.tsx:47`). |

---

## Part 7 – Prioritized Minimum Necessary Recommendations

1. **Block/Warn on Unreadable or Scanned PDFs (`app/routes/upload.tsx`):** If `resumeText.trim().length < 50`, stop before calling `ai.chat` and show a clear message asking for a text-based PDF (or use existing `puter.ai.img2txt` on `imageFile.file` as an OCR fallback).
2. **Persist Extracted `resumeText` & `jobTitle` in `resume:${uuid}` (`app/routes/upload.tsx` + `app/routes/resume.tsx`):** Store `resumeText` (or a structured summary) and `jobTitle` in the KV record and pass them to `LinkedInOptimizer`, `CareerPath`, `JobRecommendations`, and `Chatbot` so downstream features are grounded in the actual resume instead of `'Professional'`.
3. **Add Anti-Hallucination & Evidence Rules to Prompts (`constants/index.ts`, `Chatbot.tsx`, `LinkedInOptimizer.tsx`, `CareerPath.tsx`):** Instruct the AI to cite only skills, projects, and roles explicitly present in the resume and never invent metrics or credentials.
4. **Fix `LinkedInOptimizer.tsx` & `CareerPath.tsx`:** Route `LinkedInOptimizer` through `usePuterStore().ai.chat` (instead of `window.puter`), specify `model: 'gpt-4o'` in `CareerPath`, and strip markdown code fences before `JSON.parse` in `CareerPath`.
5. **Validate AI JSON Responses (`upload.tsx`, `CareerPath.tsx`):** Clamp/validate numeric scores (`0–100`) and required arrays (`tips`, `found_skills`, `missing_skills`) before saving to KV.
6. **Make ATS Scoring Transparent:** Clearly label the ATS score in UI/tips as an AI-assisted estimate (not an employer ATS guarantee) and optionally compute `overallScore` deterministically as the weighted/average of the 5 category scores.
7. **Verify Live `/api/jobs` & End-to-End Flows:** Run live authenticated browser tests with real resumes (text PDF, scanned PDF, fresher, mismatched JD) and verify SerpAPI job results.
