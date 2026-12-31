// app/routes/resume.tsx

import { Link, useParams } from "react-router";
import { useEffect, useState } from "react";
import { usePuterStore } from "~/lib/puter";
import { LinkedInOptimizer } from "~/components/LinkedInOptimizer";
import { ProtectedRoute } from "~/components/ProtectedRoute";
import { AppHeader } from "~/components/AppHeader";
import { UI_PAGE_BG, UI_BTN_SECONDARY } from "~/lib/ui";

// Components
import Summary from "~/components/Summary";
import ATS from "~/components/ATS";
import Details from "~/components/Details";
import { SkillGap } from "~/components/SkillGap";
import { Chatbot } from "~/components/Chatbot";
import { JobRecommendations } from "~/components/JobRecommendations";
import { CareerPath } from "~/components/CareerPath";
import { FeatureCard } from "~/components/FeatureCard";



export const meta = () => ([
    { title: 'CareerNavigate | Dashboard' },
    { name: 'description', content: 'AI Career Dashboard' },
]);

// Added 'linkedin' to the ViewMode type
type ViewMode = 'dashboard' | 'ats' | 'details' | 'skills' | 'jobs' | 'career' | 'chat' | 'linkedin';

export interface PreservedResumeContext {
    id: string;
    resumeText: string;
    jobTitle: string;
    companyName: string;
    jobDescription: string;
    resumePath: string;
}

