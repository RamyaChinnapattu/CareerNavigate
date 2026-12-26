import {useState, useCallback} from 'react'
import {useDropzone} from 'react-dropzone'
import { formatSize } from '../lib/utils'

interface FileUploaderProps {
    onFileSelect?: (file: File | null) => void;
}

const FileUploader = ({ onFileSelect }: FileUploaderProps) => {
    const onDrop = useCallback((acceptedFiles: File[]) => {
        const file = acceptedFiles[0] || null;

        onFileSelect?.(file);
    }, [onFileSelect]);

    const maxFileSize = 20 * 1024 * 1024; // 20MB in bytes

    const {getRootProps, getInputProps, isDragActive, acceptedFiles} = useDropzone({
        onDrop,
        multiple: false,
        accept: { 'application/pdf': ['.pdf']},
        maxSize: maxFileSize,
    })

    const file = acceptedFiles[0] || null;



    return (
        <div
            {...getRootProps()}
            className={`w-full rounded-[14px] border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                isDragActive
                    ? "border-blue-500 bg-blue-50/60"
                    : "border-gray-200 bg-[#F8FAFC] hover:border-blue-400 hover:bg-blue-50/40"
            }`}
        >
            <input {...getInputProps()} />

            {file ? (
                <div
                    className="flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-[10px] px-4 py-3 text-left shadow-xs"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="flex items-center gap-3 min-w-0">
                        <img src="/images/pdf.png" alt="pdf" className="size-10 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-[15px] font-medium text-gray-800 truncate">
                                {file.name}
                            </p>
                            <p className="text-[13px] text-gray-500">
                                {formatSize(file.size)}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="p-2 rounded-[10px] text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        onClick={() => onFileSelect?.(null)}
                        title="Remove file"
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
                        </span> or drag and drop
                    </p>
                    <p className="text-[13px] sm:text-sm text-gray-500">PDF (max {formatSize(maxFileSize)})</p>
                </div>
            )}
        </div>
    )
}
export default FileUploader
