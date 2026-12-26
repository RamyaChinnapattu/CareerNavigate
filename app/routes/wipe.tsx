import { useEffect, useState } from "react";
import { usePuterStore } from "~/lib/puter";
import { ProtectedRoute } from "~/components/ProtectedRoute";
import { AppHeader } from "~/components/AppHeader";
import { UI_PAGE_BG, UI_CARD, UI_BTN_DANGER } from "~/lib/ui";

const WipeContent = () => {
    const { auth, isLoading, error, fs, kv } = usePuterStore();
    const [files, setFiles] = useState<FSItem[]>([]);

    const loadFiles = async () => {
        const files = (await fs.readDir("./")) as FSItem[];
        setFiles(files || []);
    };

    useEffect(() => {
        loadFiles();
    }, []);

    const handleDelete = async () => {
        await Promise.all(files.map((file) => fs.delete(file.path)));
        await kv.flush();
        loadFiles();
    };

    if (isLoading) {
        return (
            <div className={UI_PAGE_BG}>
                <AppHeader title="Manage Storage" />
                <div className="max-w-3xl mx-auto px-4 py-12 text-center text-sm text-gray-500">
                    Loading...
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className={UI_PAGE_BG}>
                <AppHeader title="Manage Storage" />
                <div className="max-w-3xl mx-auto px-4 py-12">
                    <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                        Error: {error}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={UI_PAGE_BG}>
            <AppHeader title="Manage Storage" />
            <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
                <div className={`${UI_CARD} p-6 sm:p-8 space-y-6`}>
                    <div>
                        <h1 className="!text-xl !font-bold !text-gray-900 !tracking-normal">App Storage &amp; Files</h1>
                        <p className="text-sm text-gray-500 mt-1">
                            Authenticated as <span className="font-semibold text-gray-700">{auth.user?.username}</span>
                        </p>
                    </div>

                    <div className="space-y-2">
                        <h2 className="!text-sm !font-semibold !text-gray-700">Existing files ({files.length})</h2>
                        {files.length === 0 ? (
                            <p className="text-sm text-gray-400 italic">No files stored.</p>
                        ) : (
                            <div className="flex flex-col gap-2">
                                {files.map((file) => (
                                    <div key={file.id} className="px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-gray-200/80 text-sm text-gray-700">
                                        {file.name}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="pt-2 border-t border-gray-100">
                        <button
                            className={UI_BTN_DANGER}
                            onClick={() => handleDelete()}
                        >
                            Wipe App Data
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

const WipeApp = () => (
    <ProtectedRoute>
        <WipeContent />
    </ProtectedRoute>
);

export default WipeApp;
