import type { ReactNode } from "react";
import { Link } from "react-router";
import { LogoutButton } from "~/components/LogoutButton";

interface AppHeaderProps {
  title?: string;
  backTo?: string;
  backLabel?: string;
  centerContent?: ReactNode;
  rightActions?: ReactNode;
  showLogout?: boolean;
}

/**
 * Consistent CareerNavigate navigation header shared across authenticated feature pages.
 */
export function AppHeader({
  title,
  backTo = "/",
  backLabel = "Home",
  centerContent,
  rightActions,
  showLogout = false,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-gray-200/80 px-4 sm:px-5 py-3 shrink-0 print:hidden">
      <div className="w-full flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
          <Link to="/" className="text-lg sm:text-xl font-black tracking-tight text-gray-900">
            Career<span className="text-blue-600">Navigate</span>
          </Link>
          <span className="hidden sm:inline-block h-5 w-px bg-gray-200" aria-hidden="true" />
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 text-[15px] sm:text-base font-medium text-gray-600 hover:text-blue-600 transition-colors"
          >
            <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            <span>{backLabel}</span>
          </Link>
          {title && (
            <span className="hidden md:inline-flex items-center px-3 py-1 rounded-full text-[13px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
              {title}
            </span>
          )}
        </div>

        {centerContent && <div className="flex items-center">{centerContent}</div>}

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap shrink-0">
          {rightActions}
          {showLogout && <LogoutButton />}
        </div>
      </div>
    </header>
  );
}
