export const resumes: Resume[] = [
    {
        id: "1",
        companyName: "Google",
        jobTitle: "Frontend Developer",
        imagePath: "/images/resume_01.png",
        resumePath: "/resumes/resume-1.pdf",
        feedback: {
            overallScore: 85,
            ATS: {
                score: 90,
                tips: [],
            },
            toneAndStyle: {
                score: 90,
                tips: [],
            },
            content: {
                score: 90,
                tips: [],
            },
            structure: {
                score: 90,
                tips: [],
            },
            skills: {
                score: 90,
                tips: [],
            },
        },
    },
    {
        id: "2",
        companyName: "Microsoft",
        jobTitle: "Cloud Engineer",
        imagePath: "/images/resume_02.png",
        resumePath: "/resumes/resume-2.pdf",
        feedback: {
            overallScore: 55,
            ATS: {
                score: 90,
                tips: [],
            },
            toneAndStyle: {
                score: 90,
                tips: [],
            },
            content: {
                score: 90,
                tips: [],
            },
            structure: {
                score: 90,
                tips: [],
            },
            skills: {
                score: 90,
                tips: [],
            },
        },
    },
    {
        id: "3",
        companyName: "Apple",
        jobTitle: "iOS Developer",
        imagePath: "/images/resume_03.png",
        resumePath: "/resumes/resume-3.pdf",
        feedback: {
            overallScore: 75,
            ATS: {
                score: 90,
                tips: [],
            },
            toneAndStyle: {
                score: 90,
                tips: [],
            },
            content: {
                score: 90,
                tips: [],
            },
            structure: {
                score: 90,
                tips: [],
            },
            skills: {
                score: 90,
                tips: [],
            },
        },
    },
    {
        id: "4",
        companyName: "Google",
        jobTitle: "Frontend Developer",
        imagePath: "/images/resume_01.png",
        resumePath: "/resumes/resume-1.pdf",
        feedback: {
            overallScore: 85,
            ATS: {
                score: 90,
                tips: [],
            },
            toneAndStyle: {
                score: 90,
                tips: [],
            },
            content: {
                score: 90,
                tips: [],
            },
            structure: {
                score: 90,
                tips: [],
            },
            skills: {
                score: 90,
                tips: [],
            },
        },
    },
    {
        id: "5",
        companyName: "Microsoft",
        jobTitle: "Cloud Engineer",
        imagePath: "/images/resume_02.png",
        resumePath: "/resumes/resume-2.pdf",
        feedback: {
            overallScore: 55,
            ATS: {
                score: 90,
                tips: [],
            },
            toneAndStyle: {
                score: 90,
                tips: [],
            },
            content: {
                score: 90,
                tips: [],
            },
            structure: {
                score: 90,
                tips: [],
            },
            skills: {
                score: 90,
                tips: [],
            },
        },
    },
    {
        id: "6",
        companyName: "Apple",
        jobTitle: "iOS Developer",
        imagePath: "/images/resume_03.png",
        resumePath: "/resumes/resume-3.pdf",
        feedback: {
            overallScore: 75,
            ATS: {
                score: 90,
                tips: [],
            },
            toneAndStyle: {
                score: 90,
                tips: [],
            },
            content: {
                score: 90,
                tips: [],
            },
            structure: {
                score: 90,
                tips: [],
            },
            skills: {
                score: 90,
                tips: [],
            },
        },
    },
];
export const AIResponseFormat = `
      interface Feedback {
      overallScore: number; //max 100
      ATS: {
        score: number; //rate based on ATS suitability
        tips: {
          type: "good" | "improve";
          tip: string; //give 3-4 tips
        }[];
      };
      toneAndStyle: {
        score: number; //max 100
        tips: {
          type: "good" | "improve";
          tip: string; //make it a short "title" for the actual explanation
          explanation: string; //explain in detail here
        }[]; //give 3-4 tips
      };
      content: {
        score: number; //max 100
        tips: {
          type: "good" | "improve";
          tip: string; //make it a short "title" for the actual explanation
          explanation: string; //explain in detail here
        }[]; //give 3-4 tips
      };
      structure: {
        score: number; //max 100
        tips: {
          type: "good" | "improve";
          tip: string; //make it a short "title" for the actual explanation
          explanation: string; //explain in detail here
        }[]; //give 3-4 tips
      };
      skills: {
        score: number; //max 100
        tips: {
          type: "good" | "improve";
          tip: string; //make it a short "title" for the actual explanation
          explanation: string; //explain in detail here
        }[]; //give 3-4 tips
      };
      skill_gap?: { // This section is now included!
          found_skills: string[];
          missing_skills: string[];
      }
    }`;

