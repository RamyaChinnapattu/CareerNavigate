import { useState, useEffect, useRef } from "react";
import { usePuterStore } from "~/lib/puter";
import { ProtectedRoute } from "~/components/ProtectedRoute";
import { AppHeader } from "~/components/AppHeader";
import {
  UI_BTN_DANGER,
  UI_BTN_PILL_ACCENT,
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_CARD,
  UI_INPUT,
  UI_PAGE_BG,
  UI_SUBCARD,
  UI_TEXTAREA,
} from "~/lib/ui";

// --- 1. STRICT DATA MODEL ---
export interface CustomFieldItem {
  id: string;
  label: string;
  value: string;
}

export interface CustomSectionEntry {
  id: string;
  title: string;
  subtitle?: string;
  date?: string;
  description?: string;
  bullets: string[];
}

export interface CustomSection {
  id: string;
  title: string;
  entries: CustomSectionEntry[];
}

export const DEFAULT_SECTION_ORDER = [
  "personal",
  "education",
  "skills",
  "experience",
  "projects",
  "certifications",
  "awards",
] as const;

export interface ResumeData {
  personal: {
    fullName: string;
    email: string;
    phone: string;
    linkedin: string;
    github: string;
    location: string;
    website?: string;
    summary: string;
    customContacts?: CustomFieldItem[];
  };
  education: {
    id: string;
    school: string;
    degree: string;
    major: string;
    graduationDate: string;
    gpa?: string;
    location?: string;
    customFields?: CustomFieldItem[];
  }[];
  experience: {
    id: string;
    company: string;
    role: string;
    location: string;
    startDate: string;
    endDate: string;
    points: string[]; 
  }[];
  projects: {
    id: string;
    name: string;
    technologies: string;
    link?: string;
    description?: string;
    points: string[];
  }[];
  skills: {
    id: string;
    category: string;
    items: string;
  }[];
  certifications: {
    id: string;
    name: string;
    issuer: string;
    date: string;
    description?: string;
  }[];
  awards: {
    id: string;
    name: string;
    issuer: string;
    date: string;
    description?: string;
  }[];
  customSections?: CustomSection[];
  sectionOrder?: string[];
}

const INITIAL_RESUME: ResumeData = {
  personal: { fullName: "", email: "", phone: "", linkedin: "", github: "", location: "", website: "", summary: "", customContacts: [] },
  education: [],
  experience: [],
  projects: [],
  skills: [],
  certifications: [],
  awards: [],
  customSections: [],
  sectionOrder: [...DEFAULT_SECTION_ORDER],
};

function normalizeResumeData(raw?: Partial<ResumeData> | null): ResumeData {
  const customSections = Array.isArray(raw?.customSections) ? raw.customSections : [];
  const customIds = customSections.map((cs) => cs.id);
  const validBuiltIn = new Set<string>(DEFAULT_SECTION_ORDER);
  const validCustom = new Set<string>(customIds);

  const rawOrder = Array.isArray(raw?.sectionOrder) ? raw.sectionOrder : [];
  const seen = new Set<string>();
  const mergedOrder: string[] = [];

  for (const id of rawOrder) {
    if ((validBuiltIn.has(id) || validCustom.has(id)) && !seen.has(id)) {
      seen.add(id);
      mergedOrder.push(id);
    }
  }
  for (const id of DEFAULT_SECTION_ORDER) {
    if (!seen.has(id)) {
      seen.add(id);
      mergedOrder.push(id);
    }
  }
  for (const id of customIds) {
    if (!seen.has(id)) {
      seen.add(id);
      mergedOrder.push(id);
    }
  }

  return {
    personal: {
      ...INITIAL_RESUME.personal,
      ...(raw?.personal || {}),
      customContacts: Array.isArray(raw?.personal?.customContacts) ? raw.personal.customContacts : [],
    },
    education: Array.isArray(raw?.education) ? raw.education : [],
    experience: Array.isArray(raw?.experience) ? raw.experience : [],
    projects: Array.isArray(raw?.projects) ? raw.projects : [],
    skills: Array.isArray(raw?.skills) ? raw.skills : [],
    certifications: Array.isArray(raw?.certifications) ? raw.certifications : [],
    awards: Array.isArray(raw?.awards) ? raw.awards : [],
    customSections,
    sectionOrder: mergedOrder,
  };
}

// --- INDEPENDENT COVER LETTER DATA MODEL ---
interface CoverLetterSender {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  link: string;
}

interface CoverLetterJob {
  title: string;
  company: string;
  manager: string;
  address: string;
  description: string;
}

interface SavedCoverLetter {
  id: string;
  label: string;
  date: string;
  sender: CoverLetterSender;
  candidateBackground: string;
  job: CoverLetterJob;
  content: string;
  updatedAt: string;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(isoDate?: string): string {
  if (!isoDate || !isoDate.trim()) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate.trim();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (Number.isNaN(dt.getTime())) return isoDate.trim();
  return dt.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

const INITIAL_CL_SENDER: CoverLetterSender = {
  fullName: "",
  email: "",
  phone: "",
  location: "",
  link: ""
};

const INITIAL_CL_JOB: CoverLetterJob = {
  title: "",
  company: "",
  manager: "",
  address: "",
  description: ""
};

interface SavedResume {
  id: string;
  label: string;
  data: ResumeData;
  updatedAt: string;
}

const getResumeStorageKey = (userId: string) => `careernavigate_resume_data:${userId}`;
const getCoverLettersStorageKey = (userId: string) => `careernavigate_cover_letters:${userId}`;

const INPUT_CLS = UI_INPUT;
const TEXTAREA_CLS = UI_TEXTAREA;
const CARD_CLS = `${UI_CARD} p-5`;
const SUBCARD_CLS = UI_SUBCARD;
const PRIMARY_BTN_CLS = UI_BTN_PRIMARY;
const SECONDARY_BTN_CLS = UI_BTN_SECONDARY;
const DANGER_BTN_CLS = UI_BTN_DANGER;
const ACTION_PILL_CLS = UI_BTN_PILL_ACCENT;

// --- 2. ICONS ---
const TrashIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18"></path>
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
  </svg>
);

const MagicIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L12 3Z"/></svg>
);

const BoltIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
);

/**
 * Validates external URLs (LinkedIn, GitHub, Portfolio, Project links).
 * Allows only http:// and https:// URLs with a valid hostname; rejects javascript:, data:, and malformed strings.
 */
function sanitizeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s<>"'`]/.test(trimmed)) return null;

  // Reject explicit unsafe or non-http(s) schemes
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (schemeMatch && schemeMatch[1].toLowerCase() !== "http" && schemeMatch[1].toLowerCase() !== "https") {
    return null;
  }

  const candidate = schemeMatch ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