const ResumeContent = () => {
    const { fs, kv } = usePuterStore();
    const { id } = useParams();
    
    // State
    const [imageUrl, setImageUrl] = useState('');
    const [resumeUrl, setResumeUrl] = useState('');
    const [resumePath, setResumePath] = useState('');
    const [resumeContext, setResumeContext] = useState<PreservedResumeContext>({
        id: '',
        resumeText: '',
        jobTitle: '',
        companyName: '',
        jobDescription: '',
        resumePath: '',
    });
    const [feedback, setFeedback] = useState<any | null>(null);
    const [loadStatus, setLoadStatus] = useState<'loading' | 'ready' | 'not_found' | 'error'>('loading');
    const [loadError, setLoadError] = useState<string | null>(null);
    const [wasTruncated, setWasTruncated] = useState(false);
    const [view, setView] = useState<ViewMode>('dashboard');

    // Load Data (only mounts after ProtectedRoute confirms auth)
    useEffect(() => {
        let cancelled = false;
        let createdResumeUrl = '';
        let createdImageUrl = '';

        setLoadStatus('loading');
        setLoadError(null);
        setFeedback(null);
        setImageUrl('');
        setResumeUrl('');

        const loadResume = async () => {
            if (!id) {
                if (!cancelled) {
                    setLoadStatus('not_found');
                    setLoadError('No resume ID was provided.');
                }
                return;
            }

            try {
                const resume = await kv.get(`resume:${id}`);
                if (cancelled) return;

                if (!resume) {
                    setLoadStatus('not_found');
                    setLoadError('This resume analysis could not be found. It may have been deleted or belong to another account.');
                    return;
                }

                const data = JSON.parse(resume);
                if (!data || typeof data !== 'object' || !data.feedback) {
                    setLoadStatus('error');
                    setLoadError('The saved resume record is incomplete or corrupted.');
                    return;
                }

                setFeedback(data.feedback);
                setWasTruncated(Boolean(data.wasTruncated));
                setResumePath(data.resumePath || '');
                setResumeContext({
                    id: String(data.id || id),
                    resumeText: typeof data.resumeText === 'string' ? data.resumeText : '',
                    jobTitle: typeof data.jobTitle === 'string' ? data.jobTitle : '',
                    companyName: typeof data.companyName === 'string' ? data.companyName : '',
                    jobDescription: typeof data.jobDescription === 'string' ? data.jobDescription : '',
                    resumePath: typeof data.resumePath === 'string' ? data.resumePath : '',
                });
                setLoadStatus('ready');

                if (data.resumePath) {
                    const resumeBlob = await fs.read(data.resumePath);
                    if (!cancelled && resumeBlob) {
                        const pdfBlob = new Blob([resumeBlob], { type: 'application/pdf' });
                        createdResumeUrl = URL.createObjectURL(pdfBlob);
                        setResumeUrl(createdResumeUrl);
                    }
                }
                if (data.imagePath) {
                    const imageBlob = await fs.read(data.imagePath);
                    if (!cancelled && imageBlob) {
                        createdImageUrl = URL.createObjectURL(imageBlob);
                        setImageUrl(createdImageUrl);
                    }
                }
            } catch (err) {
                if (!cancelled) {
                    setLoadStatus('error');
                    setLoadError(err instanceof Error ? err.message : 'Failed to load resume analysis.');
                }
            }
        };

        loadResume();

        return () => {
            cancelled = true;
            if (createdResumeUrl) URL.revokeObjectURL(createdResumeUrl);
            if (createdImageUrl) URL.revokeObjectURL(createdImageUrl);
        };
    }, [id, fs, kv]);

    const backToDash = () => setView('dashboard');

    if (loadStatus === 'loading') {
        return (
            <div className="flex items-center justify-center h-screen bg-gray-50">
                 <img src="/images/resume-scan-2.gif" className="w-96" alt="Loading..." />
            </div>
        );
    }

    if (loadStatus === 'not_found' || loadStatus === 'error' || !feedback) {
        return (
            <div className={UI_PAGE_BG}>
                <AppHeader title="Resume Analysis" />
                <div className="max-w-xl mx-auto px-4 py-16">
                    <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center shadow-sm space-y-4">
                        <h2 className="text-xl font-bold text-gray-900">
                            {loadStatus === 'not_found' ? 'Resume Analysis Not Found' : 'Unable to Load Analysis'}
                        </h2>
                        <p className="text-sm text-gray-600">
                            {loadError || 'We could not load this resume analysis.'}
                        </p>
                        <div className="flex items-center justify-center gap-3 pt-2">
                            <Link to="/upload" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors">
                                Upload a Resume
                            </Link>
                            <Link to="/" className={UI_BTN_SECONDARY}>
                                Back to Home
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={UI_PAGE_BG}>
            <AppHeader
                title={view === 'dashboard' ? 'Career Command Center' : view === 'linkedin' ? 'LinkedIn Optimizer' : view.toUpperCase()}
                rightActions={
                    view !== 'dashboard' ? (
                        <button onClick={backToDash} className={UI_BTN_SECONDARY}>
                            ← Back to Dashboard
                        </button>
                    ) : undefined
                }
            />

            <main className="container mx-auto p-6 flex flex-col lg:flex-row gap-8 max-w-7xl">
                
                {/* LEFT SIDE: Resume Preview */}
                <section className={`hidden lg:block w-1/3 h-[calc(100vh-120px)] sticky top-24 transition-all duration-500 ${view === 'chat' ? 'w-1/4' : ''}`}>
                    <div className="h-full bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden relative group">
                        {imageUrl ? (
                            <div className="w-full h-full overflow-y-auto custom-scrollbar p-2">
                                <img src={imageUrl} className="w-full h-auto rounded-lg shadow-sm" alt="Resume Preview" />
                            </div>
                        ) : (
                            <div className="flex items-center justify-center h-full text-gray-400">No Preview</div>
                        )}
                         {resumeUrl && (
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <a href={resumeUrl} target="_blank" rel="noopener noreferrer" className="bg-white text-gray-900 px-6 py-3 rounded-[10px] font-bold hover:scale-105 transition-transform">
                                    Open Full PDF
                                </a>
                            </div>
                        )}
                    </div>
                </section>

                {/* RIGHT SIDE: Dashboard or Features */}
                <section className={`w-full lg:w-2/3 min-h-[calc(100vh-120px)] transition-all duration-500 ${view === 'chat' ? 'lg:w-3/4' : ''}`}>
                    
                    {view === 'dashboard' && (
                        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-700">
                            {/* Summary Card */}
                            <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 relative overflow-hidden">
                                <div className="relative z-10 space-y-4">
                                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-gray-600">
                                        <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                                            {resumeContext.jobTitle
                                                ? `Target: ${resumeContext.jobTitle}${resumeContext.companyName ? ` at ${resumeContext.companyName}` : ''}`
                                                : resumeContext.companyName
                                                ? `Target Company: ${resumeContext.companyName}`
                                                : 'General Resume Assessment'}
                                        </span>
                                        {!resumeContext.jobDescription.trim() && (
                                            <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-600">
                                                No job description provided (general assessment)
                                            </span>
                                        )}
                                        {wasTruncated && (
                                            <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                                Long resume condensed to 12,000 chars
                                            </span>
                                        )}
                                    </div>
                                    <Summary feedback={feedback} />
                                </div>
                                <div className="absolute top-0 right-0 w-64 h-64 bg-blue-50 rounded-full blur-3xl -mr-16 -mt-16 z-0"></div>
                            </div>

                            {/* Feature Grid */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FeatureCard 
                                    title="AI Career Assistant" 
                                    description="Chat with an expert AI that knows your resume inside out."
                                    icon="/icons/chatbot.svg" 
                                    onClick={() => setView('chat')}
                                   
                                    delay={0}
                                />
                                
                                {/* NEW: LinkedIn Card */}
                                <FeatureCard 
                                    title="LinkedIn Optimizer" 
                                    description="Optimize your profile & generate networking messages."
                                    icon="/icons/check.svg" // Use generic check or dedicated icon
                                    onClick={() => setView('linkedin')}
                                  
                                    delay={50}
                                />

                                <FeatureCard 
                                    title="Job Finder" 
                                    description="Real job listings matched to your resume keywords."
                                    icon="/icons/pin.svg"
                                    onClick={() => setView('jobs')}
                                    delay={100}
                                />
                                <FeatureCard 
                                    title="ATS Score Analysis" 
                                    description="Detailed breakdown of how parsing software reads your resume."
                                    icon="/icons/ats-warning.svg"
                                    onClick={() => setView('ats')}
                                    delay={200}
                                />
                                <FeatureCard 
                                    title="Content Review" 
                                    description="Grammar, tone, and impact analysis of your bullet points."
                                    icon="/icons/info.svg"
                                    onClick={() => setView('details')}
                                    delay={300}
                                />
                                <FeatureCard 
                                    title="Skill Gap Analysis" 
                                    description="Compare your skills against market demands."
                                    icon="/icons/skill-gap.svg"
                                    onClick={() => setView('skills')}
                                    delay={400}
                                />
                                <FeatureCard 
                                    title="Career Path" 
                                    description="Future role suggestions and growth trajectory."
                                    icon="/icons/career-path.svg"
                                    onClick={() => setView('career')}
                                    delay={500}
                                />
                            </div>
                        </div>
                    )}

                    {/* Feature Views */}
                    {view === 'ats' && <div className="animate-in slide-in-from-right"><ATS score={feedback.ATS?.score || 0} suggestions={feedback.ATS?.tips || []} resumeContext={resumeContext} /></div>}
                    {view === 'details' && <div className="animate-in slide-in-from-right"><Details feedback={feedback} resumeContext={resumeContext} /></div>}
                    {view === 'skills' && <div className="animate-in slide-in-from-right"><SkillGap feedback={feedback} resumeContext={resumeContext} /></div>}
                    {view === 'jobs' && <div className="animate-in slide-in-from-right"><JobRecommendations feedback={feedback} resumeContext={resumeContext} /></div>}
                    {view === 'career' && <div className="animate-in slide-in-from-right"><CareerPath feedback={feedback} resumeContext={resumeContext} /></div>}
                    
                    {/* NEW: LinkedIn View */}
               
                    {view === 'chat' && (
                        <div className="h-[calc(100vh-140px)] animate-in slide-in-from-right">
                            <Chatbot feedback={feedback} resumePath={resumePath} resumeContext={resumeContext} onClose={backToDash} />
                        </div>
                    )}
                    {view === 'linkedin' && (
    <div className="animate-in slide-in-from-right">
        <LinkedInOptimizer feedback={feedback} resumeContext={resumeContext} />
    </div>
)}

                </section>
            </main>
        </div>
    );
}

const Resume = () => (
    <ProtectedRoute>
        <ResumeContent />
    </ProtectedRoute>
);

export default Resume;