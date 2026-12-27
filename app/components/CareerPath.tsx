// app/components/CareerPath.tsx

import { useEffect, useState } from "react";
import { usePuterStore } from "~/lib/puter";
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

export function CareerPath({ feedback, resumeContext }: CareerPathProps) {
    const { ai } = usePuterStore();
    const [paths, setPaths] = useState<Path[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const fetchCareerPaths = async () => {
            setIsLoading(true);
            const extractedResume = resumeContext?.resumeText?.trim();
            const targetRole = resumeContext?.jobTitle?.trim();
            const foundSkills = feedback?.skill_gap?.found_skills?.join(", ") || "";

            const prompt = `
                Based ONLY on the candidate's actual education, skills, projects, and experience in the resume below, suggest 3 realistic potential career paths.
                For each path, provide a title, a brief description explaining how it connects to their actual background, and a list of 2-3 skills they still need to develop.

                Target Role (if specified): ${targetRole || "Not specified"}
                Verified Skills from Analysis: ${foundSkills || "Not specified"}
                Uploaded Resume Text:
                ${extractedResume ? extractedResume.slice(0, 6000) : "Not available (older record — use analysis summary below)."}

                Analysis Summary:
                ${JSON.stringify(feedback).slice(0, 2500)}

                STRICT GROUNDING RULES:
                - Distinguish entry-level/fresher roles from senior/experienced positions; never assume a fresher has prior full-time work experience.
                - Never invent degrees, certifications, companies, or projects not present in the resume.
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
                const response = await ai.chat(prompt, undefined, false, { model: 'gpt-4o' });
                if (response?.message?.content) {
                    const raw = typeof response.message.content === 'string'
                        ? response.message.content
                        : Array.isArray(response.message.content)
                            ? response.message.content.map((c: any) => c.text || '').join('')
                            : String(response.message.content);
                    const cleaned = raw.replace(/```json|```/g, '').trim();
                    const firstBrace = cleaned.indexOf('{');
                    const lastBrace = cleaned.lastIndexOf('}');
                    const jsonStr = firstBrace !== -1 && lastBrace !== -1 ? cleaned.slice(firstBrace, lastBrace + 1) : '{}';
                    const result = JSON.parse(jsonStr);
                    setPaths(Array.isArray(result.career_paths) ? result.career_paths : []);
                }
            } catch (error) {
                console.error("Failed to fetch career paths:", error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchCareerPaths();
    }, [feedback, resumeContext, ai]);

   return (
        // --- THIS IS THE FIX ---
        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm mt-8">
            <h3 className="text-2xl font-bold mb-4">Potential Career Paths</h3>
            
            {isLoading && <p className="text-gray-500">Analyzing future career opportunities...</p>}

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

            {!isLoading && paths.length === 0 && (
                <p className="text-gray-500">Could not generate career path recommendations at this time.</p>
            )}
        </div>
    );
}