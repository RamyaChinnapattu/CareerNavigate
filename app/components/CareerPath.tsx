// app/components/CareerPath.tsx

import { useCallback, useEffect, useState } from "react";
import { usePuterStore } from "~/lib/puter";
import { safeParseAiJson } from "~/lib/ai-utils";
import type { PreservedResumeContext } from "~/routes/resume";

interface CareerPathProps {
    feedback: any;
    resumeContext?: PreservedResumeContext;
}

interface Path {
    title: string;
    description: string;
    skills_to_develop: string[];
}

// User-scoped in-memory cache so switching dashboard tabs does not repeat Gemini calls
const careerPathCache = new Map<string, Path[]>();

export function CareerPath({ feedback, resumeContext }: CareerPathProps) {
    const { ai, auth } = usePuterStore();
    const [paths, setPaths] = useState<Path[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const userId = auth.user?.uuid || "anon";
    const extractedResume = resumeContext?.resumeText?.trim() || "";
    const targetRole = resumeContext?.jobTitle?.trim() || "";
    const foundSkills = feedback?.skill_gap?.found_skills?.join(", ") || "";
    const cacheKey = `${userId}::${resumeContext?.id || "none"}::${targetRole}::${foundSkills}::${extractedResume.slice(0, 200)}`;

    const fetchCareerPaths = useCallback(async (forceRefresh = false) => {
        if (!forceRefresh) {
            const cached = careerPathCache.get(cacheKey);
            if (cached && cached.length > 0) {
                setPaths(cached);
                setErrorMsg(null);
                setIsLoading(false);
                return;
            }
        }

        setIsLoading(true);
        setErrorMsg(null);

        const prompt = `
            Based ONLY on the candidate's demonstrated skills, academic background, projects, internship experience, and target job requirements in the resume below, suggest 3 realistic entry-level career paths.
            For each path, provide a title, a brief description explaining how it matches their actual background, and 2-3 prioritized, realistic entry-level skills to develop.

            Target Role (if specified): ${targetRole || "Not specified"}
            Verified Skills from Analysis: ${foundSkills || "Not specified"}
            Uploaded Resume Text:
            ${extractedResume ? extractedResume.slice(0, 5000) : "Not available (older record — use analysis summary below)."}

            Analysis Summary:
            ${JSON.stringify({ overallScore: feedback?.overallScore, skill_gap: feedback?.skill_gap }).slice(0, 1000)}

            STRICT GROUNDING RULES:
            - Distinguish entry-level/fresher roles from senior/experienced positions; never assume a fresher has prior full-time work experience.
            - Never invent degrees, certifications, companies, or projects not present in the resume.
            - Prioritize realistic skills for an entry-level candidate; avoid recommending unrelated advanced technologies without justification.
            - Never claim the candidate already has a skill merely because it is listed in skills_to_develop.

            Return ONLY a valid JSON object with a "career_paths" key (no markdown code blocks):
            {
              "career_paths": [
                {
                  "title": "Junior Full-Stack Developer",
                  "description": "Builds on your Java and SQL project work while adding modern frontend deployment skills.",
                  "skills_to_develop": ["React State Management", "REST API Testing", "Docker Basics"]
                }
              ]
            }
        `;
        
        try {
            const response = await ai.chat(prompt, undefined, false, {
                responseFormat: 'json',
                temperature: 0.3,
                maxOutputTokens: 1200,
            });
            const parsed = safeParseAiJson<{ career_paths?: Path[] }>(response, (val) => {
                if (!val || typeof val !== "object" || Array.isArray(val)) return null;
                const rec = val as Record<string, unknown>;
                if (!Array.isArray(rec.career_paths)) return null;
                const validPaths = rec.career_paths
                    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
                    .map((p) => ({
                        title: typeof p.title === "string" ? p.title.trim() : "",
                        description: typeof p.description === "string" ? p.description.trim() : "",
                        skills_to_develop: Array.isArray(p.skills_to_develop)
                            ? p.skills_to_develop.map(String).filter(Boolean)
                            : [],
                    }))
                    .filter((p) => p.title.length > 0);
                return { career_paths: validPaths };
            });

            if (parsed.ok && parsed.data.career_paths && parsed.data.career_paths.length > 0) {
                careerPathCache.set(cacheKey, parsed.data.career_paths);
                setPaths(parsed.data.career_paths);
            } else {
                setErrorMsg(!parsed.ok ? parsed.error : "No career paths returned.");
            }
        } catch (error) {
            console.error("Failed to fetch career paths:", error);
            setErrorMsg(error instanceof Error ? error.message : "Could not generate career path recommendations.");
        } finally {
            setIsLoading(false);
        }
    }, [ai, cacheKey, extractedResume, feedback, foundSkills, targetRole]);

    useEffect(() => {
        fetchCareerPaths(false);
    }, [fetchCareerPaths]);

   return (
        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm mt-8">
            <div className="flex items-center justify-between gap-4 mb-4">
                <h3 className="text-2xl font-bold">Potential Career Paths</h3>
                <button
                    type="button"
                    onClick={() => fetchCareerPaths(true)}
                    disabled={isLoading}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
                >
                    {isLoading ? "Generating..." : "Regenerate"}
                </button>
            </div>
            
            {isLoading && <p className="text-gray-500">Analyzing future career opportunities...</p>}

            {!isLoading && errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm mb-4" role="alert">
                    {errorMsg}
                </div>
            )}

            {!isLoading && paths.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {paths.map((path, index) => (
                        <div key={index} className="border rounded-lg p-4 bg-gray-50">
                            <h4 className="text-lg font-bold text-blue-600">{path.title}</h4>
                            <p className="text-sm text-gray-600 mt-2">{path.description}</p>
                            <div className="mt-4">
                                <p className="font-semibold text-sm text-gray-800">Skills to Develop:</p>
                                <ul className="list-disc list-inside mt-1 space-y-1 text-sm text-gray-500">
                                    {path.skills_to_develop.map((skill, i) => (
                                        <li key={i}>{skill}</li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {!isLoading && !errorMsg && paths.length === 0 && (
                <p className="text-gray-500">Could not generate career path recommendations at this time.</p>
            )}
        </div>
    );
}