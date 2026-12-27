import { create } from "zustand";

export interface PuterSignInOptions {
    request_auth?: boolean;
    attempt_temp_user_creation?: boolean;
}

declare global {
    interface Window {
        puter: {
            auth: {
                getUser: () => Promise<PuterUser>;
                isSignedIn: () => Promise<boolean> | boolean;
                signIn: (options?: PuterSignInOptions) => Promise<unknown>;
                signOut: () => Promise<void>;
            };
            fs: {
                write: (
                    path: string,
                    data: string | File | Blob
                ) => Promise<File | undefined>;
                read: (path: string) => Promise<Blob>;
                upload: (file: File[] | Blob[]) => Promise<FSItem>;
                delete: (path: string) => Promise<void>;
                readdir: (path: string) => Promise<FSItem[] | undefined>;
            };
            ai: {
                chat: (
                    prompt: string | ChatMessage[],
                    imageURL?: string | PuterChatOptions,
                    testMode?: boolean,
                    options?: PuterChatOptions
                ) => Promise<Object>;
                img2txt: (
                    image: string | File | Blob,
                    testMode?: boolean
                ) => Promise<string>;
            };
            kv: {
                get: (key: string) => Promise<string | null>;
                set: (key: string, value: string) => Promise<boolean>;
                delete: (key: string) => Promise<boolean>;
                list: (pattern: string, returnValues?: boolean) => Promise<string[]>;
                flush: () => Promise<boolean>;
            };
        };
    }
}

interface PuterStore {
    isLoading: boolean;
    authChecked: boolean;
    error: string | null;
    puterReady: boolean;
    auth: {
        user: PuterUser | null;
        isAuthenticated: boolean;
        signIn: (options?: PuterSignInOptions) => Promise<void>;
        signOut: () => Promise<void>;
        refreshUser: () => Promise<void>;
        checkAuthStatus: () => Promise<boolean>;
        getUser: () => PuterUser | null;
    };
    fs: {
        write: (
            path: string,
            data: string | File | Blob
        ) => Promise<File | undefined>;
        read: (path: string) => Promise<Blob | undefined>;
        upload: (file: File[] | Blob[]) => Promise<FSItem | undefined>;
        delete: (path: string) => Promise<void>;
        readDir: (path: string) => Promise<FSItem[] | undefined>;
    };
    ai: {
        chat: (
            prompt: string | ChatMessage[],
            imageURL?: string | PuterChatOptions,
            testMode?: boolean,
            options?: PuterChatOptions
        ) => Promise<AIResponse | undefined>;
        feedback: (
            path: string,
            message: string
        ) => Promise<AIResponse | undefined>;
        img2txt: (
            image: string | File | Blob,
            testMode?: boolean
        ) => Promise<string | undefined>;
    };
    kv: {
        get: (key: string) => Promise<string | null | undefined>;
        set: (key: string, value: string) => Promise<boolean | undefined>;
        delete: (key: string) => Promise<boolean | undefined>;
        list: (
            pattern: string,
            returnValues?: boolean
        ) => Promise<string[] | KVItem[] | undefined>;
        flush: () => Promise<boolean | undefined>;
    };

    init: () => (() => void) | void;
    clearError: () => void;
}

const getPuter = (): typeof window.puter | null =>
    typeof window !== "undefined" && window.puter ? window.puter : null;

function extractAuthErrorMessage(err: unknown, fallback: string): string {
    let raw = "";
    if (err instanceof Error) {
        raw = err.message;
    } else if (typeof err === "string") {
        raw = err;
    } else if (err && typeof err === "object") {
        const record = err as Record<string, unknown>;
        const candidate = record.message ?? record.error ?? record.msg ?? record.error_description;
        if (typeof candidate === "string") {
            raw = candidate;
        } else if (candidate && typeof candidate === "object" && "message" in candidate) {
            const nested = (candidate as Record<string, unknown>).message;
            if (typeof nested === "string") raw = nested;
        }
    }

    const trimmed = raw.trim();
    if (!trimmed) return fallback;

    const lower = trimmed.toLowerCase();
    if (lower.includes("popup_blocked") || lower.includes("popup blocked")) {
        return "Sign-in window was blocked by your browser. Please allow popups for this site and try again.";
    }
    if (lower.includes("cancel") || lower.includes("closed") || lower.includes("aborted")) {
        return "Sign-in was cancelled. Please click Sign In / Sign Up to try again.";
    }
    if (lower.includes("unauthorized")) {
        return "Sign-in could not be completed. Please allow cookies for this site, disable any VPN or ad-blocker if active, and try again.";
    }
    if (lower.includes("network") || lower.includes("fetch")) {
        return "Unable to connect right now. Please check your internet connection and try again.";
    }

    return fallback;
}

let initActive = false;
let initCompleted = false;
let signInInFlight: Promise<void> | null = null;