// constants/index.ts

// ... (AIResponseFormat interface should be the updated version from the last message) ...

export const prepareInstructions = ({
    companyName,
    jobTitle,
    jobDescription,
    timelineSummary,
}: {
    companyName?: string;
    jobTitle: string;
    jobDescription: string;
    timelineSummary?: string;
}) => {
    const cleanCompany = companyName?.trim() || "Not specified";
    const cleanJobTitle = jobTitle?.trim() || "Not specified (evaluate against general entry-to-mid professional resume standards)";
    const cleanJobDescription = jobDescription?.trim();
    const currentDate = new Date().toISOString().slice(0, 10);

    return `You are an expert Resume Analyst, Technical Recruiter, and Applicant Tracking System (ATS) Evaluation Specialist.
Analyze the candidate's uploaded resume strictly against the supplied job description and application context.

CURRENT REFERENCE DATE: ${currentDate}
TARGET APPLICATION CONTEXT:
- Target Company: "${cleanCompany}" (Use ONLY as application context; NEVER fabricate company culture, hiring bars, or internal ATS rules.)
- Target Role: "${cleanJobTitle}"
${cleanJobDescription ? `
- Target Job Description:
--- JOB DESCRIPTION START ---
${cleanJobDescription}
--- JOB DESCRIPTION END ---
` : `
- Target Job Description: Not provided by the user (explicitly acknowledge this limitation in ATS/skills feedback).
`}
${timelineSummary ? `
VERIFIED DETERMINISTIC TIMELINE SUMMARY (computed from extracted dates):
${timelineSummary}
` : ""}

1. RESUME UNDERSTANDING & EVIDENCE VALIDATION:
- Examine the ENTIRE resume (all pages, headings, subheadings, tech lists, dates, tables, and bullets) before judging anything missing.
- Account for PDF text-extraction artifacts (collapsed columns, extra spaces, or line wraps) rather than penalizing the candidate for formatting noise.
- Do NOT interpret a technology stack listed beside a project title as an incomplete project description; consider all bullets and descriptions first.
- Never claim information is missing if it appears elsewhere in the resume, and do NOT penalize a candidate for lacking items the supplied JD does not require (e.g., do not demand GitHub links for non-technical roles).
- Every criticism must cite specific evidence from the resume. Never invent qualifications, skills, experience, achievements, responsibilities, or metrics.
- If information is unclear or unverified, explicitly mark it as unclear rather than assuming.

2. JOB DESCRIPTION ANALYSIS:
- Extract requirements EXCLUSIVELY from the supplied job description and classify them mentally into: Mandatory requirements, Preferred/desirable requirements, Optional/additional requirements, and Role responsibilities.
- Do NOT treat examples ("such as...", "e.g."), commonly used industry tools, or requisition-dependent/optional items as universally mandatory.
- Never invent job requirements from general industry expectations when a JD is provided; if the JD is incomplete or ambiguous, acknowledge that limitation.
- Recognize genuine semantic equivalents when backed by concrete evidence (e.g., "created endpoints" / "built user login API" -> REST APIs), and respect OR-alternatives (e.g., "Java or Go", "MySQL/PostgreSQL"). However, do NOT treat related-but-different tools (e.g., Docker vs. Kubernetes, or MySQL vs. PostgreSQL when PostgreSQL alone is mandated) as exact matches.

3. TIMELINE & EXPERIENCE CONSISTENCY:
- Compare education, internship, employment, and project dates against CURRENT REFERENCE DATE (${currentDate}).
- Do NOT classify an experience as future-dated merely because its end month is the current month.
- Do NOT claim an internship, certification, project, or qualification is completed unless supported by the dates/text; flag future end dates as requiring verification without assuming they are wrong, and if an end date passed but completion is unclear, ask the candidate to verify completion.
- Check for overlapping employment, internship, education, or project periods; present potential overlaps as neutral verification questions rather than accusations.

4. SKILL MATCHING & SKILL GAP ("skill_gap"):
- Classify resume skills mentally into: (a) Demonstrated (backed by education, projects, or work experience), (b) Mentioned-only (listed with no supporting practical evidence), and (c) Not mentioned.
- Flag mentioned-only skills in "skills.tips" and "content.tips".
- ALWAYS include "skill_gap" with strictly disjoint "found_skills" (ONLY skills genuinely present in the resume) and "missing_skills":
  ${cleanJobDescription
    ? `- Include ONLY skills genuinely mentioned in the JD that are NOT satisfied by the resume (prioritizing mandatory over preferred; never include unrelated technologies).`
    : `- Since no JD was provided, list 3-5 prioritized foundational skills for "${cleanJobTitle}" not mentioned in the resume, noting the limitation.`}
- Never imply the candidate lacks a skill merely because it is absent from the resume.

5. SAFE REWRITING, SCORING & NON-DUPLICATION:
- Keep Resume Quality Score ("toneAndStyle", "content", "structure", "skills" -> "overallScore") conceptually separate from ATS Compatibility Estimate ("ATS.score"). Never claim "ATS.score" represents an actual employer ATS result or guarantees interviews.
- Ensure "overallScore" is consistent with the 4 Resume Quality category scores (0–35 severely incomplete; 36–55 early/no projects, domain mismatch, or mostly unverified claims; 56–75 solid evidence with JD gaps; 76–90 strong evidence + high mandatory JD alignment).
- Do NOT penalize lacking a preferred/optional skill the same way as a mandatory skill.
- SECTION NON-DUPLICATION: Avoid repeating the same observation across multiple sections. Do NOT recommend adding a summary/objective if one already exists. Never copy "tip" word-for-word into "explanation".
- SAFE REWRITES: For every "improve" tip in "toneAndStyle" and "content", quote the relevant resume text and provide a truthful rewritten example that preserves the candidate's original meaning—NEVER introduce JD technologies, responsibilities, or metrics the candidate has not provided.

Provide the feedback as a strictly valid JSON object (double-quoted keys, no comments, no trailing commas, 3-4 tips per section) matching this exact schema:
{
  "overallScore": 0,
  "ATS": {
    "score": 0,
    "tips": [{ "type": "good" | "improve", "tip": "short evidence-based tip" }]
  },
  "toneAndStyle": {
    "score": 0,
    "tips": [{ "type": "good" | "improve", "tip": "short title", "explanation": "quote resume text + explain + truthful rewrite if improve" }]
  },
  "content": {
    "score": 0,
    "tips": [{ "type": "good" | "improve", "tip": "short title", "explanation": "quote bullet/timeline/gap + explain + truthful rewrite if improve" }]
  },
  "structure": {
    "score": 0,
    "tips": [{ "type": "good" | "improve", "tip": "short title", "explanation": "specific structural/date consistency observation" }]
  },
  "skills": {
    "score": 0,
    "tips": [{ "type": "good" | "improve", "tip": "short title", "explanation": "distinguish demonstrated vs mentioned-only vs JD priority" }]
  },
  "skill_gap": {
    "found_skills": ["skill1"],
    "missing_skills": ["skill2"]
  }
}

Return ONLY the JSON object without markdown fences or extra prose.`;
};