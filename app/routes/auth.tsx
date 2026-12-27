import { usePuterStore } from "~/lib/puter";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { UI_PAGE_BG, UI_CARD, UI_BTN_PRIMARY } from "~/lib/ui";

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
    const { isLoading, authChecked, auth, error } = usePuterStore();
    const location = useLocation();
    const navigate = useNavigate();

    const searchParams = new URLSearchParams(location.search);
    const safeNext = getSafeRedirectPath(searchParams.get("next"));

    useEffect(() => {
        if (authChecked && auth.isAuthenticated) {
            navigate(safeNext, { replace: true });
        }
    }, [authChecked, auth.isAuthenticated, navigate, safeNext]);

    return (
        <main className={`${UI_PAGE_BG} !pt-0 flex items-center justify-center px-4 py-12`}>
            <div className="w-full max-w-md">
                <section className={`${UI_CARD} p-8 sm:p-10 flex flex-col gap-6 shadow-md`}>
                    <div className="flex flex-col items-center gap-2 text-center">
                        <span className="text-2xl font-bold tracking-tight text-blue-600 mb-1">
                            CareerNavigate
                        </span>
                        <h1 className="!text-2xl sm:!text-3xl !font-bold !tracking-tight !text-gray-900">
                            Welcome
                        </h1>
                        <h2 className="!text-sm sm:!text-base !font-normal !text-gray-500">
                            Log in to continue your career journey
                        </h2>
                    </div>
                    {error && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm text-center" role="alert">
                            {error}
                        </div>
                    )}
                    <div>
                        {isLoading ? (
                            <button className={`${UI_BTN_PRIMARY} w-full !py-3 !text-base animate-pulse`} disabled>
                                Signing you in...
                            </button>
                        ) : (
                            <>
                                {auth.isAuthenticated ? (
                                    <button className={`${UI_BTN_PRIMARY} w-full !py-3 !text-base`} onClick={auth.signOut}>
                                        Log Out
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        className={`${UI_BTN_PRIMARY} w-full !py-3 !text-base`}
                                        onClick={() => auth.signIn()}
                                    >
                                        Sign In / Sign Up
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                </section>
            </div>
        </main>
    )
}

export default Auth