export const usePuterStore = create<PuterStore>((set, get) => {
    // General operational errors (AI, FS, KV) must not wipe the user's auth session.
    const setError = (msg: string) => {
        set({
            error: msg,
            isLoading: false,
        });
    };

    // Authentication-specific errors clear the auth state when session is invalid.
    const setAuthError = (msg: string) => {
        set({
            error: msg,
            isLoading: false,
            authChecked: true,
            auth: {
                user: null,
                isAuthenticated: false,
                signIn: get().auth.signIn,
                signOut: get().auth.signOut,
                refreshUser: get().auth.refreshUser,
                checkAuthStatus: get().auth.checkAuthStatus,
                getUser: get().auth.getUser,
            },
        });
    };

    const checkAuthStatus = async (): Promise<boolean> => {
        const puter = getPuter();
        if (!puter) {
            setAuthError("Puter.js not available");
            return false;
        }

        set({ isLoading: true, error: null });

        try {
            const isSignedIn = await puter.auth.isSignedIn();
            if (isSignedIn) {
                const user = await puter.auth.getUser();
                set({
                    auth: {
                        user,
                        isAuthenticated: true,
                        signIn: get().auth.signIn,
                        signOut: get().auth.signOut,
                        refreshUser: get().auth.refreshUser,
                        checkAuthStatus: get().auth.checkAuthStatus,
                        getUser: () => user,
                    },
                    isLoading: false,
                    authChecked: true,
                });
                return true;
            } else {
                set({
                    auth: {
                        user: null,
                        isAuthenticated: false,
                        signIn: get().auth.signIn,
                        signOut: get().auth.signOut,
                        refreshUser: get().auth.refreshUser,
                        checkAuthStatus: get().auth.checkAuthStatus,
                        getUser: () => null,
                    },
                    isLoading: false,
                    authChecked: true,
                });
                return false;
            }
        } catch (err) {
            const msg = extractAuthErrorMessage(err, "Failed to check auth status");
            setAuthError(msg);
            return false;
        }
    };

    const signIn = async (options?: PuterSignInOptions): Promise<void> => {
        if (signInInFlight) {
            return signInInFlight;
        }

        const puter = getPuter();
        if (!puter) {
            setAuthError("Puter.js not available");
            return;
        }

        set({ isLoading: true, error: null });

        const run = async () => {
            try {
                await puter.auth.signIn(options);
                await checkAuthStatus();
            } catch (err) {
                const msg = extractAuthErrorMessage(err, "Sign in failed");
                setAuthError(msg);
            } finally {
                signInInFlight = null;
            }
        };

        signInInFlight = run();
        return signInInFlight;
    };

    const signOut = async (): Promise<void> => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }

        set({ isLoading: true, error: null });

        try {
            await puter.auth.signOut();
            set({
                auth: {
                    user: null,
                    isAuthenticated: false,
                    signIn: get().auth.signIn,
                    signOut: get().auth.signOut,
                    refreshUser: get().auth.refreshUser,
                    checkAuthStatus: get().auth.checkAuthStatus,
                    getUser: () => null,
                },
                isLoading: false,
                authChecked: true,
            });
        } catch (err) {
            const msg = extractAuthErrorMessage(err, "Sign out failed");
            setError(msg);
        }
    };

    const refreshUser = async (): Promise<void> => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }

        set({ isLoading: true, error: null });

        try {
            const user = await puter.auth.getUser();
            set({
                auth: {
                    user,
                    isAuthenticated: true,
                    signIn: get().auth.signIn,
                    signOut: get().auth.signOut,
                    refreshUser: get().auth.refreshUser,
                    checkAuthStatus: get().auth.checkAuthStatus,
                    getUser: () => user,
                },
                isLoading: false,
                authChecked: true,
            });
        } catch (err) {
            const msg = extractAuthErrorMessage(err, "Failed to refresh user");
            setAuthError(msg);
        }
    };

    const syncSessionSilently = async () => {
        const puter = getPuter();
        if (!puter || !get().authChecked || get().isLoading) return;
        try {
            const signedIn = await puter.auth.isSignedIn();
            if (!signedIn && get().auth.isAuthenticated) {
                set({
                    auth: {
                        user: null,
                        isAuthenticated: false,
                        signIn: get().auth.signIn,
                        signOut: get().auth.signOut,
                        refreshUser: get().auth.refreshUser,
                        checkAuthStatus: get().auth.checkAuthStatus,
                        getUser: () => null,
                    },
                    authChecked: true,
                });
            }
        } catch {
            // Silent background check should not disrupt active UI
        }
    };

    const init = (): (() => void) => {
        if (typeof window === "undefined") {
            return () => {};
        }

        const handleVisibilityOrFocus = () => {
            if (typeof document !== "undefined" && document.visibilityState === "hidden") {
                return;
            }
            void syncSessionSilently();
        };

        window.addEventListener("focus", handleVisibilityOrFocus);
        document.addEventListener("visibilitychange", handleVisibilityOrFocus);

        if (initCompleted) {
            return () => {
                window.removeEventListener("focus", handleVisibilityOrFocus);
                document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
            };
        }

        const puter = getPuter();
        if (puter) {
            initCompleted = true;
            set({ puterReady: true });
            void checkAuthStatus();
            return () => {
                window.removeEventListener("focus", handleVisibilityOrFocus);
                document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
            };
        }

        if (initActive) {
            return () => {
                window.removeEventListener("focus", handleVisibilityOrFocus);
                document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
            };
        }

        initActive = true;
        let timeoutId: ReturnType<typeof setTimeout> | undefined;

        const intervalId = setInterval(() => {
            if (getPuter()) {
                clearInterval(intervalId);
                if (timeoutId !== undefined) clearTimeout(timeoutId);
                initActive = false;
                initCompleted = true;
                set({ puterReady: true });
                void checkAuthStatus();
            }
        }, 100);

        timeoutId = setTimeout(() => {
            clearInterval(intervalId);
            initActive = false;
            if (!getPuter()) {
                setAuthError("Puter.js failed to load within 10 seconds");
            }
        }, 10000);

        return () => {
            clearInterval(intervalId);
            if (timeoutId !== undefined) clearTimeout(timeoutId);
            initActive = false;
            window.removeEventListener("focus", handleVisibilityOrFocus);
            document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
        };
    };

    const write = async (path: string, data: string | File | Blob) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.fs.write(path, data);
    };

    const readDir = async (path: string) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.fs.readdir(path);
    };

    const readFile = async (path: string) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.fs.read(path);
    };

    const upload = async (files: File[] | Blob[]) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.fs.upload(files);
    };

    const deleteFile = async (path: string) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.fs.delete(path);
    };

    const chat = async (
        prompt: string | ChatMessage[],
        imageURL?: string | PuterChatOptions,
        testMode?: boolean,
        options?: PuterChatOptions
    ) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        // return puter.ai.chat(prompt, imageURL, testMode, options);
        return puter.ai.chat(prompt, imageURL, testMode, options) as Promise<
            AIResponse | undefined
        >;
    };
    const feedback = async (path: string, message: string) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }

        return puter.ai.chat(
            [
                {
                    role: "user",
                    content: [
                        {
                            type: "file",
                            puter_path: path,
                        },
                        {
                            type: "text",
                            text: message,
                        },
                    ],
                },
            ],
            { model: "gpt-4o" } // <--- CHANGED THIS LINE (was claude-3-7-sonnet)
        ) as Promise<AIResponse | undefined>;
    };
    const img2txt = async (image: string | File | Blob, testMode?: boolean) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.ai.img2txt(image, testMode);
    };

    const getKV = async (key: string) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.kv.get(key);
    };

    const setKV = async (key: string, value: string) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.kv.set(key, value);
    };

    const deleteKV = async (key: string) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        const kvAny = puter.kv as unknown as {
            del?: (k: string) => Promise<boolean>;
            delete?: (k: string) => Promise<boolean>;
        };
        if (typeof kvAny.del === "function") {
            return kvAny.del(key);
        }
        if (typeof kvAny.delete === "function") {
            return kvAny.delete(key);
        }
        return puter.kv.set(key, "");
    };

    const listKV = async (pattern: string, returnValues?: boolean) => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        if (returnValues === undefined) {
            returnValues = false;
        }
        return puter.kv.list(pattern, returnValues);
    };

    const flushKV = async () => {
        const puter = getPuter();
        if (!puter) {
            setError("Puter.js not available");
            return;
        }
        return puter.kv.flush();
    };

    return {
        isLoading: true,
        authChecked: false,
        error: null,
        puterReady: false,
        auth: {
            user: null,
            isAuthenticated: false,
            signIn,
            signOut,
            refreshUser,
            checkAuthStatus,
            getUser: () => get().auth.user,
        },
        fs: {
            write: (path: string, data: string | File | Blob) => write(path, data),
            read: (path: string) => readFile(path),
            readDir: (path: string) => readDir(path),
            upload: (files: File[] | Blob[]) => upload(files),
            delete: (path: string) => deleteFile(path),
        },
        ai: {
            chat: (
                prompt: string | ChatMessage[],
                imageURL?: string | PuterChatOptions,
                testMode?: boolean,
                options?: PuterChatOptions
            ) => chat(prompt, imageURL, testMode, options),
            feedback: (path: string, message: string) => feedback(path, message),
            img2txt: (image: string | File | Blob, testMode?: boolean) =>
                img2txt(image, testMode),
        },
        kv: {
            get: (key: string) => getKV(key),
            set: (key: string, value: string) => setKV(key, value),
            delete: (key: string) => deleteKV(key),
            list: (pattern: string, returnValues?: boolean) =>
                listKV(pattern, returnValues),
            flush: () => flushKV(),
        },
        init,
        clearError: () => set({ error: null }),
    };
});