// --- 3. HARVARD TEMPLATE (Resume - Times New Roman, ATS-Friendly) ---
const HarvardTemplate = ({ data, previewRef }: { data: ResumeData; previewRef?: React.RefObject<HTMLDivElement | null> }) => {
  const fullName = data.personal.fullName.trim();
  const location = data.personal.location.trim();
  const phone = data.personal.phone.trim();
  const email = data.personal.email.trim();
  const summary = data.personal.summary.trim();

  const linkedinUrl = sanitizeExternalUrl(data.personal.linkedin);
  const githubUrl = sanitizeExternalUrl(data.personal.github);
  const websiteUrl = sanitizeExternalUrl(data.personal.website);

  const contactItems: { key: string; node: React.ReactNode }[] = [];
  if (location) contactItems.push({ key: "loc", node: <span>{location}</span> });
  if (phone) contactItems.push({ key: "phone", node: <span>{phone}</span> });
  if (email) contactItems.push({ key: "email", node: <span>{email}</span> });
  if (linkedinUrl) {
    contactItems.push({
      key: "li",
      node: <a href={linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-black hover:underline">LinkedIn</a>,
    });
  }
  if (githubUrl) {
    contactItems.push({
      key: "gh",
      node: <a href={githubUrl} target="_blank" rel="noopener noreferrer" className="text-black hover:underline">GitHub</a>,
    });
  }
  if (websiteUrl) {
    contactItems.push({
      key: "web",
      node: <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="text-black hover:underline">Portfolio</a>,
    });
  }
  for (const cf of data.personal.customContacts || []) {
    const val = cf.value.trim();
    const lbl = cf.label.trim();
    if (!val) continue;
    const url = sanitizeExternalUrl(val);
    if (url) {
      contactItems.push({
        key: cf.id,
        node: (
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-black hover:underline">
            {lbl || val}
          </a>
        ),
      });
    } else {
      contactItems.push({
        key: cf.id,
        node: <span>{lbl ? `${lbl}: ${val}` : val}</span>,
      });
    }
  }

  const validEducation = data.education.filter(
    (edu) =>
      edu.school.trim() ||
      edu.degree.trim() ||
      edu.major.trim() ||
      edu.graduationDate.trim() ||
      edu.gpa?.trim() ||
      edu.location?.trim() ||
      (edu.customFields || []).some((f) => f.label.trim() || f.value.trim())
  );
  const validExperience = data.experience.filter(
    (exp) => exp.company.trim() || exp.role.trim() || exp.points.some((pt) => pt.trim())
  );
  const validProjects = data.projects.filter(
    (proj) => proj.name.trim() || proj.technologies.trim() || proj.description?.trim() || proj.points.some((pt) => pt.trim())
  );
  const validSkills = data.skills.filter((s) => s.category.trim() || s.items.trim());
  const validCerts = data.certifications.filter((c) => c.name.trim());
  const validAwards = data.awards.filter((a) => a.name.trim());
  const sectionOrder = data.sectionOrder && data.sectionOrder.length > 0 ? data.sectionOrder : [...DEFAULT_SECTION_ORDER];

  const renderSectionById = (sectionId: string) => {
    if (sectionId === "personal") {
      return (
        <div key="personal">
          <div className="text-center mb-2.5 pb-1.5 border-b border-black">
            <h1 className="resume-name-heading uppercase mb-1">
              {fullName || "YOUR NAME"}
            </h1>
            {contactItems.length > 0 && (
              <div className="flex flex-wrap justify-center gap-x-2 text-black" style={{ fontSize: 'calc(11.5pt + 2px)', lineHeight: 1.25 }}>
                {contactItems.map((item, idx) => (
                  <span key={item.key} className="inline-flex items-center gap-2">
                    {idx > 0 && <span aria-hidden="true">|</span>}
                    {item.node}
                  </span>
                ))}
              </div>
            )}
          </div>
          {summary && (
            <div className="mb-2.5 text-black resume-section">
              <h2 className="resume-section-heading font-bold uppercase border-b border-black mb-1 pb-0.5">Professional Summary</h2>
              <p className="whitespace-pre-line">{summary}</p>
            </div>
          )}
        </div>
      );
    }

    if (sectionId === "education" && validEducation.length > 0) {
      return (
        <div key="education" className="mb-2.5 text-black resume-section">
          <h2 className="resume-section-heading font-bold uppercase border-b border-black mb-1 pb-0.5">Education</h2>
          {validEducation.map((edu) => {
            const degree = edu.degree.trim();
            const major = edu.major.trim();
            const degreeLine = degree && major ? `${degree} in ${major}` : degree || major;
            const gpa = edu.gpa?.trim();
            const eduLoc = edu.location?.trim();
            const customFields = (edu.customFields || []).filter((f) => f.label.trim() || f.value.trim());

            return (
              <div key={edu.id} className="mb-1.5 resume-entry-compact">
                {(edu.school.trim() || edu.graduationDate.trim()) && (
                  <div className="flex justify-between font-bold gap-4">
                    <span>
                      {edu.school.trim()}
                      {eduLoc && <span className="font-normal"> — {eduLoc}</span>}
                    </span>
                    <span className="shrink-0 font-normal">{edu.graduationDate.trim()}</span>
                  </div>
                )}
                {(degreeLine || gpa) && (
                  <div className="flex justify-between italic gap-4">
                    <span>{degreeLine}</span>
                    {gpa && <span className="shrink-0 not-italic">GPA: {gpa}</span>}
                  </div>
                )}
                {customFields.length > 0 && (
                  <div className="text-black">
                    {customFields.map((cf) => (
                      <div key={cf.id}>
                        {cf.label.trim() && <span className="font-bold">{cf.label.trim()}{cf.value.trim() ? ": " : ""}</span>}
                        {cf.value.trim()}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (sectionId === "skills" && validSkills.length > 0) {
      return (
        <div key="skills" className="mb-2.5 text-black resume-section">
          <h2 className="resume-section-heading font-bold uppercase border-b border-black mb-1 pb-0.5">Technical Skills</h2>
          <div className="space-y-0.5">
            {validSkills.map((skill) => {
              const category = skill.category.trim();
              const items = skill.items.trim();
              return (
                <div key={skill.id} className="resume-entry-compact">
                  {category && <span className="font-bold">{category}{items ? ": " : ""}</span>}
                  {items && <span>{items}</span>}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (sectionId === "experience" && validExperience.length > 0) {
      return (
        <div key="experience" className="mb-2.5 text-black resume-section">
          <h2 className="resume-section-heading font-bold uppercase border-b border-black mb-1 pb-0.5">Experience</h2>
          {validExperience.map((exp) => {
            const start = exp.startDate.trim();
            const end = exp.endDate.trim();
            const dateRange = start && end ? `${start} – ${end}` : start || end;
            const validPoints = exp.points.filter((pt) => pt.trim());

            return (
              <div key={exp.id} className="mb-2 resume-entry-block">
                <div className="resume-entry-header">
                  {(exp.company.trim() || dateRange) && (
                    <div className="flex justify-between gap-4">
                      <span className="font-bold">{exp.company.trim()}</span>
                      {dateRange && <span className="shrink-0">{dateRange}</span>}
                    </div>
                  )}
                  {(exp.role.trim() || exp.location.trim()) && (
                    <div className="flex justify-between italic mb-0.5 gap-4">
                      <span>{exp.role.trim()}</span>
                      <span className="shrink-0">{exp.location.trim()}</span>
                    </div>
                  )}
                </div>
                {validPoints.length > 0 && (
                  <ul className="list-disc ml-5 space-y-0.5 resume-bullet-list">
                    {validPoints.map((pt, i) => (
                      <li key={i} className="pl-1 resume-bullet-item">{pt}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (sectionId === "projects" && validProjects.length > 0) {
      return (
        <div key="projects" className="mb-2.5 text-black resume-section">
          <h2 className="resume-section-heading font-bold uppercase border-b border-black mb-1 pb-0.5">Projects</h2>
          {validProjects.map((proj) => {
            const projectUrl = sanitizeExternalUrl(proj.link);
            const validPoints = proj.points.filter((pt) => pt.trim());
            const desc = proj.description?.trim();

            return (
              <div key={proj.id} className="mb-2 resume-entry-block">
                <div className="flex justify-between font-bold gap-4 mb-0.5 resume-entry-header">
                  <span>
                    {proj.name.trim()}
                    {proj.technologies.trim() && (
                      <span className="font-normal italic"> — {proj.technologies.trim()}</span>
                    )}
                  </span>
                  {projectUrl && (
                    <a
                      href={projectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-black underline font-normal shrink-0"
                    >
                      View Project
                    </a>
                  )}
                </div>
                {desc && <p className="mb-0.5 whitespace-pre-line">{desc}</p>}
                {validPoints.length > 0 && (
                  <ul className="list-disc ml-5 space-y-0.5 resume-bullet-list">
                    {validPoints.map((pt, i) => (
                      <li key={i} className="pl-1 resume-bullet-item">{pt}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (sectionId === "certifications" && validCerts.length > 0) {
      return (
        <div key="certifications" className="mb-2.5 text-black resume-section">
          <h2 className="resume-section-heading font-bold uppercase border-b border-black mb-1 pb-0.5">Certifications</h2>
          <ul className="list-disc ml-5 space-y-0.5 resume-bullet-list">
            {validCerts.map((cert) => {
              const issuer = cert.issuer.trim();
              const date = cert.date.trim();
              const desc = cert.description?.trim();
              return (
                <li key={cert.id} className="resume-entry-compact">
                  <span className="font-bold">{cert.name.trim()}</span>
                  {issuer && `, ${issuer}`}
                  {date && ` (${date})`}
                  {desc && ` — ${desc}`}
                </li>
              );
            })}
          </ul>
        </div>
      );
    }

    if (sectionId === "awards" && validAwards.length > 0) {
      return (
        <div key="awards" className="mb-2.5 text-black resume-section">
          <h2 className="resume-section-heading font-bold uppercase border-b border-black mb-1 pb-0.5">Achievements</h2>
          <ul className="list-disc ml-5 space-y-0.5 resume-bullet-list">
            {validAwards.map((award) => {
              const issuer = award.issuer.trim();
              const date = award.date.trim();
              const desc = award.description?.trim();
              return (
                <li key={award.id} className="resume-entry-compact">
                  <span className="font-bold">{award.name.trim()}</span>
                  {issuer && `, ${issuer}`}
                  {date && ` (${date})`}
                  {desc && ` — ${desc}`}
                </li>
              );
            })}
          </ul>
        </div>
      );
    }

    const customSec = (data.customSections || []).find((cs) => cs.id === sectionId);
    if (customSec && customSec.title.trim()) {
      const validEntries = customSec.entries.filter(
        (en) => en.title.trim() || en.subtitle?.trim() || en.date?.trim() || en.description?.trim() || en.bullets.some((b) => b.trim())
      );
      if (validEntries.length === 0) return null;

      return (
        <div key={customSec.id} className="mb-2.5 text-black resume-section">
          <h2 className="resume-section-heading font-bold uppercase border-b border-black mb-1 pb-0.5">
            {customSec.title.trim()}
          </h2>
          {validEntries.map((en) => {
            const validBullets = en.bullets.filter((b) => b.trim());
            const desc = en.description?.trim();
            return (
              <div key={en.id} className="mb-2 resume-entry-block">
                {(en.title.trim() || en.date?.trim()) && (
                  <div className="flex justify-between gap-4 resume-entry-header">
                    <span className="font-bold">{en.title.trim()}</span>
                    {en.date?.trim() && <span className="shrink-0">{en.date.trim()}</span>}
                  </div>
                )}
                {en.subtitle?.trim() && (
                  <div className="italic mb-0.5">{en.subtitle.trim()}</div>
                )}
                {desc && <p className="mb-0.5 whitespace-pre-line">{desc}</p>}
                {validBullets.length > 0 && (
                  <ul className="list-disc ml-5 space-y-0.5 resume-bullet-list">
                    {validBullets.map((b, i) => (
                      <li key={i} className="pl-1 resume-bullet-item">{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    return null;
  };

  return (
    <table className="resume-print-table block w-[210mm] max-w-full mx-auto bg-white shadow-2xl print:shadow-none print:w-full">
      <thead className="hidden print:table-header-group" aria-hidden="true">
        <tr><td className="h-[12mm] p-0 border-0" /></tr>
      </thead>
      <tfoot className="hidden print:table-footer-group" aria-hidden="true">
        <tr><td className="h-[12mm] p-0 border-0" /></tr>
      </tfoot>
      <tbody className="block print:table-row-group">
        <tr className="block print:table-row">
          <td className="block p-0 border-0 print:table-cell print:px-[14mm] print:align-top">
    <div 
      id="resume-preview" 
      ref={previewRef}
      className="bg-white px-[14mm] py-[12mm] w-[210mm] max-w-full min-h-[297mm] mx-auto print:w-full print:min-h-0 print:p-0"
      style={{ 
          fontFamily: '"Times New Roman", Times, serif',
          fontSize: '14pt',
          lineHeight: 1.25,
          color: '#000000',
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact'
      }}
    >
      {sectionOrder.map((secId) => renderSectionById(secId))}
    </div>
          </td>
        </tr>
      </tbody>
    </table>
  );
};

// --- 4. COVER LETTER TEMPLATE (Times New Roman Business Format, Independent of ResumeData) ---
const CoverLetterTemplate = ({ content, sender, job, date }: { content: string, sender: CoverLetterSender, job: CoverLetterJob, date: string }) => {
    const fullName = sender.fullName.trim();
    const phone = sender.phone.trim();
    const email = sender.email.trim();
    const location = sender.location.trim();
    const safeLink = sanitizeExternalUrl(sender.link);

    const manager = job.manager?.trim();
    const title = job.title?.trim();
    const company = job.company?.trim();
    const address = job.address?.trim();
    const formattedDate = formatDisplayDate(date);

    const contactLine = [location, phone, email].filter(Boolean).join(" | ");

    return (
        <table className="cover-letter-print-table block w-[210mm] max-w-full mx-auto bg-white shadow-2xl print:shadow-none print:w-full">
          <thead className="hidden print:table-header-group" aria-hidden="true">
            <tr><td className="h-[18mm] p-0 border-0" /></tr>
          </thead>
          <tfoot className="hidden print:table-footer-group" aria-hidden="true">
            <tr><td className="h-[18mm] p-0 border-0" /></tr>
          </tfoot>
          <tbody className="block print:table-row-group">
            <tr className="block print:table-row">
              <td className="block p-0 border-0 print:table-cell print:px-[18mm] print:align-top">
        <div 
          id="cover-letter-preview"
          className="bg-white p-[18mm] w-[210mm] max-w-full min-h-[297mm] mx-auto leading-relaxed print:w-full print:min-h-0 print:p-0"
          style={{ 
              fontFamily: 'Arial, Calibri, "Segoe UI", Helvetica, sans-serif',
              fontSize: 'calc(11pt + 4px)',
              color: '#000000',
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact'
          }}
        >
            {/* SENDER INFO */}
            {(fullName || contactLine || safeLink) && (
              <div className="mb-5 leading-snug text-black">
                  {fullName && (
                    <div className="font-bold" style={{ fontSize: 'calc(15pt + 4px)', lineHeight: 1.3 }}>
                      {fullName}
                    </div>
                  )}
                  {contactLine && <div className="mt-0.5" style={{ fontSize: 'calc(10.5pt + 4px)' }}>{contactLine}</div>}
                  {safeLink && (
                      <div className="mt-0.5" style={{ fontSize: 'calc(10.5pt + 4px)' }}>
                        <a href={safeLink} target="_blank" rel="noopener noreferrer" className="text-black underline">
                          {safeLink}
                        </a>
                      </div>
                  )}
              </div>
            )}

            {/* DATE */}
            {formattedDate && (
              <div className="mb-5 text-black" style={{ fontSize: 'calc(11pt + 4px)' }}>
                  {formattedDate}
              </div>
            )}

            {/* RECIPIENT INFO */}
            {(manager || title || company || address) && (
              <div className="mb-5 leading-snug text-black" style={{ fontSize: 'calc(11pt + 4px)' }}>
                  <div>{manager || "Hiring Team"}</div>
                  {company && <div>{company}</div>}
                  {address && <div>{address}</div>}
              </div>
            )}

            {/* SUBJECT LINE */}
            {title && (
              <div className="mb-5 font-bold text-black" style={{ fontSize: 'calc(11.5pt + 4px)' }}>
                  Subject: Application for {title}
              </div>
            )}

            {/* SALUTATION */}
            <div className="mb-4 text-black" style={{ fontSize: 'calc(11pt + 4px)' }}>
                Dear {manager || "Hiring Team"},
            </div>

            {/* BODY */}
            <div className="whitespace-pre-wrap text-left mb-7 text-black leading-relaxed" style={{ fontSize: 'calc(11pt + 4px)' }}>
                {content || "Your cover letter content will appear here..."}
            </div>

            {/* SIGN-OFF */}
            <div
              className="text-black cover-letter-signature"
              style={{ fontSize: 'calc(11pt + 4px)', breakInside: 'avoid', pageBreakInside: 'avoid' }}
            >
                <div>Best regards,</div>
                {fullName && (
                  <div className="font-bold mt-4" style={{ color: '#000000' }}>
                    {fullName}
                  </div>
                )}
            </div>
        </div>
              </td>
            </tr>
          </tbody>
        </table>
    );
};

// --- 5. MAIN BUILDER COMPONENT ---
function ResumeBuilderContent() {
  const { auth, ai, kv } = usePuterStore();
  const userId = auth.user?.uuid;
  const [activeTab, setActiveTab] = useState<'resume' | 'cover'>('resume');
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');

  // --- INDEPENDENT RESUME BUILDER STATE ---
  const [resume, setResume] = useState<ResumeData>(INITIAL_RESUME);
  const [savedResumes, setSavedResumes] = useState<SavedResume[]>([]);
  const [activeResumeId, setActiveResumeId] = useState<string | null>(null);
  const [isSavingResume, setIsSavingResume] = useState(false);
  const [resumeStatus, setResumeStatus] = useState<string | null>(null);
  const [estimatedResumePages, setEstimatedResumePages] = useState(1);
  const resumePreviewRef = useRef<HTMLDivElement | null>(null);

  // --- INDEPENDENT COVER LETTER GENERATOR STATE ---
  const [clSender, setClSender] = useState<CoverLetterSender>(INITIAL_CL_SENDER);
  const [clDate, setClDate] = useState<string>(getTodayIsoDate);
  const [clBackground, setClBackground] = useState("");
  const [clJob, setClJob] = useState<CoverLetterJob>(INITIAL_CL_JOB);
  const [clContent, setClContent] = useState("");
  const [savedLetters, setSavedLetters] = useState<SavedCoverLetter[]>([]);
  const [activeLetterId, setActiveLetterId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingCl, setIsSavingCl] = useState(false);
  const [clStatus, setClStatus] = useState<string | null>(null);
  const [copiedCl, setCopiedCl] = useState(false);

  // Load saved resumes independently (supports multi-resume array & legacy single object)
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const loadResumes = async () => {
      try {
        const raw = await kv.get(getResumeStorageKey(userId));
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setSavedResumes(parsed);
            if (parsed.length > 0) {
              const latest = parsed[0] as SavedResume;
              setActiveResumeId(latest.id);
              setResume(normalizeResumeData(latest.data));
            }
          } else if (parsed && typeof parsed === "object" && "personal" in parsed) {
            const normalized = normalizeResumeData(parsed as ResumeData);
            const migrated: SavedResume = {
              id: crypto.randomUUID(),
              label: normalized.personal.fullName.trim() || "Saved Resume",
              data: normalized,
              updatedAt: new Date().toISOString(),
            };
            setSavedResumes([migrated]);
            setActiveResumeId(migrated.id);
            setResume(normalized);
          }
        }
      } catch (err) {
        console.error("Failed to load saved resumes:", err);
      }
    };
    loadResumes();
    return () => { cancelled = true; };
  }, [userId, kv]);

  // Measure resume height for 2-page A4 guidance (at 96dpi, 273mm usable per page with 12mm top/bottom padding)
  useEffect(() => {
    const el = resumePreviewRef.current;
    if (!el || activeTab !== 'resume') return;
    const updatePages = () => {
      const pxPerPage = (273 * 96) / 25.4;
      const contentPx = Math.max(0, el.scrollHeight - (24 * 96) / 25.4);
      const pages = Math.max(1, Math.ceil(contentPx / pxPerPage));
      setEstimatedResumePages(pages);
    };
    updatePages();
    const observer = new ResizeObserver(updatePages);
    observer.observe(el);
    return () => observer.disconnect();
  }, [resume, activeTab, mobilePane]);

  // Load saved cover letters independently
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const loadCoverLetters = async () => {
      try {
        const raw = await kv.get(getCoverLettersStorageKey(userId));
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setSavedLetters(parsed);
            if (parsed.length > 0) {
              const latest = parsed[0] as SavedCoverLetter;
              setActiveLetterId(latest.id);
              setClDate(typeof latest.date === "string" ? latest.date : getTodayIsoDate());
              setClSender(latest.sender || INITIAL_CL_SENDER);
              setClBackground(latest.candidateBackground || "");
              setClJob(latest.job || INITIAL_CL_JOB);
              setClContent(latest.content || "");
            }
          }
        }
      } catch (err) {
        console.error("Failed to load saved cover letters:", err);
      }
    };
    loadCoverLetters();
    return () => { cancelled = true; };
  }, [userId, kv]);

  const handleSaveResume = async () => {
    if (!userId) return;
    setIsSavingResume(true);
    setResumeStatus(null);
    try {
      const id = activeResumeId || crypto.randomUUID();
      const label = resume.personal.fullName.trim() || `Resume ${savedResumes.length + 1}`;
      const record: SavedResume = {
        id,
        label,
        data: resume,
        updatedAt: new Date().toISOString(),
      };
      const updated = [record, ...savedResumes.filter((r) => r.id !== id)];
      await kv.set(getResumeStorageKey(userId), JSON.stringify(updated));
      setSavedResumes(updated);
      setActiveResumeId(id);
      setResumeStatus("Resume saved.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save resume.";
      setResumeStatus(msg);
    } finally {
      setIsSavingResume(false);
    }
  };

  const handleNewResume = () => {
    setActiveResumeId(null);
    setResume(normalizeResumeData(INITIAL_RESUME));
    setResumeStatus("Started a new blank resume.");
  };

  const handleSelectResume = (id: string) => {
    const found = savedResumes.find((r) => r.id === id);
    if (!found) return;
    setActiveResumeId(found.id);
    setResume(normalizeResumeData(found.data));
    setResumeStatus(null);
  };

  const handleDeleteResume = async (idToDelete?: string) => {
    if (!userId) return;
    const targetId = idToDelete || activeResumeId;
    if (!targetId) {
      setResume(normalizeResumeData(INITIAL_RESUME));
      setResumeStatus("Cleared unsaved draft.");
      return;
    }
    if (!window.confirm("Are you sure you want to permanently delete this saved resume?")) {
      return;
    }
    setIsSavingResume(true);
    setResumeStatus(null);
    try {
      const remaining = savedResumes.filter((r) => r.id !== targetId);
      if (remaining.length === 0) {
        await kv.delete(getResumeStorageKey(userId));
      } else {
        await kv.set(getResumeStorageKey(userId), JSON.stringify(remaining));
      }
      setSavedResumes(remaining);
      if (activeResumeId === targetId) {
        if (remaining.length > 0) {
          setActiveResumeId(remaining[0].id);
          setResume(normalizeResumeData(remaining[0].data));
        } else {
          setActiveResumeId(null);
          setResume(normalizeResumeData(INITIAL_RESUME));
        }
      }
      setResumeStatus("Resume deleted.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete resume.";
      setResumeStatus(msg);
    } finally {
      setIsSavingResume(false);
    }
  };

  const handlePrint = () => {
    if (activeTab === 'resume' && estimatedResumePages > 2) {
      const proceed = window.confirm(
        `Your resume is estimated at ${estimatedResumePages} pages (recommended maximum is 2 pages). All content will be preserved without truncation. Continue to print/download PDF?`
      );
      if (!proceed) return;
    }
    const originalTitle = document.title;
    const activeName = activeTab === 'resume' ? resume.personal.fullName : clSender.fullName;
    const cleanName = activeName ? activeName.replace(/[^a-zA-Z0-9]/g, '_') : 'My';
    const docType = activeTab === 'resume' ? 'Resume' : 'Cover_Letter';
    document.title = `${cleanName}_${docType}`;
    window.print();
    setTimeout(() => { document.title = originalTitle; }, 1000);
  };

  // --- INDEPENDENT COVER LETTER FALLBACK GENERATOR ---
  const generateFallbackLetter = () => {
      const title = clJob.title.trim();
      const company = clJob.company.trim();
      const background = clBackground.trim();

      const intro = `I am writing to express my interest in the ${title} position at ${company}.`;
      const body = background
          ? `With my background in ${background}, I am eager to bring practical value and dedication to your team.`
          : `I am eager to bring my dedication, adaptability, and relevant strengths to your team.`;
      const closing = `Thank you for considering my application. I look forward to the opportunity to discuss how I can contribute to ${company}.`;

      return [intro, body, closing].join("\n\n");
  };

  // --- INDEPENDENT COVER LETTER AI GENERATION (No ResumeData used) ---
  const generateCoverLetter = async () => {
    if (!clJob.title.trim() || !clJob.company.trim()) {
        alert("Please enter at least a Job Title and Company Name.");
        return;
    }
    
    setIsGenerating(true);
    setClStatus(null);
    
    try {
        const prompt = `Write a concise, natural, traditional business cover letter body (around 150–220 words, 3 short paragraphs) based ONLY on the facts provided below.
        CANDIDATE NAME: ${clSender.fullName.trim() || "Applicant"}
        CANDIDATE BACKGROUND & SKILLS: ${clBackground.trim() || "Not specified"}
        TARGET JOB TITLE: ${clJob.title.trim()}
        TARGET COMPANY: ${clJob.company.trim()}
        JOB DESCRIPTION / DETAILS: ${clJob.description.trim() || "Not provided"}

        STRUCTURE GUIDANCE:
        - Paragraph 1: State interest in the ${clJob.title.trim()} role at ${clJob.company.trim()} and briefly connect the candidate's actual background/stack.
        - Paragraph 2: Highlight real projects, experience, or engineering practices ONLY if mentioned in the candidate background above.
        - Paragraph 3: Express interest in ${clJob.company.trim()} (referencing details provided above, if any) and thank them for their time.

        STRICT RULES:
        - Return ONLY the body paragraphs (no sender header, date, recipient, subject line, "Dear ...", or "Best regards," sign-off).
        - Never include placeholders like [Your Name], [Company Name], or [Project Name].
        - Never invent skills, projects, metrics, or company facts not provided above.`;
        
        const res = await ai.chat(prompt, undefined, false, { model: 'gpt-4o' });
        
        if(res?.message?.content) {
            const raw = res.message.content;
            let text = typeof raw === 'string'
                ? raw
                : Array.isArray(raw)
                    ? raw.map((part: any) => (typeof part === 'string' ? part : part?.text || '')).join('\n')
                    : String(raw);
            text = text.replace(/^["']|["']$/g, '').replace(/```/g, '').trim();
            setClContent(text);
        } else {
            throw new Error("Empty AI response");
        }
    } catch (e) {
        console.log("AI unavailable, using fallback template");
        const fallbackText = generateFallbackLetter();
        setClContent(fallbackText);
    } finally {
        setIsGenerating(false);
    }
  };

  const handleSaveCoverLetter = async () => {
    if (!userId) return;
    if (!clJob.title.trim() && !clJob.company.trim() && !clContent.trim()) {
      setClStatus("Add a job title, company, or letter content before saving.");
      return;
    }
    setIsSavingCl(true);
    setClStatus(null);
    try {
      const id = activeLetterId || crypto.randomUUID();
      const labelParts = [clJob.title.trim(), clJob.company.trim()].filter(Boolean);
      const label = labelParts.length > 0 ? labelParts.join(" — ") : "Untitled Cover Letter";
      const record: SavedCoverLetter = {
        id,
        label,
        date: clDate,
        sender: clSender,
        candidateBackground: clBackground,
        job: clJob,
        content: clContent,
        updatedAt: new Date().toISOString(),
      };
      const updated = [record, ...savedLetters.filter((l) => l.id !== id)];
      await kv.set(getCoverLettersStorageKey(userId), JSON.stringify(updated));
      setSavedLetters(updated);
      setActiveLetterId(id);
      setClStatus("Cover letter saved.");
    } catch {
      setClStatus("Failed to save cover letter.");
    } finally {
      setIsSavingCl(false);
    }
  };

  const handleNewCoverLetter = () => {
    setActiveLetterId(null);
    setClDate(getTodayIsoDate());
    setClJob(INITIAL_CL_JOB);
    setClContent("");
    setClStatus(null);
  };

  const handleSelectCoverLetter = (id: string) => {
    const found = savedLetters.find((l) => l.id === id);
    if (!found) return;
    setActiveLetterId(found.id);
    setClDate(typeof found.date === "string" ? found.date : getTodayIsoDate());
    setClSender(found.sender || INITIAL_CL_SENDER);
    setClBackground(found.candidateBackground || "");
    setClJob(found.job || INITIAL_CL_JOB);
    setClContent(found.content || "");
    setClStatus(null);
  };

  const handleDeleteCoverLetter = async (idToDelete?: string) => {
    if (!userId) return;
    const targetId = idToDelete || activeLetterId;
    if (!targetId) {
      handleNewCoverLetter();
      return;
    }
    setIsSavingCl(true);
    setClStatus(null);
    try {
      const remaining = savedLetters.filter((l) => l.id !== targetId);
      if (remaining.length === 0) {
        await kv.delete(getCoverLettersStorageKey(userId));
      } else {
        await kv.set(getCoverLettersStorageKey(userId), JSON.stringify(remaining));
      }
      setSavedLetters(remaining);
      if (activeLetterId === targetId) {
        if (remaining.length > 0) {
          handleSelectCoverLetter(remaining[0].id);
        } else {
          setActiveLetterId(null);
          setClDate(getTodayIsoDate());
          setClSender(INITIAL_CL_SENDER);
          setClBackground("");
          setClJob(INITIAL_CL_JOB);
          setClContent("");
        }
      }
      setClStatus("Cover letter deleted.");
    } catch {
      setClStatus("Failed to delete cover letter.");
    } finally {
      setIsSavingCl(false);
    }
  };

  const handleCopyCoverLetter = async () => {
    if (!clContent.trim()) return;
    try {
      await navigator.clipboard.writeText(clContent);
      setCopiedCl(true);
      setTimeout(() => setCopiedCl(false), 2000);
    } catch {
      setClStatus("Failed to copy to clipboard.");
    }
  };

  const handleDownloadCoverLetterTxt = () => {
    const formattedDate = formatDisplayDate(clDate);
    const lines = [
      clSender.fullName.trim(),
      [clSender.location.trim(), clSender.phone.trim(), clSender.email.trim()].filter(Boolean).join(" | "),
      clSender.link.trim(),
      "",
      formattedDate,
      "",
      clJob.manager.trim() || (clJob.company.trim() ? "Hiring Team" : ""),
      clJob.company.trim(),
      clJob.address.trim(),
      "",
      clJob.title.trim() ? `Subject: Application for ${clJob.title.trim()}` : "",
      "",
      `Dear ${clJob.manager.trim() || "Hiring Team"},`,
      "",
      clContent,
      "",
      "Best regards,",
      clSender.fullName.trim(),
    ].filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""));

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const cleanName = clSender.fullName.trim() ? clSender.fullName.trim().replace(/[^a-zA-Z0-9]/g, '_') : 'My';
    a.href = url;
    a.download = `${cleanName}_Cover_Letter.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- HELPER FUNCTIONS ---
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);
  const [dragOverSectionId, setDragOverSectionId] = useState<string | null>(null);

  const moveItem = <T,>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return arr;
    const copy = [...arr];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    return copy;
  };

  const sectionOrder = resume.sectionOrder && resume.sectionOrder.length > 0
    ? resume.sectionOrder
    : [...DEFAULT_SECTION_ORDER];

  const handleSectionDrop = (targetId: string) => {
    if (!draggedSectionId || draggedSectionId === targetId) {
      setDraggedSectionId(null);
      setDragOverSectionId(null);
      return;
    }
    const fromIdx = sectionOrder.indexOf(draggedSectionId);
    const toIdx = sectionOrder.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedSectionId(null);
      setDragOverSectionId(null);
      return;
    }
    const nextOrder = [...sectionOrder];
    const [moved] = nextOrder.splice(fromIdx, 1);
    nextOrder.splice(toIdx, 0, moved);
    setResume(p => ({ ...p, sectionOrder: nextOrder }));
    setDraggedSectionId(null);
    setDragOverSectionId(null);
  };

  const updatePersonal = (f: string, v: string) => setResume(p => ({ ...p, personal: { ...p.personal, [f]: v } }));
  const addCustomContact = () => setResume(p => ({
    ...p,
    personal: {
      ...p.personal,
      customContacts: [...(p.personal.customContacts || []), { id: crypto.randomUUID(), label: "", value: "" }]
    }
  }));
  const updateCustomContact = (id: string, f: "label" | "value", v: string) => setResume(p => ({
    ...p,
    personal: {
      ...p.personal,
      customContacts: (p.personal.customContacts || []).map(c => c.id === id ? { ...c, [f]: v } : c)
    }
  }));
  const delCustomContact = (id: string) => setResume(p => ({
    ...p,
    personal: {
      ...p.personal,
      customContacts: (p.personal.customContacts || []).filter(c => c.id !== id)
    }
  }));

  const addEdu = () => setResume(p => ({ ...p, education: [...p.education, { id: crypto.randomUUID(), school: "University", degree: "Degree", major: "Major", graduationDate: "2024", gpa: "", location: "", customFields: [] }] }));
  const updateEdu = (id: string, f: string, v: string) => setResume(p => ({ ...p, education: p.education.map(e => e.id === id ? { ...e, [f]: v } : e) }));
  const delEdu = (id: string) => setResume(p => ({ ...p, education: p.education.filter(e => e.id !== id) }));
  const addEduCustomField = (eduId: string) => setResume(p => ({
    ...p,
    education: p.education.map(e => e.id === eduId ? { ...e, customFields: [...(e.customFields || []), { id: crypto.randomUUID(), label: "", value: "" }] } : e)
  }));
  const updateEduCustomField = (eduId: string, fieldId: string, f: "label" | "value", v: string) => setResume(p => ({
    ...p,
    education: p.education.map(e => e.id === eduId ? { ...e, customFields: (e.customFields || []).map(cf => cf.id === fieldId ? { ...cf, [f]: v } : cf) } : e)
  }));
  const delEduCustomField = (eduId: string, fieldId: string) => setResume(p => ({
    ...p,
    education: p.education.map(e => e.id === eduId ? { ...e, customFields: (e.customFields || []).filter(cf => cf.id !== fieldId) } : e)
  }));
  
  const addExp = () => setResume(p => ({ ...p, experience: [...p.experience, { id: crypto.randomUUID(), company: "Company", role: "Role", location: "City", startDate: "2023", endDate: "Present", points: ["Accomplished X..."] }] }));
  const updateExp = (id: string, f: string, v: string) => setResume(p => ({ ...p, experience: p.experience.map(e => e.id === id ? { ...e, [f]: v } : e) }));
  const delExp = (id: string) => setResume(p => ({ ...p, experience: p.experience.filter(e => e.id !== id) }));
  const updateExpPt = (id: string, idx: number, v: string) => setResume(p => ({ ...p, experience: p.experience.map(e => e.id === id ? { ...e, points: e.points.map((pt, i) => i === idx ? v : pt) } : e) }));
  const addExpPt = (id: string) => setResume(p => ({ ...p, experience: p.experience.map(e => e.id === id ? { ...e, points: [...e.points, ""] } : e) }));
  const delExpPt = (id: string, idx: number) => setResume(p => ({ ...p, experience: p.experience.map(e => e.id === id ? { ...e, points: e.points.filter((_, i) => i !== idx) } : e) }));
  const moveExpPt = (id: string, idx: number, dir: -1 | 1) => setResume(p => ({
    ...p,
    experience: p.experience.map(e => e.id === id ? { ...e, points: moveItem(e.points, idx, dir) } : e)
  }));

  const addProj = () => setResume(p => ({ ...p, projects: [...p.projects, { id: crypto.randomUUID(), name: "Project", technologies: "Tech", description: "", points: ["Built..."], link: "" }] }));
  const updateProj = (id: string, f: string, v: string) => setResume(p => ({ ...p, projects: p.projects.map(item => item.id === id ? { ...item, [f]: v } : item) }));
  const delProj = (id: string) => setResume(p => ({ ...p, projects: p.projects.filter(item => item.id !== id) }));
  const updateProjPt = (id: string, idx: number, v: string) => setResume(p => ({ ...p, projects: p.projects.map(item => item.id === id ? { ...item, points: item.points.map((pt, i) => i === idx ? v : pt) } : item) }));
  const addProjPt = (id: string) => setResume(p => ({ ...p, projects: p.projects.map(item => item.id === id ? { ...item, points: [...item.points, ""] } : item) }));
  const delProjPt = (id: string, idx: number) => setResume(p => ({ ...p, projects: p.projects.map(item => item.id === id ? { ...item, points: item.points.filter((_, i) => i !== idx) } : item) }));
  const moveProjPt = (id: string, idx: number, dir: -1 | 1) => setResume(p => ({
    ...p,
    projects: p.projects.map(item => item.id === id ? { ...item, points: moveItem(item.points, idx, dir) } : item)
  }));

  const addSkill = () => setResume(p => ({ ...p, skills: [...p.skills, { id: crypto.randomUUID(), category: "Languages", items: "Java, Python" }] }));
  const updateSkill = (id: string, f: string, v: string) => setResume(p => ({ ...p, skills: p.skills.map(s => s.id === id ? { ...s, [f]: v } : s) }));
  const delSkill = (id: string) => setResume(p => ({ ...p, skills: p.skills.filter(s => s.id !== id) }));
  const moveSkill = (idx: number, dir: -1 | 1) => setResume(p => ({ ...p, skills: moveItem(p.skills, idx, dir) }));

  const addCert = () => setResume(p => ({ ...p, certifications: [...p.certifications, { id: crypto.randomUUID(), name: "Cert Name", issuer: "Issuer", date: "2024", description: "" }] }));
  const updateCert = (id: string, f: string, v: string) => setResume(p => ({ ...p, certifications: p.certifications.map(c => c.id === id ? { ...c, [f]: v } : c) }));
  const delCert = (id: string) => setResume(p => ({ ...p, certifications: p.certifications.filter(c => c.id !== id) }));
  const moveCert = (idx: number, dir: -1 | 1) => setResume(p => ({ ...p, certifications: moveItem(p.certifications, idx, dir) }));

  const addAward = () => setResume(p => ({ ...p, awards: [...p.awards, { id: crypto.randomUUID(), name: "Award Name", issuer: "Issuer", date: "2024", description: "" }] }));
  const updateAward = (id: string, f: string, v: string) => setResume(p => ({ ...p, awards: p.awards.map(a => a.id === id ? { ...a, [f]: v } : a) }));
  const delAward = (id: string) => setResume(p => ({ ...p, awards: p.awards.filter(a => a.id !== id) }));
  const moveAward = (idx: number, dir: -1 | 1) => setResume(p => ({ ...p, awards: moveItem(p.awards, idx, dir) }));

  // --- CUSTOM SECTIONS HELPERS ---
  const addCustomSection = () => {
    const id = `custom-${crypto.randomUUID()}`;
    const newSec: CustomSection = {
      id,
      title: "Custom Section",
      entries: [{ id: crypto.randomUUID(), title: "", subtitle: "", date: "", description: "", bullets: [""] }]
    };
    setResume(p => ({
      ...p,
      customSections: [...(p.customSections || []), newSec],
      sectionOrder: [...sectionOrder, id]
    }));
  };

  const renameCustomSection = (secId: string, title: string) => setResume(p => ({
    ...p,
    customSections: (p.customSections || []).map(cs => cs.id === secId ? { ...cs, title } : cs)
  }));

  const deleteCustomSection = (secId: string) => {
    if (!window.confirm("Delete this custom section and all its entries?")) return;
    setResume(p => ({
      ...p,
      customSections: (p.customSections || []).filter(cs => cs.id !== secId),
      sectionOrder: sectionOrder.filter(id => id !== secId)
    }));
  };

  const addCustomEntry = (secId: string) => setResume(p => ({
    ...p,
    customSections: (p.customSections || []).map(cs => cs.id === secId ? {
      ...cs,
      entries: [...cs.entries, { id: crypto.randomUUID(), title: "", subtitle: "", date: "", description: "", bullets: [""] }]
    } : cs)
  }));

  const updateCustomEntry = (secId: string, entryId: string, f: "title" | "subtitle" | "date" | "description", v: string) => setResume(p => ({
    ...p,
    customSections: (p.customSections || []).map(cs => cs.id === secId ? {
      ...cs,
      entries: cs.entries.map(en => en.id === entryId ? { ...en, [f]: v } : en)
    } : cs)
  }));

  const delCustomEntry = (secId: string, entryId: string) => setResume(p => ({
    ...p,
    customSections: (p.customSections || []).map(cs => cs.id === secId ? {
      ...cs,
      entries: cs.entries.filter(en => en.id !== entryId)
    } : cs)
  }));

  const addCustomBullet = (secId: string, entryId: string) => setResume(p => ({
    ...p,
    customSections: (p.customSections || []).map(cs => cs.id === secId ? {
      ...cs,
      entries: cs.entries.map(en => en.id === entryId ? { ...en, bullets: [...en.bullets, ""] } : en)
    } : cs)
  }));

  const updateCustomBullet = (secId: string, entryId: string, idx: number, v: string) => setResume(p => ({
    ...p,
    customSections: (p.customSections || []).map(cs => cs.id === secId ? {
      ...cs,
      entries: cs.entries.map(en => en.id === entryId ? { ...en, bullets: en.bullets.map((b, i) => i === idx ? v : b) } : en)
    } : cs)
  }));

  const delCustomBullet = (secId: string, entryId: string, idx: number) => setResume(p => ({
    ...p,
    customSections: (p.customSections || []).map(cs => cs.id === secId ? {
      ...cs,
      entries: cs.entries.map(en => en.id === entryId ? { ...en, bullets: en.bullets.filter((_, i) => i !== idx) } : en)
    } : cs)
  }));

  const moveCustomBullet = (secId: string, entryId: string, idx: number, dir: -1 | 1) => setResume(p => ({
    ...p,
    customSections: (p.customSections || []).map(cs => cs.id === secId ? {
      ...cs,
      entries: cs.entries.map(en => en.id === entryId ? { ...en, bullets: moveItem(en.bullets, idx, dir) } : en)
    } : cs)
  }));

  const DeleteBtn = ({ onClick }: { onClick: () => void }) => (
    <button 
        onClick={onClick} 
        className="absolute -right-3 -top-3 p-2 bg-white rounded-full text-red-500 shadow-md border border-gray-100 hover:bg-red-50 hover:scale-110 transition-all z-20"
        title="Remove"
        style={{ width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
        <TrashIcon/>
    </button>
  );

  return (
    <div id="builder-root" className={`flex flex-col h-screen ${UI_PAGE_BG} font-sans print:h-auto print:bg-white print:block`}>
      <AppHeader
        centerContent={
          <div className="flex bg-gray-100 p-1 rounded-[10px]">
            <button onClick={() => setActiveTab('resume')} className={`px-4 py-1.5 rounded-lg text-sm sm:text-[15px] font-semibold transition-all cursor-pointer ${activeTab === 'resume' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>Resume</button>
            <button onClick={() => setActiveTab('cover')} className={`px-4 py-1.5 rounded-lg text-sm sm:text-[15px] font-semibold transition-all cursor-pointer ${activeTab === 'cover' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>Cover Letter</button>
          </div>
        }
        rightActions={
          <>
            <div className="flex lg:hidden bg-gray-100 p-1 rounded-[10px]">
              <button type="button" onClick={() => setMobilePane('edit')} className={`px-3 py-1 rounded-lg text-[13px] font-semibold cursor-pointer ${mobilePane === 'edit' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`}>Edit</button>
              <button type="button" onClick={() => setMobilePane('preview')} className={`px-3 py-1 rounded-lg text-[13px] font-semibold cursor-pointer ${mobilePane === 'preview' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`}>Preview</button>
            </div>
            <button onClick={handlePrint} className="bg-gray-900 hover:bg-black text-white px-4 py-2 rounded-[10px] text-sm sm:text-[15px] font-semibold transition-colors flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
              <span>Download PDF</span>
            </button>
          </>
        }
      />

      <div id="builder-split" className="flex-1 flex flex-col lg:flex-row overflow-hidden print:block print:overflow-visible">
        <div className={`w-full lg:w-1/2 overflow-y-auto p-4 sm:p-6 lg:p-8 border-r border-gray-200/80 bg-transparent print:hidden ${mobilePane === 'edit' ? 'block flex-1' : 'hidden lg:block'}`}>
          <div className="max-w-2xl mx-auto space-y-6 pb-20">
            {activeTab === 'resume' ? (
                <>
                    {/* SAVED RESUMES BAR */}
                    <div className={`${CARD_CLS} space-y-3`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-gray-900">
                                Saved Resumes ({savedResumes.length})
                            </span>
                            <div className="flex items-center gap-2">
                                <button type="button" onClick={handleNewResume} className={SECONDARY_BTN_CLS}>
                                    + New
                                </button>
                                <button type="button" onClick={handleSaveResume} disabled={isSavingResume} className={PRIMARY_BTN_CLS}>
                                    {isSavingResume ? "Saving..." : "Save"}
                                </button>
                                {activeResumeId && (
                                    <button type="button" onClick={() => handleDeleteResume(activeResumeId)} disabled={isSavingResume} className={DANGER_BTN_CLS}>
                                        Delete
                                    </button>
                                )}
                            </div>
                        </div>
                        {savedResumes.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {savedResumes.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => handleSelectResume(item.id)}
                                        className={`px-3 py-1 rounded-[10px] text-xs font-medium border transition-colors cursor-pointer ${
                                            activeResumeId === item.id
                                                ? "bg-blue-50 border-blue-200 text-blue-700"
                                                : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                                        }`}
                                    >
                                        {item.label}
                                    </button>
                                ))}
                            </div>
                        )}
                        {resumeStatus && <p className="text-xs font-medium text-blue-700">{resumeStatus}</p>}
                        {estimatedResumePages > 2 && (
                            <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5" role="alert">
                                Warning: Resume is estimated at {estimatedResumePages} pages (recommended max: 2 pages). Consider trimming older details before downloading PDF.
                            </p>
                        )}
                    </div>

                    {/* RESUME FORM SECTIONS (Draggable & Order-Synced) */}
                    <div className="space-y-5">
                    {sectionOrder.map((secId) => {
                      const isDragTarget = dragOverSectionId === secId && draggedSectionId !== secId;

                      const renderSectionShell = (title: string, actionNode: React.ReactNode, bodyNode: React.ReactNode) => (
                        <section
                          key={secId}
                          onDragOver={(e) => { e.preventDefault(); if (draggedSectionId && draggedSectionId !== secId) setDragOverSectionId(secId); }}
                          onDragLeave={() => { if (dragOverSectionId === secId) setDragOverSectionId(null); }}
                          onDrop={(e) => { e.preventDefault(); handleSectionDrop(secId); }}
                          className={`space-y-4 rounded-2xl border p-5 shadow-sm transition-all ${
                            isDragTarget ? "border-blue-500 bg-blue-50/40" : "border-gray-200/90 bg-white"
                          } ${draggedSectionId === secId ? "opacity-60" : ""}`}
                        >
                          <div className="flex flex-wrap justify-between items-center gap-2 border-b border-gray-100 pb-3">
                            <div className="flex items-center gap-2">
                              <span
                                draggable
                                onDragStart={(e) => { setDraggedSectionId(secId); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", secId); }}
                                onDragEnd={() => { setDraggedSectionId(null); setDragOverSectionId(null); }}
                                className="cursor-grab active:cursor-grabbing px-1.5 py-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 select-none text-sm font-bold"
                                title="Drag to reorder section"
                                aria-label={`Drag ${title} section`}
                              >
                                ⋮⋮
                              </span>
                              <h2 className="text-base font-bold text-gray-900">{title}</h2>
                            </div>
                            <div className="flex items-center gap-2">
                              {actionNode}
                            </div>
                          </div>
                          {bodyNode}
                        </section>
                      );

                      if (secId === "personal") {
                        return renderSectionShell(
                          "Personal Details",
                          <button type="button" onClick={addCustomContact} className={ACTION_PILL_CLS}>+ Custom Contact</button>,
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <input type="text" placeholder="Full Name (Required)" className={INPUT_CLS} value={resume.personal.fullName} onChange={e => updatePersonal("fullName", e.target.value)} />
                              <input type="text" placeholder="Location" className={INPUT_CLS} value={resume.personal.location} onChange={e => updatePersonal("location", e.target.value)} />
                              <input type="text" placeholder="Phone" className={INPUT_CLS} value={resume.personal.phone} onChange={e => updatePersonal("phone", e.target.value)} />
                              <input type="text" placeholder="Email" className={INPUT_CLS} value={resume.personal.email} onChange={e => updatePersonal("email", e.target.value)} />
                              <input type="text" placeholder="LinkedIn URL" className={INPUT_CLS} value={resume.personal.linkedin} onChange={e => updatePersonal("linkedin", e.target.value)} />
                              <input type="text" placeholder="GitHub URL" className={INPUT_CLS} value={resume.personal.github} onChange={e => updatePersonal("github", e.target.value)} />
                              <input type="text" placeholder="Portfolio Website" className={`${INPUT_CLS} sm:col-span-2`} value={resume.personal.website} onChange={e => updatePersonal("website", e.target.value)} />
                              <textarea placeholder="Professional Summary (2-3 sentences)" className={`${TEXTAREA_CLS} sm:col-span-2 h-24`} value={resume.personal.summary} onChange={e => updatePersonal("summary", e.target.value)} />
                            </div>
                            {(resume.personal.customContacts || []).map((cf) => (
                              <div key={cf.id} className="flex gap-2 items-center">
                                <input className={`${INPUT_CLS} w-1/3`} placeholder="Label (e.g. LeetCode)" value={cf.label} onChange={e => updateCustomContact(cf.id, "label", e.target.value)} />
                                <input className={INPUT_CLS} placeholder="Value or URL" value={cf.value} onChange={e => updateCustomContact(cf.id, "value", e.target.value)} />
                                <button type="button" onClick={() => delCustomContact(cf.id)} className="text-gray-400 hover:text-red-500 p-2 rounded-lg hover:bg-red-50 transition-colors cursor-pointer" title="Remove contact"><TrashIcon/></button>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      if (secId === "education") {
                        return renderSectionShell(
                          "Education",
                          <button type="button" onClick={addEdu} className={ACTION_PILL_CLS}>+ Add</button>,
                          <div className="space-y-4">
                            {resume.education.map((edu) => (
                              <div key={edu.id} className={SUBCARD_CLS}>
                                <DeleteBtn onClick={() => delEdu(edu.id)} />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <input className={INPUT_CLS} placeholder="Institution / School" value={edu.school} onChange={e => updateEdu(edu.id, "school", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="Graduation Date" value={edu.graduationDate} onChange={e => updateEdu(edu.id, "graduationDate", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="Degree" value={edu.degree} onChange={e => updateEdu(edu.id, "degree", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="Major / Field" value={edu.major} onChange={e => updateEdu(edu.id, "major", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="GPA (Optional)" value={edu.gpa || ''} onChange={e => updateEdu(edu.id, "gpa", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="Location (Optional)" value={edu.location || ''} onChange={e => updateEdu(edu.id, "location", e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                  {(edu.customFields || []).map((cf) => (
                                    <div key={cf.id} className="flex gap-2 items-center">
                                      <input className={`${INPUT_CLS} w-1/3`} placeholder="Field (e.g. Coursework)" value={cf.label} onChange={e => updateEduCustomField(edu.id, cf.id, "label", e.target.value)} />
                                      <input className={INPUT_CLS} placeholder="Details" value={cf.value} onChange={e => updateEduCustomField(edu.id, cf.id, "value", e.target.value)} />
                                      <button type="button" onClick={() => delEduCustomField(edu.id, cf.id)} className="text-gray-400 hover:text-red-500 p-2 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"><TrashIcon/></button>
                                    </div>
                                  ))}
                                  <button type="button" onClick={() => addEduCustomField(edu.id)} className="text-xs text-blue-600 hover:text-blue-700 font-semibold cursor-pointer">+ Custom Field</button>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      if (secId === "experience") {
                        return renderSectionShell(
                          "Experience",
                          <button type="button" onClick={addExp} className={ACTION_PILL_CLS}>+ Add</button>,
                          <div className="space-y-4">
                            {resume.experience.map((exp) => (
                              <div key={exp.id} className={SUBCARD_CLS}>
                                <DeleteBtn onClick={() => delExp(exp.id)} />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <input className={INPUT_CLS} placeholder="Company" value={exp.company} onChange={e => updateExp(exp.id, "company", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="Role" value={exp.role} onChange={e => updateExp(exp.id, "role", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="Location" value={exp.location} onChange={e => updateExp(exp.id, "location", e.target.value)} />
                                  <div className="flex gap-2">
                                    <input className={INPUT_CLS} placeholder="Start" value={exp.startDate} onChange={e => updateExp(exp.id, "startDate", e.target.value)} />
                                    <input className={INPUT_CLS} placeholder="End" value={exp.endDate} onChange={e => updateExp(exp.id, "endDate", e.target.value)} />
                                  </div>
                                </div>
                                <div className="pl-3 space-y-2 border-l-2 border-gray-200">
                                  {exp.points.map((pt, idx) => (
                                    <div key={idx} className="flex gap-1.5 items-start">
                                      <textarea rows={2} className={TEXTAREA_CLS} placeholder="Accomplishment..." value={pt} onChange={e => updateExpPt(exp.id, idx, e.target.value)} />
                                      <div className="flex flex-col gap-1">
                                        <button type="button" onClick={() => moveExpPt(exp.id, idx, -1)} disabled={idx === 0} className="px-2 py-0.5 text-xs border border-gray-200 rounded-md bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↑</button>
                                        <button type="button" onClick={() => moveExpPt(exp.id, idx, 1)} disabled={idx === exp.points.length - 1} className="px-2 py-0.5 text-xs border border-gray-200 rounded-md bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↓</button>
                                        <button type="button" onClick={() => delExpPt(exp.id, idx)} className="text-gray-400 hover:text-red-500 p-1 rounded-md hover:bg-red-50 transition-colors cursor-pointer"><TrashIcon/></button>
                                      </div>
                                    </div>
                                  ))}
                                  <button type="button" onClick={() => addExpPt(exp.id)} className="text-xs text-blue-600 hover:text-blue-700 font-semibold mt-1 cursor-pointer">+ Bullet Point</button>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      if (secId === "projects") {
                        return renderSectionShell(
                          "Projects",
                          <button type="button" onClick={addProj} className={ACTION_PILL_CLS}>+ Add</button>,
                          <div className="space-y-4">
                            {resume.projects.map((proj) => (
                              <div key={proj.id} className={SUBCARD_CLS}>
                                <DeleteBtn onClick={() => delProj(proj.id)} />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <input className={INPUT_CLS} placeholder="Project Name" value={proj.name} onChange={e => updateProj(proj.id, "name", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="Tech Stack (React, Node)" value={proj.technologies} onChange={e => updateProj(proj.id, "technologies", e.target.value)} />
                                  <input className={`${INPUT_CLS} sm:col-span-2`} placeholder="Link (GitHub/Demo)" value={proj.link || ''} onChange={e => updateProj(proj.id, "link", e.target.value)} />
                                  <textarea rows={2} className={`${TEXTAREA_CLS} sm:col-span-2`} placeholder="Short Project Description (Optional)" value={proj.description || ''} onChange={e => updateProj(proj.id, "description", e.target.value)} />
                                </div>
                                <div className="pl-3 space-y-2 border-l-2 border-gray-200">
                                  {proj.points.map((pt, idx) => (
                                    <div key={idx} className="flex gap-1.5 items-start">
                                      <textarea rows={2} className={TEXTAREA_CLS} placeholder="What did you build?..." value={pt} onChange={e => updateProjPt(proj.id, idx, e.target.value)} />
                                      <div className="flex flex-col gap-1">
                                        <button type="button" onClick={() => moveProjPt(proj.id, idx, -1)} disabled={idx === 0} className="px-2 py-0.5 text-xs border border-gray-200 rounded-md bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↑</button>
                                        <button type="button" onClick={() => moveProjPt(proj.id, idx, 1)} disabled={idx === proj.points.length - 1} className="px-2 py-0.5 text-xs border border-gray-200 rounded-md bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↓</button>
                                        <button type="button" onClick={() => delProjPt(proj.id, idx)} className="text-gray-400 hover:text-red-500 p-1 rounded-md hover:bg-red-50 transition-colors cursor-pointer"><TrashIcon/></button>
                                      </div>
                                    </div>
                                  ))}
                                  <button type="button" onClick={() => addProjPt(proj.id)} className="text-xs text-blue-600 hover:text-blue-700 font-semibold mt-1 cursor-pointer">+ Bullet Point</button>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      if (secId === "skills") {
                        return renderSectionShell(
                          "Technical Skills",
                          <button type="button" onClick={addSkill} className={ACTION_PILL_CLS}>+ Add Category</button>,
                          <div className="space-y-3">
                            {resume.skills.map((skill, idx) => (
                              <div key={skill.id} className="flex gap-2 items-center">
                                <input className={`${INPUT_CLS} w-1/3`} placeholder="Category" value={skill.category} onChange={e => updateSkill(skill.id, "category", e.target.value)} />
                                <input className={INPUT_CLS} placeholder="Skills (Java, Python, SQL)" value={skill.items} onChange={e => updateSkill(skill.id, "items", e.target.value)} />
                                <button type="button" onClick={() => moveSkill(idx, -1)} disabled={idx === 0} className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↑</button>
                                <button type="button" onClick={() => moveSkill(idx, 1)} disabled={idx === resume.skills.length - 1} className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↓</button>
                                <button type="button" onClick={() => delSkill(skill.id)} className="text-gray-400 hover:text-red-500 p-2 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"><TrashIcon/></button>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      if (secId === "certifications") {
                        return renderSectionShell(
                          "Certifications",
                          <button type="button" onClick={addCert} className={ACTION_PILL_CLS}>+ Add</button>,
                          <div className="space-y-3">
                            {resume.certifications.map((cert, idx) => (
                              <div key={cert.id} className="p-3.5 border border-gray-200/80 rounded-xl bg-[#F8FAFC] space-y-2.5">
                                <div className="flex flex-wrap gap-2 items-center">
                                  <input className={`${INPUT_CLS} flex-1 min-w-[140px]`} placeholder="Certification Name" value={cert.name} onChange={e => updateCert(cert.id, "name", e.target.value)} />
                                  <input className={`${INPUT_CLS} w-36`} placeholder="Issuer (Opt.)" value={cert.issuer} onChange={e => updateCert(cert.id, "issuer", e.target.value)} />
                                  <input className={`${INPUT_CLS} w-28`} placeholder="Date (Opt.)" value={cert.date} onChange={e => updateCert(cert.id, "date", e.target.value)} />
                                  <button type="button" onClick={() => moveCert(idx, -1)} disabled={idx === 0} className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↑</button>
                                  <button type="button" onClick={() => moveCert(idx, 1)} disabled={idx === resume.certifications.length - 1} className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↓</button>
                                  <button type="button" onClick={() => delCert(cert.id)} className="text-gray-400 hover:text-red-500 p-2 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"><TrashIcon/></button>
                                </div>
                                <input className={INPUT_CLS} placeholder="Description (Optional)" value={cert.description || ''} onChange={e => updateCert(cert.id, "description", e.target.value)} />
                              </div>
                            ))}
                          </div>
                        );
                      }

                      if (secId === "awards") {
                        return renderSectionShell(
                          "Achievements & Awards",
                          <button type="button" onClick={addAward} className={ACTION_PILL_CLS}>+ Add</button>,
                          <div className="space-y-3">
                            {resume.awards.map((award, idx) => (
                              <div key={award.id} className="p-3.5 border border-gray-200/80 rounded-xl bg-[#F8FAFC] space-y-2.5">
                                <div className="flex flex-wrap gap-2 items-center">
                                  <input className={`${INPUT_CLS} flex-1 min-w-[140px]`} placeholder="Award / Achievement" value={award.name} onChange={e => updateAward(award.id, "name", e.target.value)} />
                                  <input className={`${INPUT_CLS} w-36`} placeholder="Issuer (Opt.)" value={award.issuer} onChange={e => updateAward(award.id, "issuer", e.target.value)} />
                                  <input className={`${INPUT_CLS} w-28`} placeholder="Date (Opt.)" value={award.date} onChange={e => updateAward(award.id, "date", e.target.value)} />
                                  <button type="button" onClick={() => moveAward(idx, -1)} disabled={idx === 0} className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↑</button>
                                  <button type="button" onClick={() => moveAward(idx, 1)} disabled={idx === resume.awards.length - 1} className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↓</button>
                                  <button type="button" onClick={() => delAward(award.id)} className="text-gray-400 hover:text-red-500 p-2 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"><TrashIcon/></button>
                                </div>
                                <input className={INPUT_CLS} placeholder="Description (Optional)" value={award.description || ''} onChange={e => updateAward(award.id, "description", e.target.value)} />
                              </div>
                            ))}
                          </div>
                        );
                      }

                      const customSec = (resume.customSections || []).find((cs) => cs.id === secId);
                      if (customSec) {
                        return renderSectionShell(
                          customSec.title || "Custom Section",
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => addCustomEntry(customSec.id)} className={ACTION_PILL_CLS}>+ Entry</button>
                            <button type="button" onClick={() => deleteCustomSection(customSec.id)} className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold rounded-[10px] transition-colors cursor-pointer">Delete Section</button>
                          </div>,
                          <div className="space-y-4">
                            <input
                              className={`${INPUT_CLS} font-semibold`}
                              placeholder="Section Title (e.g. Languages, Volunteer Experience, Publications)"
                              value={customSec.title}
                              onChange={e => renameCustomSection(customSec.id, e.target.value)}
                            />
                            {customSec.entries.map((en) => (
                              <div key={en.id} className={SUBCARD_CLS}>
                                <DeleteBtn onClick={() => delCustomEntry(customSec.id, en.id)} />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <input className={INPUT_CLS} placeholder="Title / Heading" value={en.title} onChange={e => updateCustomEntry(customSec.id, en.id, "title", e.target.value)} />
                                  <input className={INPUT_CLS} placeholder="Date / Duration (Optional)" value={en.date || ''} onChange={e => updateCustomEntry(customSec.id, en.id, "date", e.target.value)} />
                                  <input className={`${INPUT_CLS} sm:col-span-2`} placeholder="Subtitle / Organization (Optional)" value={en.subtitle || ''} onChange={e => updateCustomEntry(customSec.id, en.id, "subtitle", e.target.value)} />
                                  <textarea rows={2} className={`${TEXTAREA_CLS} sm:col-span-2`} placeholder="Description (Optional)" value={en.description || ''} onChange={e => updateCustomEntry(customSec.id, en.id, "description", e.target.value)} />
                                </div>
                                <div className="pl-3 space-y-2 border-l-2 border-gray-200">
                                  {en.bullets.map((b, bIdx) => (
                                    <div key={bIdx} className="flex gap-1.5 items-start">
                                      <textarea rows={2} className={TEXTAREA_CLS} placeholder="Bullet point (Optional)..." value={b} onChange={e => updateCustomBullet(customSec.id, en.id, bIdx, e.target.value)} />
                                      <div className="flex flex-col gap-1">
                                        <button type="button" onClick={() => moveCustomBullet(customSec.id, en.id, bIdx, -1)} disabled={bIdx === 0} className="px-2 py-0.5 text-xs border border-gray-200 rounded-md bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↑</button>
                                        <button type="button" onClick={() => moveCustomBullet(customSec.id, en.id, bIdx, 1)} disabled={bIdx === en.bullets.length - 1} className="px-2 py-0.5 text-xs border border-gray-200 rounded-md bg-white hover:bg-gray-50 disabled:opacity-30 cursor-pointer">↓</button>
                                        <button type="button" onClick={() => delCustomBullet(customSec.id, en.id, bIdx)} className="text-gray-400 hover:text-red-500 p-1 rounded-md hover:bg-red-50 transition-colors cursor-pointer"><TrashIcon/></button>
                                      </div>
                                    </div>
                                  ))}
                                  <button type="button" onClick={() => addCustomBullet(customSec.id, en.id)} className="text-xs text-blue-600 hover:text-blue-700 font-semibold cursor-pointer">+ Bullet Point</button>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      }

                      return null;
                    })}
                    </div>

                    <button
                      type="button"
                      onClick={addCustomSection}
                      className="w-full py-3.5 border border-dashed border-blue-300 bg-white text-blue-600 font-semibold text-sm rounded-2xl hover:bg-blue-50/70 transition-colors cursor-pointer"
                    >
                      + Add Custom Section
                    </button>
                </>
            ) : (
                /* COVER LETTER EDITOR (Consistent CareerNavigate Design) */
                <div className="space-y-6">
                    {/* SAVED COVER LETTERS BAR */}
                    <div className={`${CARD_CLS} space-y-3`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-gray-900">
                                Saved Cover Letters ({savedLetters.length})
                            </span>
                            <div className="flex items-center gap-2">
                                <button type="button" onClick={handleNewCoverLetter} className={SECONDARY_BTN_CLS}>
                                    + New
                                </button>
                                <button type="button" onClick={handleSaveCoverLetter} disabled={isSavingCl} className={PRIMARY_BTN_CLS}>
                                    {isSavingCl ? "Saving..." : "Save"}
                                </button>
                                {activeLetterId && (
                                    <button type="button" onClick={() => handleDeleteCoverLetter(activeLetterId)} disabled={isSavingCl} className={DANGER_BTN_CLS}>
                                        Delete
                                    </button>
                                )}
                            </div>
                        </div>
                        {savedLetters.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {savedLetters.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => handleSelectCoverLetter(item.id)}
                                        className={`px-3 py-1 rounded-[10px] text-xs font-medium border transition-colors cursor-pointer ${
                                            activeLetterId === item.id
                                                ? "bg-blue-50 border-blue-200 text-blue-700"
                                                : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                                        }`}
                                    >
                                        {item.label}
                                    </button>
                                ))}
                            </div>
                        )}
                        {clStatus && <p className="text-xs font-medium text-blue-700">{clStatus}</p>}
                    </div>

                    {/* SENDER DETAILS & DATE (Independent from ResumeData) */}
                    <div className={`${CARD_CLS} space-y-4`}>
                        <h3 className="text-base font-bold text-gray-900 border-b border-gray-100 pb-3">Your Contact Details</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input className={INPUT_CLS} placeholder="Your Full Name" value={clSender.fullName} onChange={e => setClSender({...clSender, fullName: e.target.value})} />
                            <input className={INPUT_CLS} placeholder="Email" value={clSender.email} onChange={e => setClSender({...clSender, email: e.target.value})} />
                            <input className={INPUT_CLS} placeholder="Phone" value={clSender.phone} onChange={e => setClSender({...clSender, phone: e.target.value})} />
                            <input className={INPUT_CLS} placeholder="Location" value={clSender.location} onChange={e => setClSender({...clSender, location: e.target.value})} />
                            <input className={`${INPUT_CLS} sm:col-span-2`} placeholder="LinkedIn or Portfolio URL (Optional)" value={clSender.link} onChange={e => setClSender({...clSender, link: e.target.value})} />
                            <div className="sm:col-span-2 flex flex-col gap-1.5">
                              <label htmlFor="cl-date" className="text-sm font-semibold text-gray-800">Letter Date</label>
                              <input id="cl-date" type="date" className={INPUT_CLS} value={clDate} onChange={e => setClDate(e.target.value)} />
                            </div>
                        </div>
                    </div>

                    {/* AI GENERATOR & JOB DETAILS */}
                    <div className="bg-gradient-to-br from-blue-50/70 to-indigo-50/60 p-5 rounded-2xl border border-blue-100 shadow-sm space-y-4">
                        <div className="border-b border-blue-100 pb-3">
                            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                                <span className="text-blue-600"><MagicIcon/></span>
                                AI Cover Letter Generator
                            </h2>
                            <p className="text-xs text-gray-500 mt-1">Enter your background and target job details to generate a tailored letter.</p>
                        </div>
                        
                        <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <input className={INPUT_CLS} placeholder="Target Job Title" value={clJob.title} onChange={e => setClJob({...clJob, title: e.target.value})} />
                                <input className={INPUT_CLS} placeholder="Company Name" value={clJob.company} onChange={e => setClJob({...clJob, company: e.target.value})} />
                                <input className={INPUT_CLS} placeholder="Hiring Manager Name (Optional)" value={clJob.manager} onChange={e => setClJob({...clJob, manager: e.target.value})} />
                                <input className={INPUT_CLS} placeholder="Company Address (Optional)" value={clJob.address} onChange={e => setClJob({...clJob, address: e.target.value})} />
                            </div>
                            <textarea className={`${TEXTAREA_CLS} h-24`} placeholder="Your key skills, experience, or highlights for this role..." value={clBackground} onChange={e => setClBackground(e.target.value)} />
                            <textarea className={`${TEXTAREA_CLS} h-28`} placeholder="Paste Job Description here..." value={clJob.description} onChange={e => setClJob({...clJob, description: e.target.value})} />
                            
                            <button 
                                onClick={generateCoverLetter} 
                                disabled={isGenerating}
                                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white text-[15px] sm:text-base font-semibold rounded-[10px] transition-colors shadow-sm flex justify-center items-center gap-2 disabled:opacity-50 cursor-pointer"
                            >
                                <MagicIcon/>
                                <span>{isGenerating ? "Writing..." : clContent ? "Regenerate Letter" : "Generate Letter"}</span>
                            </button>
                        </div>
                    </div>

                    {/* LETTER EDITOR */}
                    <div className={`${CARD_CLS} space-y-3`}>
                        <div className="flex flex-wrap justify-between items-center gap-2 border-b border-gray-100 pb-3">
                            <h3 className="text-base font-bold text-gray-900">Letter Editor</h3>
                            <div className="flex items-center gap-2">
                                <button type="button" onClick={handleCopyCoverLetter} disabled={!clContent.trim()} className={SECONDARY_BTN_CLS}>
                                    {copiedCl ? "Copied!" : "Copy Text"}
                                </button>
                                <button type="button" onClick={handleDownloadCoverLetterTxt} disabled={!clContent.trim()} className={SECONDARY_BTN_CLS}>
                                    Download .txt
                                </button>
                            </div>
                        </div>
                        <textarea 
                            className={`${TEXTAREA_CLS} h-[380px] leading-relaxed`} 
                            value={clContent} 
                            onChange={e => setClContent(e.target.value)} 
                            placeholder="Your cover letter text will appear here..."
                        />
                    </div>
                </div>
            )}
          </div>
        </div>

        {/* PREVIEW */}
        <div id="builder-preview-pane" className={`w-full lg:w-1/2 bg-slate-200/70 overflow-y-auto overflow-x-auto p-4 sm:p-6 lg:p-8 flex justify-center items-start print:w-full print:p-0 print:static print:bg-white print:overflow-visible print:block ${mobilePane === 'preview' ? 'block flex-1' : 'hidden lg:flex'}`}>
           <div className="builder-preview-scaler scale-90 origin-top shadow-lg ring-1 ring-gray-900/5 print:ring-0 print:shadow-none transition-transform duration-300">
             {activeTab === 'resume' ? (
                 <HarvardTemplate data={resume} previewRef={resumePreviewRef} />
             ) : (
                 <CoverLetterTemplate content={clContent} sender={clSender} job={clJob} date={clDate} />
             )}
           </div>
        </div>
      </div>

      <style>{`
        #resume-preview, #resume-preview * {
          font-family: "Times New Roman", Times, serif;
        }
        #resume-preview h1.resume-name-heading {
          color: #000000;
          -webkit-text-fill-color: #000000;
          background-image: none;
          -webkit-background-clip: border-box;
          background-clip: border-box;
          font-size: calc(18pt + 2px);
          line-height: 1.25;
          font-weight: 700;
          letter-spacing: 0.02em;
        }
        #resume-preview h2.resume-section-heading {
          color: #000000;
          font-size: 16pt;
          line-height: 1.25;
          font-weight: 700;
        }
        @media print {
          @page {
            size: A4;
            margin: 0;
          }
          body, html {
            height: auto !important;
            overflow: visible !important;
            background: #ffffff !important;
            margin: 0 !important;
          }
          header {
            display: none !important;
          }
          .resume-print-table, .cover-letter-print-table {
            display: table !important;
            width: 100% !important;
            border-collapse: collapse !important;
            box-shadow: none !important;
          }
          #builder-root, #builder-split, #builder-preview-pane {
            display: block !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            padding: 0 !important;
            margin: 0 !important;
            background: #ffffff !important;
          }
          .builder-preview-scaler {
            scale: 1 !important;
            transform: none !important;
            width: 100% !important;
            box-shadow: none !important;
          }
          #resume-preview, #cover-letter-preview {
            width: 100% !important;
            min-height: 0 !important;
            margin: 0 !important;
            box-shadow: none !important;
          }
          .resume-section-heading {
            break-after: avoid;
            page-break-after: avoid;
          }
          .resume-entry-header, .resume-entry-compact, .resume-bullet-item, .cover-letter-signature {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .resume-entry-header {
            break-after: avoid;
            page-break-after: avoid;
          }
          .resume-bullet-list {
            orphans: 2;
            widows: 2;
          }
        }
      `}</style>
    </div>
  );
}

export default function ResumeBuilder() {
  return (
    <ProtectedRoute>
      <ResumeBuilderContent />
    </ProtectedRoute>
  );
}