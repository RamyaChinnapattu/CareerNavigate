import { usePuterStore } from "~/lib/puter";
import { type FormEvent, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { UI_PAGE_BG, UI_CARD, UI_BTN_PRIMARY, UI_INPUT, UI_LABEL } from "~/lib/ui";

export const meta = () => ([
    { title: 'CareerNavigate | Auth' },
    { name: 'description', content: 'Log into your account' },
])

/**
 * Validates and sanitizes the `next` query parameter so only safe internal paths are allowed.
 */
function getSafeRedirectPath(rawNext: string | null): string {
    if (!rawNext) return "/";
    const trimmed = rawNext.trim();

    // Must be a relative internal path starting with a single "/" (reject "//evil.com", "https://...", etc.)
    if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
        return "/";
    }

    try {
        const parsed = new URL(trimmed, "http://localhost");
        if (parsed.origin !== "http://localhost") return "/";
        if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("/auth")) {
            return "/";
        }
        return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
        return "/";
    }
}

const Auth = () => {
    const { isLoading, authChecked, auth, error, clearError } = usePuterStore();
    const location = useLocation();
    const navigate = useNavigate();

    const [mode, setMode] = useState<"login" | "register">("login");
    const [identifier, setIdentifier] = useState("");
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");

    const searchParams = new URLSearchParams(location.search);
    const safeNext = getSafeRedirectPath(searchParams.get("next"));

    useEffect(() => {
        if (authChecked && auth.isAuthenticated) {
            navigate(safeNext, { replace: true });
        }
    }, [authChecked, auth.isAuthenticated, navigate, safeNext]);

    const handleModeSwitch = (nextMode: "login" | "register") => {
        setMode(nextMode);
        clearError();
    };

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (mode === "login") {
            await auth.signIn({ mode: "login", identifier, password });
        } else {
            await auth.signIn({ mode: "register", username, email, password });
        }
    };

    return (
        <main className={`${UI_PAGE_BG} !pt-0 flex items-center justify-center px-4 py-12`}>
            <div className="w-full max-w-md">
                <section className={`${UI_CARD} p-8 sm:p-10 flex flex-col gap-6 shadow-md`}>
                    <div className="flex flex-col items-center gap-2 text-center">
                        <span className="text-2xl font-bold tracking-tight text-blue-600 mb-1">
                            CareerNavigate
                        </span>
                        <h1 className="!text-2xl sm:!text-3xl !font-bold !tracking-tight !text-gray-900">
                            {mode === "login" ? "Welcome" : "Create Account"}
                        </h1>
                        <h2 className="!text-sm sm:!text-base !font-normal !text-gray-500">
                            {mode === "login"
                                ? "Log in to continue your career journey"
                                : "Sign up to save your resumes and roadmaps"}
                        </h2>
                    </div>

                    {!auth.isAuthenticated && (
                        <div className="grid grid-cols-2 bg-gray-100 p-1 rounded-xl">
                            <button
                                type="button"
                                onClick={() => handleModeSwitch("login")}
                                className={`py-2 text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                                    mode === "login"
                                        ? "bg-white text-blue-600 shadow-sm"
                                        : "text-gray-500 hover:text-gray-700"
                                }`}
                            >
                                Sign In
                            </button>
                            <button
                                type="button"
                                onClick={() => handleModeSwitch("register")}
                                className={`py-2 text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                                    mode === "register"
                                        ? "bg-white text-blue-600 shadow-sm"
                                        : "text-gray-500 hover:text-gray-700"
                                }`}
                            >
                                Create Account
                            </button>
                        </div>
                    )}

                    {error && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm text-center" role="alert">
                            {error}
                        </div>
                    )}

                    {auth.isAuthenticated ? (
                        <button
                            type="button"
                            className={`${UI_BTN_PRIMARY} w-full !py-3 !text-base`}
                            onClick={() => auth.signOut()}
                            disabled={isLoading}
                        >
                            Log Out
                        </button>
                    ) : (
                        <form onSubmit={handleSubmit} className="flex flex-col gap-4 w-full">
                            {mode === "login" ? (
                                <div className="w-full">
                                    <label htmlFor="auth-identifier" className={UI_LABEL}>
                                        Username or Email
                                    </label>
                                    <input
                                        id="auth-identifier"
                                        type="text"
                                        required
                                        autoComplete="username"
                                        placeholder="Enter your username or email"
                                        className={UI_INPUT}
                                        value={identifier}
                                        onChange={(e) => setIdentifier(e.target.value)}
                                        disabled={isLoading}
                                    />
                                </div>
                            ) : (
                                <>
                                    <div className="w-full">
                                        <label htmlFor="auth-username" className={UI_LABEL}>
                                            Username
                                        </label>
                                        <input
                                            id="auth-username"
                                            type="text"
                                            required
                                            autoComplete="username"
                                            placeholder="e.g. alex_dev"
                                            className={UI_INPUT}
                                            value={username}
                                            onChange={(e) => setUsername(e.target.value)}
                                            disabled={isLoading}
                                        />
                                    </div>
                                    <div className="w-full">
                                        <label htmlFor="auth-email" className={UI_LABEL}>
                                            Email
                                        </label>
                                        <input
                                            id="auth-email"
                                            type="email"
                                            required
                                            autoComplete="email"
                                            placeholder="you@example.com"
                                            className={UI_INPUT}
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            disabled={isLoading}
                                        />
                                    </div>
                                </>
                            )}

                            <div className="w-full">
                                <label htmlFor="auth-password" className={UI_LABEL}>
                                    Password
                                </label>
                                <input
                                    id="auth-password"
                                    type="password"
                                    required
                                    minLength={6}
                                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                                    placeholder={mode === "login" ? "Enter your password" : "At least 6 characters"}
                                    className={UI_INPUT}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    disabled={isLoading}
                                />
                            </div>

                            <button
                                type="submit"
                                className={`${UI_BTN_PRIMARY} w-full !py-3 !text-base mt-2`}
                                disabled={isLoading}
                            >
                                {isLoading
                                    ? mode === "login"
                                        ? "Signing you in..."
                                        : "Creating account..."
                                    : mode === "login"
                                    ? "Sign In"
                                    : "Create Account"}
                            </button>
                        </form>
                    )}
                </section>
            </div>
        </main>
    )
}

export default Auth
