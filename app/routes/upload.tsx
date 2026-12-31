import { type FormEvent, useState } from "react";
import { AppHeader } from "~/components/AppHeader";
import FileUploader from "~/components/FileUploader";
import { ProtectedRoute } from "~/components/ProtectedRoute";
import { usePuterStore } from "~/lib/puter";
import { UI_BTN_PRIMARY, UI_CARD, UI_INPUT, UI_LABEL, UI_PAGE_BG, UI_TEXTAREA } from "~/lib/ui";
import { useNavigate } from "react-router";
import { convertPdfToImage, extractTextFromPdfDetailed } from "~/lib/pdf2img";
import { generateUUID } from "~/lib/utils";
import { normalizeResumeFeedback, safeParseAiJson } from "~/lib/ai-utils";
import { analyzeResumeTimeline, formatTimelineSummaryForPrompt } from "~/lib/resume-dates";
import { prepareInstructions } from "../../constants";

const MAX_RESUME_CHARS = 12000;

/**
 * Preserves both the beginning (header/summary/experience) and end (projects/education/skills)
 * when a multi-page resume exceeds 12,000 characters, instead of silently slicing off the end.
 */
function prepareResumeTextForAnalysis(
    fullText: string,
    maxChars = MAX_RESUME_CHARS
): { text: string; wasTruncated: boolean; originalLength: number } {
    const normalized = fullText.trim();
    if (normalized.length <= maxChars) {
        return { text: normalized, wasTruncated: false, originalLength: normalized.length };
    }

    const marker = `\n\n[... Middle portion condensed due to ${maxChars.toLocaleString()}-character limit (${normalized.length.toLocaleString()} total characters extracted) ...]\n\n`;
    const budget = maxChars - marker.length;
    const headChars = Math.floor(budget * 0.62);
    const tailChars = Math.max(0, budget - headChars);

    return {
        text: `${normalized.slice(0, headChars).trimEnd()}${marker}${normalized.slice(-tailChars).trimStart()}`,
        wasTruncated: true,
        originalLength: normalized.length,
    };
}

