import { create } from "zustand";

export interface PuterSignInOptions {
    request_auth?: boolean;
    attempt_temp_user_creation?: boolean;
    mode?: "login" | "register";
    identifier?: string;
    username?: string;
    email?: string;
    password?: string;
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

let initCompleted = false;
let signInInFlight: Promise<void> | null = null;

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
        set({ isLoading: true, error: null });

        try {
            const res = await fetch("/api/auth/me", { credentials: "same-origin" });
            if (!res.ok) {
                throw new Error("Failed to check auth status");
            }
            const data = (await res.json()) as { user?: PuterUser | null };
            const user = data.user ?? null;

            if (user) {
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

        set({ isLoading: true, error: null });

        const run = async () => {
            try {
                const isRegister = options?.mode === "register";
                const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
                const payload = isRegister
                    ? {
                          username: options?.username ?? "",
                          email: options?.email ?? "",
                          password: options?.password ?? "",
                      }
                    : {
                          identifier: options?.identifier ?? options?.username ?? options?.email ?? "",
                          password: options?.password ?? "",
                      };

                const res = await fetch(endpoint, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "same-origin",
                    body: JSON.stringify(payload),
                });

                const data = (await res.json().catch(() => ({}))) as {
                    user?: PuterUser;
                    error?: string;
                };

                if (!res.ok || !data.user) {
                    throw new Error(data.error || (isRegister ? "Registration failed" : "Sign in failed"));
                }

                const user = data.user;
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
                    error: null,
                });
            } catch (err) {
                const msg = err instanceof Error ? err.message : "Sign in failed";
                setAuthError(msg);
            } finally {
                signInInFlight = null;
            }
        };

        signInInFlight = run();
        return signInInFlight;
    };

    const signOut = async (): Promise<void> => {
        set({ isLoading: true, error: null });

        try {
            const res = await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "same-origin",
            });
            if (!res.ok) {
                throw new Error("Sign out failed");
            }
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
        await checkAuthStatus();
    };

    const syncSessionSilently = async () => {
        if (!get().authChecked || get().isLoading) return;
        try {
            const res = await fetch("/api/auth/me", { credentials: "same-origin" });
            if (!res.ok) return;
            const data = (await res.json()) as { user?: PuterUser | null };
            const signedIn = Boolean(data.user);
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

        initCompleted = true;
        void checkAuthStatus();

        return () => {
            window.removeEventListener("focus", handleVisibilityOrFocus);
            document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
        };
    };

    const write = async (path: string, data: string | File | Blob) => {
        try {
            const fileObj =
                data instanceof File
                    ? data
                    : new File(
                          [data],
                          path.split("/").pop() || "file.txt",
                          { type: typeof data === "string" ? "text/plain" : data.type || "application/octet-stream" }
                      );
            const formData = new FormData();
            formData.append("file", fileObj);
            const res = await fetch("/api/files", {
                method: "POST",
                credentials: "same-origin",
                body: formData,
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to write file");
            }
            return fileObj;
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to write file");
            return undefined;
        }
    };

    const readDir = async (_path: string) => {
        try {
            const res = await fetch("/api/files?op=list", { credentials: "same-origin" });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to list files");
            }
            const data = (await res.json()) as { files?: FSItem[] };
            return data.files || [];
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to list files");
            return undefined;
        }
    };

    const readFile = async (path: string) => {
        try {
            const res = await fetch(`/api/files?path=${encodeURIComponent(path)}`, {
                credentials: "same-origin",
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to read file");
            }
            return await res.blob();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to read file");
            return undefined;
        }
    };

    const upload = async (files: File[] | Blob[]) => {
        try {
            if (!files || files.length === 0) return undefined;
            const formData = new FormData();
            const first = files[0];
            const fileObj =
                first instanceof File
                    ? first
                    : new File([first], "upload.bin", { type: first.type || "application/octet-stream" });
            formData.append("file", fileObj);

            const res = await fetch("/api/files", {
                method: "POST",
                credentials: "same-origin",
                body: formData,
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to upload file");
            }
            const data = (await res.json()) as { file?: FSItem };
            return data.file;
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to upload file");
            return undefined;
        }
    };

    const deleteFile = async (path: string) => {
        try {
            const res = await fetch(`/api/files?path=${encodeURIComponent(path)}`, {
                method: "DELETE",
                credentials: "same-origin",
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to delete file");
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to delete file");
        }
    };

    const chat = async (
        prompt: string | ChatMessage[],
        _imageURL?: string | PuterChatOptions,
        _testMode?: boolean,
        options?: PuterChatOptions
    ) => {
        try {
            const res = await fetch("/api/ai/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ prompt, options }),
            });

            const data = (await res.json().catch(() => ({}))) as AIResponse & {
                error?: string;
            };

            if (!res.ok) {
                throw new Error(data.error || `AI request failed (${res.status})`);
            }

            return data;
        } catch (err) {
            const msg = err instanceof Error ? err.message : "AI request failed";
            setError(msg);
            throw err;
        }
    };

    const feedback = async (_path: string, message: string) => {
        return chat(message);
    };

    const img2txt = async (_image: string | File | Blob, _testMode?: boolean) => {
        setError("Image OCR is not enabled; please upload a text-based PDF.");
        return undefined;
    };

    const getKV = async (key: string) => {
        try {
            const res = await fetch(`/api/kv?op=get&key=${encodeURIComponent(key)}`, {
                credentials: "same-origin",
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to read KV");
            }
            const data = (await res.json()) as { value?: string | null };
            return data.value ?? null;
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to read KV");
            return undefined;
        }
    };

    const setKV = async (key: string, value: string) => {
        try {
            const res = await fetch("/api/kv", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ op: "set", key, value }),
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to save KV");
            }
            return true;
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to save KV");
            return false;
        }
    };

    const deleteKV = async (key: string) => {
        try {
            const res = await fetch("/api/kv", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ op: "delete", key }),
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to delete KV");
            }
            return true;
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to delete KV");
            return false;
        }
    };

    const listKV = async (pattern: string, returnValues?: boolean) => {
        try {
            const params = new URLSearchParams({
                op: "list",
                pattern,
                returnValues: String(Boolean(returnValues)),
            });
            const res = await fetch(`/api/kv?${params.toString()}`, {
                credentials: "same-origin",
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to list KV");
            }
            const data = (await res.json()) as { items?: string[] | KVItem[] };
            return data.items || [];
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to list KV");
            return undefined;
        }
    };

    const flushKV = async () => {
        try {
            const res = await fetch("/api/kv", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ op: "flush" }),
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                throw new Error(err.error || "Failed to flush KV");
            }
            return true;
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to flush KV");
            return false;
        }
    };

    return {
        isLoading: true,
        authChecked: false,
        error: null,
        puterReady: true,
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
