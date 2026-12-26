import type { ReactNode } from "react";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { usePuterStore } from "~/lib/puter";

interface ProtectedRouteProps {
    children: ReactNode;
}

/**
 * Guards protected routes until Puter authentication initialization completes.
 * Prevents premature rendering and data fetching before auth is verified.
 */
export function ProtectedRoute({ children }: ProtectedRouteProps) {
    const { auth, authChecked, isLoading } = usePuterStore();
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        if (!authChecked || isLoading) return;
        if (!auth.isAuthenticated) {
            const requestedPath = `${location.pathname}${location.search}${location.hash}`;
            const nextParam = encodeURIComponent(requestedPath || "/");
            navigate(`/auth?next=${nextParam}`, { replace: true });
        }
    }, [authChecked, isLoading, auth.isAuthenticated, location.pathname, location.search, location.hash, navigate]);

    if (!authChecked || (isLoading && !auth.isAuthenticated)) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 gap-3">
                <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm font-medium text-gray-500">Verifying session...</p>
            </div>
        );
    }

    if (!auth.isAuthenticated) {
        return null;
    }

    return <>{children}</>;
}
