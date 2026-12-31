import { useState, useCallback, useEffect } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { formatSize } from "../lib/utils";

interface FileUploaderProps {
    file?: File | null;
    onFileSelect?: (file: File | null) => void;
}

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB in bytes

const FileUploader = ({ file: controlledFile, onFileSelect }: FileUploaderProps) => {
    const [internalFile, setInternalFile] = useState<File | null>(null);
    const [rejectionError, setRejectionError] = useState<string | null>(null);

    useEffect(() => {
        if (controlledFile !== undefined) {
            setInternalFile(controlledFile);
        }
    }, [controlledFile]);

    const activeFile = controlledFile !== undefined ? controlledFile : internalFile;

    const onDrop = useCallback(
        (acceptedFiles: File[]) => {
            const nextFile = acceptedFiles[0] || null;
            if (!nextFile) return;

            if (nextFile.size === 0) {
                setRejectionError("The selected PDF file is empty (0 bytes). Please upload a valid resume.");
                setInternalFile(null);
                onFileSelect?.(null);
                return;
            }

            setRejectionError(null);
            setInternalFile(nextFile);
            onFileSelect?.(nextFile);
        },
        [onFileSelect]
    );

    const onDropRejected = useCallback(
        (rejections: FileRejection[]) => {
            const first = rejections[0];
            const err = first?.errors?.[0];
            let message = "This file could not be accepted. Please upload a valid PDF under 20 MB.";

            if (err?.code === "file-too-large") {
                message = `File is too large. Maximum allowed size is ${formatSize(MAX_FILE_SIZE)}.`;
            } else if (err?.code === "file-invalid-type") {
                message = "Unsupported file type. Please upload a PDF (.pdf) file.";
            } else if (err?.code === "too-many-files") {
                message = "Please upload only one PDF resume at a time.";
            }

            setRejectionError(message);
            setInternalFile(null);
            onFileSelect?.(null);
        },
        [onFileSelect]
    );

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        onDropRejected,
        multiple: false,
        accept: { "application/pdf": [".pdf"] },
        maxSize: MAX_FILE_SIZE,
    });

    const handleClearFile = () => {
        setRejectionError(null);
        setInternalFile(null);
        onFileSelect?.(null);
    };

    return (
        <div className="w-full space-y-2">
            <div
                {...getRootProps()}
                className={`w-full rounded-[14px] border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                    isDragActive
                        ? "border-blue-500 bg-blue-50/60"
                        : "border-gray-200 bg-[#F8FAFC] hover:border-blue-400 hover:bg-blue-50/40"
                }`}
            >
                <input {...getInputProps()} id="uploader" />

                {activeFile ? (
                    <div
                        className="flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-[10px] px-4 py-3 text-left shadow-xs"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center gap-3 min-w-0">
                            <img src="/images/pdf.png" alt="pdf" className="size-10 shrink-0" />
                            <div className="min-w-0">
                                <p className="text-[15px] font-medium text-gray-800 truncate">
                                    {activeFile.name}
                                </p>
                                <p className="text-[13px] text-gray-500">
                                    {formatSize(activeFile.size)}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            className="p-2 rounded-[10px] text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            onClick={handleClearFile}
                            title="Remove file"
                            aria-label="Remove selected file"
                        >
                            <img src="/icons/cross.svg" alt="remove" className="w-4 h-4" />
                        </button>
                    </div>
                ) : (
                    <div className="space-y-2 py-2">
                        <div className="mx-auto w-12 h-12 rounded-[10px] bg-blue-50 text-blue-600 flex items-center justify-center">
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                            </svg>
                        </div>
                        <p className="text-[15px] sm:text-base text-gray-600">
                            <span className="font-semibold text-blue-600">
                                Click to upload
                            </span>{" "}
                            or drag and drop
                        </p>
                        <p className="text-[13px] sm:text-sm text-gray-500">
                            PDF (max {formatSize(MAX_FILE_SIZE)})
                        </p>
                    </div>
                )}
            </div>

            {rejectionError && (
                <p className="text-sm text-red-600 font-medium" role="alert">
                    {rejectionError}
                </p>
            )}
        </div>
    );
};

export default FileUploader;
