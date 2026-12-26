import { useState } from "react";
import { useNavigate } from "react-router";
import { usePuterStore } from "~/lib/puter";

interface LogoutButtonProps {
    className?: string;
}

/**
 * Consistent logout control that clears Puter auth state and redirects to /auth.
 */
export function LogoutButton({ className = "" }: LogoutButtonProps) {
    const { auth, clearError } = usePuterStore();
    const navigate = useNavigate();
    const [isSigningOut, setIsSigningOut] = useState(false);
    const [logoutError, setLogoutError] = useState<string | null>(null);

    if (!auth.isAuthenticated) return null;

    const handleLogout = async () => {
        setIsSigningOut(true);
        setLogoutError(null);
        clearError();

        await auth.signOut();

        const state = usePuterStore.getState();
        if (state.error || state.auth.isAuthenticated) {
            setLogoutError(state.error || "Failed to log out. Please try again.");
            setIsSigningOut(false);
            return;
        }

        setIsSigningOut(false);
        navigate("/auth", { replace: true });
    };

    return (
        <div className={`flex items-center gap-2 shrink-0 print:hidden ${className}`}>
            <button
                type="button"
                onClick={handleLogout}
                disabled={isSigningOut}
                className="px-4 py-2 text-sm sm:text-[15px] font-semibold text-gray-800 bg-white border border-gray-300 rounded-full hover:bg-red-50 hover:text-red-600 hover:border-red-300 transition-colors shadow-sm disabled:opacity-50 cursor-pointer whitespace-nowrap"
                title={logoutError || "Log out"}
            >
                {isSigningOut ? "Logging out..." : "Log Out"}
            </button>
            {logoutError && (
                <span className="text-xs text-red-600 font-medium" role="alert">
                    {logoutError}
                </span>
            )}
        </div>
    );
}
