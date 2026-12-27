import {type FormEvent, useState} from 'react'
import {AppHeader} from "~/components/AppHeader";
import FileUploader from "~/components/FileUploader";
import {ProtectedRoute} from "~/components/ProtectedRoute";
import {usePuterStore} from "~/lib/puter";
import {UI_BTN_PRIMARY, UI_CARD, UI_INPUT, UI_LABEL, UI_PAGE_BG, UI_TEXTAREA} from "~/lib/ui";
import {useNavigate} from "react-router";
import {convertPdfToImage, extractTextFromPdf} from "~/lib/pdf2img"; // Import the new function
import {generateUUID} from "~/lib/utils";
import {prepareInstructions} from "../../constants";

const UploadContent = () => {
    const { fs, ai, kv } = usePuterStore();
    const navigate = useNavigate();
    const [isProcessing, setIsProcessing] = useState(false);
    const [statusText, setStatusText] = useState('');
    const [extractionError, setExtractionError] = useState<string | null>(null);
    const [file, setFile] = useState<File | null>(null);

    const handleFileSelect = (file: File | null) => {
        setFile(file);
        if (extractionError) setExtractionError(null);
    }

    const handleAnalyze = async ({ companyName, jobTitle, jobDescription, file }: { companyName: string, jobTitle: string, jobDescription: string, file: File  }) => {
        setIsProcessing(true);
        setExtractionError(null);
        setStatusText('Starting...');

        try {
            // 1. Extract and validate text BEFORE uploading/persisting or calling AI
            setStatusText('Reading resume content...');
            const resumeText = await extractTextFromPdf(file);
            const meaningfulText = resumeText
                .replace(/---\s*Page\s+\d+\s*---/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();

            if (!meaningfulText || meaningfulText.length < 50) {
                setIsProcessing(false);
                setStatusText('');
                setExtractionError(
                    "We couldn't read enough text from this PDF. It may be a scanned or image-based PDF. Please upload a text-based PDF resume so we can analyze your actual content."
                );
                return;
            }

            // 2. Upload File
            setStatusText('Uploading the file...');
            const uploadedFile = await fs.upload([file]);
            if(!uploadedFile) throw new Error('Failed to upload file');

            // 3. Convert to Image
            setStatusText('Converting to image...');
            const imageFile = await convertPdfToImage(file);
            if(!imageFile.file) throw new Error('Failed to convert PDF to image');

            // 4. Upload Image
            setStatusText('Uploading the image...');
            const uploadedImage = await fs.upload([imageFile.file]);
            if(!uploadedImage) throw new Error('Failed to upload image');

            setStatusText('Preparing data...');
            const uuid = generateUUID();
            
            const data = {
                id: uuid,
                resumePath: uploadedFile.path,
                imagePath: uploadedImage.path,
                companyName, 
                jobTitle, 
                jobDescription,
                resumeText: resumeText.trim(),
                feedback: null as any,
            };

            // 5. Analyze with AI
            setStatusText('Analyzing...');
            
            // Combine instructions with the ACTUAL resume text
            const instructions = prepareInstructions({ jobTitle, jobDescription });
            const finalPrompt = `${instructions}\n\nHere is the full content of the resume to analyze:\n\n${resumeText}`;

            // Use ai.chat directly with the text prompt
            const feedbackResponse = await ai.chat(
                finalPrompt, 
                undefined, 
                false, 
                { model: 'gpt-4o' }
            );

            if (!feedbackResponse) throw new Error('AI service returned no feedback');

            let feedbackText = typeof feedbackResponse.message.content === 'string'
                ? feedbackResponse.message.content
                : feedbackResponse.message.content[0].text;

            console.log("Raw AI Response:", feedbackText);

            // Clean Markdown
            feedbackText = feedbackText.replace(/```json/g, '').replace(/```/g, '');

            // Extract JSON
            const firstBrace = feedbackText.indexOf('{');
            const lastBrace = feedbackText.lastIndexOf('}');
            
            if (firstBrace !== -1 && lastBrace !== -1) {
                feedbackText = feedbackText.substring(firstBrace, lastBrace + 1);
            } else {
                throw new Error("AI response did not contain valid JSON");
            }

            data.feedback = JSON.parse(feedbackText);

            // Save complete record (including resumeText and feedback) and Redirect
            await kv.set(`resume:${uuid}`, JSON.stringify(data));
            setStatusText('Analysis complete, redirecting...');
            navigate(`/resume/${uuid}`);

        } catch (error: any) {
            console.error("Analysis failed:", error);
            const msg = error instanceof Error ? error.message : "Unknown error";
            setStatusText(`Error: ${msg}`);
            setExtractionError(`Analysis failed: ${msg}`);
            setIsProcessing(false);
        }
    }

    const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const form = e.currentTarget.closest('form');
        if(!form) return;
        const formData = new FormData(form);

        const companyName = formData.get('company-name') as string;
        const jobTitle = formData.get('job-title') as string;
        const jobDescription = formData.get('job-description') as string;

        if(!file) return;

        handleAnalyze({ companyName, jobTitle, jobDescription, file });
    }

    return (
        <main className={`${UI_PAGE_BG} !pt-0 flex flex-col`}>
            <AppHeader title="Resume Analyzer" />

            <section className="flex-1 px-4 sm:px-6 py-10 sm:py-14">
                <div className="max-w-2xl mx-auto space-y-8">
                    <div className="text-center space-y-3">
                        <h1 className="!text-3xl sm:!text-5xl !font-black !tracking-tight !text-gray-900 !bg-none !text-fill-current">
                            Smart feedback for your{" "}
                            <span className="bg-gradient-to-r from-blue-600 to-violet-600 bg-clip-text text-transparent">
                                dream job
                            </span>
                        </h1>
                        <p className="text-[15px] sm:text-base text-gray-600">
                            {isProcessing ? statusText : "Drop your resume for an ATS score, skill gap check, and improvement tips."}
                        </p>
                    </div>

                    {isProcessing ? (
                        <div className={`${UI_CARD} p-8 text-center space-y-4`}>
                            <p className="text-base font-semibold text-blue-700">{statusText}</p>
                            <img src="/images/resume-scan.gif" alt="Scanning resume" className="w-full max-w-md mx-auto rounded-xl" />
                        </div>
                    ) : (
                        <div className={`${UI_CARD} p-6 sm:p-8`}>
                            {extractionError && (
                                <div className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium" role="alert">
                                    {extractionError}
                                </div>
                            )}
                            <form id="upload-form" onSubmit={handleSubmit} className="!gap-5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                                    <div className="w-full">
                                        <label htmlFor="company-name" className={UI_LABEL}>Company Name</label>
                                        <input type="text" name="company-name" placeholder="e.g. Google" id="company-name" className={UI_INPUT} />
                                    </div>
                                    <div className="w-full">
                                        <label htmlFor="job-title" className={UI_LABEL}>Job Title</label>
                                        <input type="text" name="job-title" placeholder="e.g. Frontend Developer" id="job-title" className={UI_INPUT} />
                                    </div>
                                </div>

                                <div className="w-full">
                                    <label htmlFor="job-description" className={UI_LABEL}>Job Description</label>
                                    <textarea rows={5} name="job-description" placeholder="Paste the job description for tailored ATS & skill-gap analysis..." id="job-description" className={UI_TEXTAREA} />
                                </div>

                                <div className="w-full">
                                    <label htmlFor="uploader" className={UI_LABEL}>Upload Resume (PDF)</label>
                                    <FileUploader onFileSelect={handleFileSelect} />
                                </div>

                                <button
                                    className={`${UI_BTN_PRIMARY} w-full py-3 text-[15px] sm:text-base`}
                                    type="submit"
                                    disabled={!file || isProcessing}
                                >
                                    {isProcessing ? 'Analyzing...' : 'Analyze Resume'}
                                </button>
                            </form>
                        </div>
                    )}
                </div>
            </section>
        </main>
    )
}

const Upload = () => (
    <ProtectedRoute>
        <UploadContent />
    </ProtectedRoute>
);

export default Upload