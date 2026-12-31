export interface PdfConversionResult {
    imageUrl: string;
    file: File | null;
    error?: string;
}

export type PdfExtractionErrorCode =
    | "EMPTY_FILE"
    | "ENCRYPTED"
    | "CORRUPTED"
    | "SCANNED_OR_EMPTY"
    | "UNKNOWN";

export interface PdfExtractionResult {
    ok: boolean;
    text: string;
    pageCount: number;
    errorCode?: PdfExtractionErrorCode;
    errorMessage?: string;
}

let pdfjsLib: any = null;
let loadPromise: Promise<any> | null = null;

async function loadPdfJs(): Promise<any> {
    if (pdfjsLib) return pdfjsLib;
    if (loadPromise) return loadPromise;

    // @ts-expect-error - pdfjs-dist/build/pdf.mjs is not a module
    loadPromise = import("pdfjs-dist/build/pdf.mjs").then((lib) => {
        lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        pdfjsLib = lib;
        return lib;
    });

    return loadPromise;
}

function classifyPdfError(err: unknown): { code: PdfExtractionErrorCode; message: string } {
    const name = err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";
    const msg = err instanceof Error ? err.message : String(err || "");
    const combined = `${name} ${msg}`.toLowerCase();

    if (name === "PasswordException" || combined.includes("password") || combined.includes("encrypted")) {
        return {
            code: "ENCRYPTED",
            message: "This PDF is password-protected. Please remove the password or export an unlocked PDF and try again.",
        };
    }

    if (
        name === "InvalidPDFException" ||
        name === "MissingPDFException" ||
        name === "UnexpectedResponseException" ||
        combined.includes("invalid pdf") ||
        combined.includes("corrupt") ||
        combined.includes("formaterror")
    ) {
        return {
            code: "CORRUPTED",
            message: "This PDF appears to be corrupted or unreadable. Please re-export it as a standard PDF and try again.",
        };
    }

    return {
        code: "UNKNOWN",
        message: "Could not read this PDF file. Please verify it is a valid, text-based PDF and try again.",
    };
}

function extractLinesFromTextItems(items: any[]): string {
    const lines: string[] = [];
    let currentLine = "";
    let lastY: number | null = null;

    for (const item of items) {
        const str = typeof item?.str === "string" ? item.str : "";
        const y = Array.isArray(item?.transform) && typeof item.transform[5] === "number"
            ? item.transform[5]
            : null;

        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2.5) {
            const trimmed = currentLine.replace(/[ \t]+/g, " ").trim();
            if (trimmed) lines.push(trimmed);
            currentLine = "";
        }

        if (str) {
            currentLine += currentLine && !currentLine.endsWith(" ") && !str.startsWith(" ")
                ? ` ${str}`
                : str;
        }

        if (item?.hasEOL) {
            const trimmed = currentLine.replace(/[ \t]+/g, " ").trim();
            if (trimmed) lines.push(trimmed);
            currentLine = "";
            lastY = null;
        } else if (y !== null) {
            lastY = y;
        }
    }

    const tail = currentLine.replace(/[ \t]+/g, " ").trim();
    if (tail) lines.push(tail);

    return lines.join("\n");
}

export async function convertPdfToImage(
    file: File
): Promise<PdfConversionResult> {
    try {
        if (!file || file.size === 0) {
            return { imageUrl: "", file: null, error: "PDF file is empty." };
        }

        const lib = await loadPdfJs();
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await lib.getDocument({ data: arrayBuffer }).promise;
        const page = await pdf.getPage(1);

        const viewport = page.getViewport({ scale: 4 });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");

        canvas.width = viewport.width;
        canvas.height = viewport.height;

        if (context) {
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = "high";
        }

        await page.render({ canvasContext: context!, viewport }).promise;

        return new Promise((resolve) => {
            canvas.toBlob(
                (blob) => {
                    if (blob) {
                        const originalName = file.name.replace(/\.pdf$/i, "");
                        const imageFile = new File([blob], `${originalName}.png`, {
                            type: "image/png",
                        });

                        resolve({
                            imageUrl: URL.createObjectURL(blob),
                            file: imageFile,
                        });
                    } else {
                        resolve({
                            imageUrl: "",
                            file: null,
                            error: "Failed to create image blob",
                        });
                    }
                },
                "image/png",
                1.0
            );
        });
    } catch (err) {
        const classified = classifyPdfError(err);
        return {
            imageUrl: "",
            file: null,
            error: classified.message,
        };
    }
}

/**
 * Extracts text from a PDF with structured error classification and line-break preservation.
 */
export async function extractTextFromPdfDetailed(file: File): Promise<PdfExtractionResult> {
    if (!file || file.size === 0) {
        return {
            ok: false,
            text: "",
            pageCount: 0,
            errorCode: "EMPTY_FILE",
            errorMessage: "The selected PDF file is empty (0 bytes). Please upload a valid resume PDF.",
        };
    }

    try {
        const lib = await loadPdfJs();
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await lib.getDocument({ data: arrayBuffer }).promise;

        let fullText = "";
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            const pageText = extractLinesFromTextItems(textContent.items || []);
            if (pageText.trim()) {
                fullText += `\n--- Page ${i} ---\n${pageText}\n`;
            }
        }

        const meaningfulText = fullText
            .replace(/---\s*Page\s+\d+\s*---/g, " ")
            .replace(/\s+/g, " ")
            .trim();

        if (!meaningfulText || meaningfulText.length < 50) {
            return {
                ok: false,
                text: fullText.trim(),
                pageCount: pdf.numPages || 0,
                errorCode: "SCANNED_OR_EMPTY",
                errorMessage:
                    "We couldn't extract enough readable text from this PDF. It appears to be scanned, image-only, or empty (OCR is not supported). Please upload a text-based PDF resume.",
            };
        }

        return {
            ok: true,
            text: fullText.trim(),
            pageCount: pdf.numPages || 1,
        };
    } catch (err) {
        const classified = classifyPdfError(err);
        return {
            ok: false,
            text: "",
            pageCount: 0,
            errorCode: classified.code,
            errorMessage: classified.message,
        };
    }
}

export async function extractTextFromPdf(file: File): Promise<string> {
    const result = await extractTextFromPdfDetailed(file);
    return result.ok ? result.text : "";
}
