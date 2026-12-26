<div align="center">

# CareerNavigate

**An AI-Powered Career Guidance and Employability Development Platform**

[![React](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![React Router](https://img.shields.io/badge/React_Router-v7-CA4245?style=for-the-badge&logo=react-router&logoColor=white)](https://reactrouter.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Puter.js](https://img.shields.io/badge/Puter.js-v2-181758?style=for-the-badge)](https://puter.com/)

</div>

---

## Table of Contents

- [Project Overview](#project-overview)
- [Core Modules](#core-modules)
- [Technology Stack](#technology-stack)
- [Application Architecture](#application-architecture)
- [Installation and Local Setup](#installation-and-local-setup)
- [Usage Guide](#usage-guide)
- [Future Enhancements](#future-enhancements)
- [Author and License](#author-and-license)

---

## Project Overview

**CareerNavigate** is an AI-powered career development platform designed to help students, fresh graduates, career switchers, and job seekers improve their employability through personalized career guidance, resume analysis, resume building, cover letter generation, and career roadmap planning.

### Problem Addressed
Many job seekers struggle with three disconnected challenges:
1. Knowing which skills to learn next and in what order for a target career.
2. Translating their background into clean, ATS-friendly resumes and tailored cover letters.
3. Understanding why their existing resume is rejected by Applicant Tracking Systems (ATS) or missing key role requirements.

### How CareerNavigate Helps
CareerNavigate brings these workflows into one unified web application powered by **GPT-4o** (via Puter.js), client-side PDF parsing, and cloud-persisted user storage—guiding users from career exploration through application readiness.

---

## Core Modules

### A. Pathfinder – AI Career Roadmap Builder (`/compass`)
- **Conversational Career Guidance:** Understands a user's current skills, background, goals, and available study time by asking one focused question at a time and clarifying ambiguous responses before recommending a path.
- **Personalized Roadmap Generation:** Produces structured, prerequisite-ordered learning stages (`:::ROADMAP` JSON) with stage durations, learning objectives, topic tags, hands-on project ideas, expected outcomes, and targeted Google learning-resource search links.
- **Follow-Up Context & Persistence:** Supports iterative roadmap updates (e.g., skipping known skills or adjusting study hours) and automatically saves conversations per authenticated user in Puter KV (`careernavigate_pathfinder_chats:${userId}`).
- **History Management:** Includes a collapsible desktop sidebar and mobile slide-out drawer to start new chats, reopen previous roadmaps, rename conversations, and delete chats with confirmation.

### B. Resume Builder (`/builder`)
- **Multi-Section Editor:** Supports Personal Details (with optional custom contact fields), Education, Experience, Projects, Skills (customizable categories), Certifications, Awards, and user-defined Custom Sections.
- **Drag-and-Drop Reordering & Dynamic Entries:** Reorder resume sections via drag handles and add, edit, remove, or reorder entries and bullet points.
- **ATS-Friendly Single-Column Template & Live Preview:** Renders a clean Times New Roman A4 layout with empty-field hiding, URL sanitization (`http://`/`https://` only), and a page-count warning if content is estimated to exceed two pages.
- **Multi-Resume Cloud Persistence & PDF Export:** Create, switch between, save, and delete multiple resumes independently per user (`careernavigate_resume_data:${userId}`), and export to PDF via browser print layout.

### C. Cover Letter Generator (`/builder`)
- **Independent Workspace:** Operates independently from Resume Builder state and storage (`careernavigate_cover_letters:${userId}`).
- **AI-Assisted Drafting:** Generates tailored cover letters using GPT-4o from the user's entered contact details, background highlights, target job title, company name, optional hiring manager/address, editable letter date, and job description.
- **Editing, Management & Export:** Save, switch, edit, regenerate, and delete multiple cover letters; copy text to clipboard; download as `.txt`; or export a formatted PDF.

### D. AI Resume Analyzer & Career Command Center (`/upload`, `/resume/:id`)
- **PDF Upload & Processing:** Drag-and-drop PDF upload (`react-dropzone`) with client-side PDF-to-image conversion (`pdfjs-dist`) and cloud file storage (`puter.fs`).
- **ATS & Content Evaluation:** Analyzes uploaded resumes against a target company, job title, and job description to generate an overall score and category scores for **ATS Compatibility**, **Tone & Style**, **Content**, **Structure**, and **Skills**, along with actionable good/improve tips.
- **Skill Gap Analysis:** Highlights skills found on the resume versus missing skills, linking missing skills to verified Coursera course pages (with free audit/preview access labels and a Coursera catalog fallback for unmapped skills), YouTube tutorials, and documentation searches.
- **Career Command Center Extras (`/resume/:id`):** Includes an AI Career Assistant chatbot scoped to the analyzed resume (`Chatbot`), a LinkedIn Profile Optimizer (`LinkedInOptimizer`), Career Path suggestions (`CareerPath`), and live Job Recommendations (`JobRecommendations` backed by `/api/jobs`).

### E. Authentication & Analysis History (`/auth`, `/`, `/wipe`)
- **Puter.js Authentication:** Client-side authentication via Puter.js v2 managed in Zustand (`usePuterStore`) with `ProtectedRoute` guards and safe internal redirect handling (`?next=`).
- **Analysis History Sidebar:** Access previously analyzed resumes from the homepage **My History** drawer, plus an app storage management view at `/wipe`.

---

## Technology Stack

| Layer | Technologies Used |
|---|---|
| **Frontend** | React 19, TypeScript 5.8, React Router v7 |
| **Styling** | Tailwind CSS v4, `tw-animate-css`, `clsx`, `tailwind-merge` |
| **State Management** | Zustand (`usePuterStore`) |
| **Build & Server** | Vite 6, `@react-router/node`, `@react-router/serve` (SSR) |
| **AI Integration** | Puter.js v2 AI (`gpt-4o` for Pathfinder, Resume Analysis, Cover Letters, Assistant, LinkedIn Optimizer, Career Path) |
| **Authentication & Storage** | Puter.js v2 Auth, Puter FS (uploaded resume PDFs & preview images), Puter KV (user-scoped JSON persistence — no external SQL/NoSQL database) |
| **PDF & File Handling** | `pdfjs-dist`, `react-dropzone`, browser print-to-PDF layout |
| **Job Search API** | Server resource route (`/api/jobs`) integrating SerpAPI Google Jobs |

---

## Application Architecture

```text
CareerNavigate1-main/
├── app/
│   ├── components/          # Reusable UI and Career Command Center modules
│   │   ├── AppHeader.tsx    # Shared navigation header across feature routes
│   │   ├── ATS.tsx          # ATS score & improvement tips view
│   │   ├── CareerPath.tsx   # Career trajectory suggestions
│   │   ├── Chatbot.tsx      # Context-aware resume Q&A assistant
│   │   ├── Details.tsx      # Section-by-section resume feedback accordion
│   │   ├── FileUploader.tsx # PDF drag-and-drop uploader
│   │   ├── HistorySidebar.tsx
│   │   ├── JobRecommendations.tsx
│   │   ├── LinkedInOptimizer.tsx
│   │   ├── LogoutButton.tsx
│   │   ├── ProtectedRoute.tsx
│   │   └── SkillGap.tsx     # Found/missing skills + verified Coursera course cards
│   ├── lib/
│   │   ├── courseraCourses.ts # Verified Coursera course catalog & matcher
│   │   ├── pdf2img.ts       # Client-side PDF rendering via pdfjs-dist
│   │   ├── puter.ts         # Zustand store wrapping Puter Auth, FS, AI, and KV
│   │   ├── ui.ts            # Shared UI class tokens
│   │   └── utils.ts
│   ├── routes/
│   │   ├── api.jobs.ts      # Server POST endpoint querying SerpAPI with rate limiting
│   │   ├── auth.tsx         # Puter sign-in & safe redirect page (/auth)
│   │   ├── builder.tsx      # Resume Builder & Cover Letter Generator (/builder)
│   │   ├── compass.tsx      # Pathfinder AI & persistent chat history (/compass)
│   │   ├── home.tsx         # Protected homepage & history drawer (/)
│   │   ├── resume.tsx       # Career Command Center (/resume/:id)
│   │   ├── upload.tsx       # Resume Analyzer upload & AI analysis (/upload)
│   │   └── wipe.tsx         # Puter FS & KV cleanup utility (/wipe)
│   ├── app.css              # Tailwind v4 theme & base styles
│   ├── root.tsx             # App shell, Puter.js v2 script, store initialization
│   └── routes.ts            # React Router route configuration
├── constants/               # Resume analysis prompt & feedback JSON schema
├── public/                  # Static icons, images, and pdf.worker.min.mjs
├── types/                   # TypeScript definitions for Puter.js & app models
├── package.json
├── react-router.config.ts
├── tsconfig.json
└── vite.config.ts
```

### Data & Control Flow
1. **Startup & Auth:** `app/root.tsx` loads `https://js.puter.com/v2/` and calls `usePuterStore().init()`. `ProtectedRoute` verifies authentication before rendering protected routes, redirecting unauthenticated users to `/auth?next=...`.
2. **AI & Cloud Storage:** Client routes call `ai.chat(..., { model: 'gpt-4o' })`, `fs.upload`, and `kv.get` / `kv.set` directly through Puter.js. Each feature uses isolated, user-scoped KV keys (`careernavigate_pathfinder_chats:${userId}`, `careernavigate_resume_data:${userId}`, `careernavigate_cover_letters:${userId}`, and `resume:${uuid}`).
3. **Job Recommendations API:** `/api/jobs` validates POST requests (same-origin check and per-IP rate limiting) and queries SerpAPI using `process.env.SERPAPI_API_KEY`.

---

## Installation and Local Setup

### Prerequisites
- **Node.js** 20+ and **npm**
- A **Puter** account (for signing in to use Puter AI, FS, and KV features in the browser)
- Optional: A **SerpAPI** API key (required only for live job listings in the Job Finder feature)

### 1. Clone the Repository
```bash
git clone https://github.com/RamyaChinnapattu/CareerNavigate.git
cd CareerNavigate
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Create a `.env` file in the project root if you want to enable live job search via `/api/jobs`:

```env
SERPAPI_API_KEY=your_serpapi_api_key_here
```

> **Note:** Puter.js v2 authentication, AI (`gpt-4o`), file storage, and KV storage run client-side through the user's Puter session and do not require environment keys. Never commit real `.env` secrets to version control.

### 4. Start the Development Server
```bash
npm run dev
```
The application will be available at `http://localhost:5173`.

### 5. Type-Check and Production Build
```bash
npm run typecheck
npm run build
npm run start
```

---

## Usage Guide

1. **Sign In:** Open the app and log in with your Puter account on `/auth`. You will be redirected to the CareerNavigate homepage (`/`).
2. **Explore Career Roadmaps (Pathfinder):** Click **Pathfinder** (`/compass`) to chat with Pathfinder AI, answer clarifying questions about your background and study time, generate a visual roadmap, and manage saved conversations in the history sidebar.
3. **Build Resumes & Cover Letters:** Click **Resume Builder** (`/builder`) to create, reorder, save, and export resumes to PDF, or switch to the **Cover Letter** tab to draft, edit, save, copy, or export cover letters independently.
4. **Analyze an Existing Resume:** Click **Resume Analyzer** (`/upload`), enter the target company, job title, and job description, upload your PDF resume, and inspect your ATS score, section review, skill gaps, course links, and job matches in the Career Command Center (`/resume/:id`).
5. **Revisit Past Analyses:** Use **My History** in the top-right corner of the homepage to reopen previously analyzed resumes.

---

## Future Enhancements

The following items are proposed future improvements and are **not** currently implemented:
- Multiple selectable resume templates beyond the current single-column ATS template.
- Direct server-side PDF rendering export independent of browser print dialogs.
- Automated end-to-end browser test suite covering authenticated Puter.js workflows.
- Expanded verified course catalog coverage across additional niche technical and non-technical domains.

---

## Author and License

- **Developer:** Ramya Chinnapattu
- **GitHub:** [https://github.com/RamyaChinnapattu](https://github.com/RamyaChinnapattu)
- **Repository:** [https://github.com/RamyaChinnapattu/CareerNavigate](https://github.com/RamyaChinnapattu/CareerNavigate)

### License
Copyright © 2025 Ramya Chinnapattu. **All rights reserved.**  
As specified in [LICENSE](LICENSE), this project is provided for viewing and learning purposes only. Copying, modifying, or using this code for commercial or personal projects without explicit permission is prohibited.