const UploadContent = () => {
    const { fs, ai, kv } = usePuterStore();
    const navigate = useNavigate();
    const [isProcessing, setIsProcessing] = useState(false);
    const [statusText, setStatusText] = useState("");
    const [extractionError, setExtractionError] = useState<string | null>(null);
    const [truncationNotice, setTruncationNotice] = useState<string | null>(null);
    const [file, setFile] = useState<File | null>(null);

    const handleFileSelect = (nextFile: File | null) => {
        setFile(nextFile);
        if (extractionError) setExtractionError(null);
        if (truncationNotice) setTruncationNotice(null);
    };

    const handleAnalyze = async ({
        companyName,
        jobTitle,
        jobDescription,
        file,
    }: {
        companyName: string;
        jobTitle: string;
        jobDescription: string;
        file: File;
    }) => {
        setIsProcessing(true);
        setExtractionError(null);
        setTruncationNotice(null);
        setStatusText("Starting...");

        let uploadedPdfPath: string | null = null;
        let uploadedImagePath: string | null = null;

        try {
            // 1. Extract and validate text BEFORE uploading/persisting or calling AI
            setStatusText("Reading resume content...");
            const extraction = await extractTextFromPdfDetailed(file);

            if (!extraction.ok) {
                setIsProcessing(false);
                setStatusText("");
                setExtractionError(
                    extraction.errorMessage ||
                        "We couldn't extract readable text from this PDF. Please upload a text-based PDF resume."
                );
                return;
            }

            const prepared = prepareResumeTextForAnalysis(extraction.text);
            if (prepared.wasTruncated) {
                setTruncationNotice(
                    `Note: Your resume has ${prepared.originalLength.toLocaleString()} characters. To fit the ${MAX_RESUME_CHARS.toLocaleString()}-character analysis limit, the beginning and end sections were preserved while the middle was condensed.`
                );
            }

            // 2. Upload File
            setStatusText("Uploading the file...");
            const uploadedFile = await fs.upload([file]);
            if (!uploadedFile) throw new Error("Failed to upload file");
            uploadedPdfPath = uploadedFile.path;

            // 3. Convert to Image
            setStatusText("Converting to image...");
            const imageFile = await convertPdfToImage(file);
            if (!imageFile.file) {
                throw new Error(imageFile.error || "Failed to convert PDF to image");
            }

            // 4. Upload Image
            setStatusText("Uploading the image...");
            const uploadedImage = await fs.upload([imageFile.file]);
            if (!uploadedImage) throw new Error("Failed to upload image");
            uploadedImagePath = uploadedImage.path;

            setStatusText("Preparing data...");
            const uuid = generateUUID();

            const data = {
                id: uuid,
                resumePath: uploadedFile.path,
                imagePath: uploadedImage.path,
                companyName,
                jobTitle,
                jobDescription,
                resumeText: prepared.text,
                wasTruncated: prepared.wasTruncated,
                extractedCharCount: prepared.originalLength,
                feedback: null as any,
            };

            // 5. Analyze with AI
            setStatusText("Analyzing...");

            const timeline = analyzeResumeTimeline(prepared.text);
            const timelineSummary = formatTimelineSummaryForPrompt(timeline);
            const instructions = prepareInstructions({
                companyName,
                jobTitle,
                jobDescription,
                timelineSummary,
            });
            const finalPrompt = `${instructions}\n\nHere is the full content of the resume to analyze:\n\n${prepared.text}`;

            const aiOptions = {
                responseFormat: "json" as const,
                temperature: 0.2,
                maxOutputTokens: 3072,
            };

            let feedbackResponse = await ai.chat(finalPrompt, undefined, false, aiOptions);
            if (!feedbackResponse) throw new Error("AI service returned no feedback");

            let parsedResult = safeParseAiJson(feedbackResponse, normalizeResumeFeedback);

            // Safe single retry if the first JSON response was malformed or incomplete
            if (!parsedResult.ok) {
                console.warn("Initial resume JSON parse failed, attempting single retry");
                feedbackResponse = await ai.chat(
                    `${finalPrompt}\n\nIMPORTANT: Return ONLY a single valid JSON object matching the schema.`,
                    undefined,
                    false,
                    aiOptions
                );
                if (feedbackResponse) {
                    parsedResult = safeParseAiJson(feedbackResponse, normalizeResumeFeedback);
                }
            }

            if (!parsedResult.ok) {
                throw new Error(parsedResult.error || "AI response did not contain valid resume analysis JSON");
            }

            data.feedback = parsedResult.data;

            // Save complete record (including resumeText and feedback) and Redirect
            await kv.set(`resume:${uuid}`, JSON.stringify(data));
            setStatusText("Analysis complete, redirecting...");
            navigate(`/resume/${uuid}`);
        } catch (error: unknown) {
            // Clean up temporary files uploaded during this failed attempt without affecting other records
            await Promise.allSettled([
                uploadedPdfPath ? fs.delete(uploadedPdfPath) : Promise.resolve(),
                uploadedImagePath ? fs.delete(uploadedImagePath) : Promise.resolve(),
            ]);

            const msg = error instanceof Error ? error.message : "Unknown error";
            console.error("Analysis failed:", msg);
            setStatusText(`Error: ${msg}`);
            setExtractionError(`Analysis failed: ${msg}`);
            setIsProcessing(false);
        }
    };

    const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const form = e.currentTarget.closest("form");
        if (!form) return;
        const formData = new FormData(form);

        const companyName = (formData.get("company-name") as string) || "";
        const jobTitle = (formData.get("job-title") as string) || "";
        const jobDescription = (formData.get("job-description") as string) || "";

        if (!file) return;

        handleAnalyze({ companyName, jobTitle, jobDescription, file });
    };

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
                            {isProcessing
                                ? statusText
                                : "Drop your resume for an ATS score, skill gap check, and improvement tips."}
                        </p>
                    </div>

                    {isProcessing ? (
                        <div className={`${UI_CARD} p-8 text-center space-y-4`}>
                            <p className="text-base font-semibold text-blue-700">{statusText}</p>
                            {truncationNotice && (
                                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                    {truncationNotice}
                                </p>
                            )}
                            <img
                                src="/images/resume-scan.gif"
                                alt="Scanning resume"
                                className="w-full max-w-md mx-auto rounded-xl"
                            />
                        </div>
                    ) : (
                        <div className={`${UI_CARD} p-6 sm:p-8`}>
                            {extractionError && (
                                <div
                                    className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium"
                                    role="alert"
                                >
                                    {extractionError}
                                </div>
                            )}
                            <form id="upload-form" onSubmit={handleSubmit} className="!gap-5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                                    <div className="w-full">
                                        <label htmlFor="company-name" className={UI_LABEL}>
                                            Company Name
                                        </label>
                                        <input
                                            type="text"
                                            name="company-name"
                                            placeholder="e.g. Google"
                                            id="company-name"
                                            className={UI_INPUT}
                                        />
                                    </div>
                                    <div className="w-full">
                                        <label htmlFor="job-title" className={UI_LABEL}>
                                            Job Title
                                        </label>
                                        <input
                                            type="text"
                                            name="job-title"
                                            placeholder="e.g. Frontend Developer"
                                            id="job-title"
                                            className={UI_INPUT}
                                        />
                                    </div>
                                </div>

                                <div className="w-full">
                                    <label htmlFor="job-description" className={UI_LABEL}>
                                        Job Description
                                    </label>
                                    <textarea
                                        rows={5}
                                        name="job-description"
                                        placeholder="Paste the job description for tailored ATS & skill-gap analysis..."
                                        id="job-description"
                                        className={UI_TEXTAREA}
                                    />
                                </div>

                                <div className="w-full">
                                    <label htmlFor="uploader" className={UI_LABEL}>
                                        Upload Resume (PDF)
                                    </label>
                                    <FileUploader file={file} onFileSelect={handleFileSelect} />
                                </div>

                                <button
                                    className={`${UI_BTN_PRIMARY} w-full py-3 text-[15px] sm:text-base`}
                                    type="submit"
                                    disabled={!file || isProcessing}
                                >
                                    {isProcessing ? "Analyzing..." : "Analyze Resume"}
                                </button>
                            </form>
                        </div>
                    )}
                </div>
            </section>
        </main>
    );
};

const Upload = () => (
    <ProtectedRoute>
        <UploadContent />
    </ProtectedRoute>
);

export default Upload;
