// app/components/Chatbot.tsx
import { useEffect, useRef, useState } from "react";
import { usePuterStore } from "~/lib/puter";
import { extractAiText } from "~/lib/ai-utils";
import type { PreservedResumeContext } from "~/routes/resume";

interface ChatbotProps {
    feedback: any;
    resumePath?: string;
    resumeContext?: PreservedResumeContext;
    onClose?: () => void;
}

interface Message {
    role: "user" | "assistant" | "system";
    content: string;
}

export function Chatbot({ feedback, resumePath, resumeContext, onClose }: ChatbotProps) {
    const { ai } = usePuterStore();
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const extractedResume = resumeContext?.resumeText?.trim();
        const targetRole = resumeContext?.jobTitle?.trim();
        const targetCompany = resumeContext?.companyName?.trim();
        const targetJD = resumeContext?.jobDescription?.trim();

        const conciseSummary = {
            overallScore: feedback?.overallScore ?? null,
            atsScore: feedback?.ATS?.score ?? null,
            foundSkills: feedback?.skill_gap?.found_skills ?? [],
            missingSkills: feedback?.skill_gap?.missing_skills ?? [],
            topImprovements: [
                ...(feedback?.ATS?.tips?.filter((t: any) => t.type === "improve").map((t: any) => t.tip) ?? []),
                ...(feedback?.content?.tips?.filter((t: any) => t.type === "improve").map((t: any) => t.tip) ?? []),
            ].slice(0, 6),
        };

        const initialSystemMessage: Message = {
            role: "system",
            content: `You are 'CareerNavigate AI', an expert career coach.

TARGET ROLE: ${targetRole || "Not specified"}
TARGET COMPANY: ${targetCompany || "Not specified"}
${targetJD ? `TARGET JOB DESCRIPTION:\n${targetJD.slice(0, 1500)}\n` : ""}
UPLOADED RESUME TEXT:
${extractedResume ? extractedResume.slice(0, 6000) : "Not available in saved record (use analysis summary below)."}

RESUME ANALYSIS SUMMARY:
${JSON.stringify(conciseSummary)}

STRICT GROUNDING RULES:
- Base your answers strictly on the uploaded resume text, analysis summary, and job description above.
- Never invent degrees, skills, projects, companies, job experience, certifications, achievements, or numerical metrics.
- If requested information is missing from the resume, explicitly state that it is not mentioned in the resume.
- Do not assume a fresher or student has prior work experience unless explicitly stated in the resume.
- Clearly distinguish facts extracted from the resume from your AI-generated recommendations.`
        };

        setMessages([
            initialSystemMessage,
            { role: "assistant", content: "Hello! I've studied your resume. How can I help you improve it today?" }
        ]);
    }, [feedback, resumeContext]);

    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, [messages]);

    const handleSend = async () => {
        if (!input.trim() || isLoading) return;

        const userMsg: Message = { role: "user", content: input };
        const newHistory = [...messages, userMsg];
        
        setMessages(newHistory);
        setInput("");
        setIsLoading(true);

        try {
            // Keep system prompt + recent 12 turns to preserve continuity without unbounded token growth
            const systemMessages = newHistory.filter((m) => m.role === "system");
            const recentTurns = newHistory.filter((m) => m.role !== "system").slice(-12);
            const response = await ai.chat(
                [...systemMessages, ...recentTurns],
                undefined,
                false,
                { temperature: 0.35, maxOutputTokens: 1200 }
            );
            
            if (response && response.message) {
                const content = extractAiText(response);
                if (!content) {
                    throw new Error("Empty response from AI");
                }
                const aiMsg: Message = { role: "assistant", content };
                setMessages(prev => [...prev, aiMsg]);
            }
        } catch (error: any) {
            console.error("Chat error details:", error);
            const errMsg = error instanceof Error ? error.message : "Unable to reach the AI service right now. Please try again.";
            setMessages(prev => [...prev, { 
                role: "assistant", 
                content: errMsg
            }]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    return (
        <div className="flex flex-col h-full bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
            {/* Header with Close Button for Mobile/Overlay use */}
            <div className="bg-white border-b border-gray-100 p-4 flex justify-between items-center shadow-sm z-10">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-indigo-100 rounded-lg">
                        <img src="/icons/chatbot.svg" alt="AI" className="w-6 h-6" />
                    </div>
                    <div>
                        <h3 className="font-bold text-gray-800">AI Coach</h3>
                        <p className="text-xs text-green-600 flex items-center gap-1">
                            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                            Online
                        </p>
                    </div>
                </div>
                {onClose && (
                    <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
                        <img src="/icons/cross.svg" className="w-5 h-5 text-gray-500" />
                    </button>
                )}
            </div>

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-gray-50/50" ref={scrollRef}>
                {messages.filter(m => m.role !== 'system').map((msg, idx) => (
                    <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`
                            max-w-[85%] p-4 rounded-2xl shadow-sm text-sm leading-relaxed
                            ${msg.role === 'user' 
                                ? 'bg-blue-600 text-white rounded-br-none' 
                                : 'bg-white text-gray-800 border border-gray-100 rounded-bl-none'}
                        `}>
                            <div className="whitespace-pre-wrap">{msg.content}</div>
                        </div>
                    </div>
                ))}
                
                {isLoading && (
                    <div className="flex justify-start">
                        <div className="bg-white p-4 rounded-2xl rounded-bl-none border border-gray-100 shadow-sm flex items-center gap-2">
                            <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                            <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
                            <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
                        </div>
                    </div>
                )}
            </div>

            {/* Input Area */}
            <div className="p-4 bg-white border-t border-gray-100">
                <div className="relative flex items-end gap-2 bg-gray-50 border border-gray-200 rounded-xl p-2 focus-within:ring-2 focus-within:ring-blue-100 focus-within:border-blue-400 transition-all">
                    <textarea 
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Ask about your resume or interviews..."
                        className="w-full bg-transparent border-none focus:ring-0 text-sm max-h-32 resize-none py-3 px-2 text-gray-700 placeholder-gray-400"
                        rows={1}
                        style={{ minHeight: '44px' }} 
                    />
                    <button 
                        onClick={handleSend}
                        disabled={isLoading || !input.trim()}
                        className="p-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                        <img src="/icons/check.svg" className="w-5 h-5 invert" />
                    </button>
                </div>
            </div>
        </div>
    );
}