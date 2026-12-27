# CareerNavigate – Complete Puter Authentication Technical Audit

**Audit Date:** 2026-12-27  
**Project Directory:** `CareerNavigate1-main`  
**Scope:** Read-only technical audit of Puter.js v2 authentication, session management, route protection, `/api/jobs` security boundaries, and reported runtime errors. No source files, configurations, or dependencies were modified.

### Evidence Classification Legend
Every finding in this report is labeled using one of the following classifications:
- **Verified from source code** – Directly observed in the repository source files.
- **Confirmed by official documentation** – Directly verified against `https://docs.puter.com/Auth/` and web browser specifications.
- **Confirmed by browser testing** – Observed in a live browser execution *(none executed in this audit)*.
- **Suspected issue** – Architectural or edge-case concern inferred from code inspection without live reproduction.
- **Unable to verify** – Requires live network HAR traces, Puter backend responses, or authenticated browser execution not available in this audit.

---

## 1. Executive Summary

CareerNavigate delegates user identity, OAuth/popup authentication, AI inference, file storage (`puter.fs`), and key-value persistence (`puter.kv`) to **Puter.js v2** (`https://js.puter.com/v2/`), managed client-side via a Zustand store (`usePuterStore` in `app/lib/puter.ts`) and enforced on UI routes via `<ProtectedRoute>` (`app/components/ProtectedRoute.tsx`).

### Key Takeaways
- **What is working well (`Verified from source code`):**
  - SSR-safe `window` guard and duplicate-initialization protection (`initActive` / `initCompleted`) in `app/lib/puter.ts`.
  - Clean separation between `setError()` (AI/FS/KV failures) and `setAuthError()` (auth failures), preventing unrelated AI/storage errors from wiping the user's session.
  - Consistent `<ProtectedRoute>` wrapping on all 6 authenticated routes (`/`, `/upload`, `/resume/:id`, `/compass`, `/builder`, `/wipe`), blocking premature rendering and data fetching until `authChecked` completes.
  - Open-redirect protection in `app/routes/auth.tsx` via `getSafeRedirectPath()`.
  - Explicit server-side protections (`isAllowedOrigin`, input validation, per-IP rate limiting) on `/api/jobs`.
- **Key gaps and limitations (`Verified from source code` / `Confirmed by official documentation`):**
  - `signIn()` in `app/lib/puter.ts` does not expose Puter's `{ request_auth: true }` option, so users cannot explicitly switch Puter accounts when a cached session exists.
  - Error extraction in `signIn()` only reads `err instanceof Error`, falling back to `"Sign in failed"` when Puter rejects with a plain object.
  - No cross-tab or window-focus session re-verification (`visibilitychange` / `focus`), creating potential stale UI state across multiple tabs or expired sessions (`Suspected issue`).
  - `/api/jobs` has **no** Puter user authentication because Puter.js v2 manages auth purely client-side against `puter.com` without issuing a server-verifiable token (`Verified from source code`).
  - Live browser flows and reported Puter/Chrome console errors (`auth_error=1`, `gui-cdn.puter.com` font CORS, `404`/`429`) could not be reproduced live in this read-only audit (`Unable to verify`).

---

## 2. Current Authentication Architecture

- **Authentication Provider:** Puter.com via Puter.js v2 (`Verified from source code`).
- **SDK Loading Method & Version:** Loaded via `<script src="https://js.puter.com/v2/"></script>` in `app/root.tsx` (`Verified from source code`).
- **Authentication State Management:** Zustand store `usePuterStore` in `app/lib/puter.ts` holding `isLoading`, `authChecked`, `error`, `puterReady`, and `auth: { user, isAuthenticated, signIn, signOut, refreshUser, checkAuthStatus, getUser }` (`Verified from source code`).
- **Initialization Sequence:** `Layout` in `app/root.tsx` calls `usePuterStore().init()` inside `useEffect`, returning its cleanup function. `init()` checks `typeof window !== "undefined"`, polls every `100ms` (up to `10s`) until `window.puter` is available, sets `puterReady: true`, and calls `checkAuthStatus()` (`Verified from source code`).
- **Login Implementation:** User clicks **Log In** on `/auth` (`app/routes/auth.tsx`), invoking `auth.signIn()` -> `puter.auth.signIn()` -> `checkAuthStatus()` (`Verified from source code`).
- **Logout Implementation:** User clicks **Log Out** in `LogoutButton` (`app/components/LogoutButton.tsx`, rendered on `/`), invoking `auth.signOut()` -> `puter.auth.signOut()`, verifying `!state.auth.isAuthenticated`, and calling `navigate("/auth", { replace: true })` (`Verified from source code`).
- **User Identity Retrieval:** `checkAuthStatus()` calls `puter.auth.isSignedIn()`, and if `true`, calls `puter.auth.getUser()` returning `{ uuid, username }` (`Verified from source code`).
- **Session Persistence:** Managed externally by Puter.com / Puter.js v2 (cookies/local session on Puter's origin/SDK). CareerNavigate does not store passwords or custom session tokens (`Verified from source code`).
- **Route Protection:** `<ProtectedRoute>` guards `/`, `/upload`, `/resume/:id`, `/compass`, `/builder`, and `/wipe`, redirecting unauthenticated users to `/auth?next=<encoded-path>` (`Verified from source code`).
- **Redirect Handling:** `app/routes/auth.tsx` parses `URLSearchParams(location.search).get("next")` and validates it with `getSafeRedirectPath()`, defaulting to `/` (`Verified from source code`).
- **Error Handling:** `setError(msg)` updates `error` and `isLoading: false` without clearing `auth`; `setAuthError(msg)` updates `error`, sets `authChecked: true`, and resets `auth.user = null` and `auth.isAuthenticated = false` (`Verified from source code`).

---

## 3. Authentication Flow Diagram

```mermaid
flowchart TD
    A[App Startup: app/root.tsx] --> B[Load https://js.puter.com/v2/]
    B --> C[useEffect calls usePuterStore.init]
    C --> D{window.puter ready within 10s?}
    D -- No --> E[setAuthError: Puter.js failed to load]
    D -- Yes --> F[checkAuthStatus: puter.auth.isSignedIn]
    F --> G{isSignedIn?}
    G -- Yes --> H[puter.auth.getUser -> Store user & authChecked=true]
    G -- No --> I[Set isAuthenticated=false, authChecked=true]
    H --> J[ProtectedRoute renders protected page]
    I --> K[ProtectedRoute redirects to /auth?next=...]
    K --> L[User clicks Log In -> puter.auth.signIn]
    L --> M{Puter popup succeeds?}
    M -- Yes --> F
    M -- No --> N[setAuthError -> Display error on /auth]
    J --> O[User clicks Log Out on / -> puter.auth.signOut]
    O --> P[Clear auth state & navigate to /auth]
```

---

## 4. Official Puter API Compliance Analysis

Compared against `https://docs.puter.com/Auth/`:

| API / Option | Official Documented Purpose (`Confirmed by official documentation`) | Actual Implementation (`Verified from source code`) | Compliance & Gaps | Failure Scenarios & Improvements |
|---|---|---|---|---|
| `puter.auth.isSignedIn()` | Checks if the user is signed in; returns boolean (`true`/`false`). | `await puter.auth.isSignedIn()` in `checkAuthStatus()`. | **Compliant** (awaiting a boolean is safe in JS). | If `window.puter` fails to load or throws, caught by `setAuthError`. |
| `puter.auth.signIn(options?)` | Opens auth popup; must be triggered by a user gesture. Supports `{ request_auth, attempt_temp_user_creation }`. | `await puter.auth.signIn()` in `app/lib/puter.ts`, triggered by button click in `auth.tsx`. Typed as `() => Promise<void>`. | **Partially compliant:** User-gesture rule is followed, but `options` (`request_auth`) is omitted from types and implementation. | Popup blockers, user closing popup, or plain-object rejections fall back to `"Sign in failed"`. **Improvement:** Support `options?: { request_auth?: boolean }` and extract `.message`/`.error` from non-`Error` rejections. |
| `puter.auth.getUser()` | Returns Promise resolving to signed-in user info (`username`, `uuid`, etc.). | `await puter.auth.getUser()` in `checkAuthStatus()` and `refreshUser()`. | **Compliant.** | Rejects if session is invalid/expired; handled via `setAuthError`. |
| `puter.auth.signOut()` | Signs the user out and cleans up app push subscriptions. | `await puter.auth.signOut()` in `signOut()`, called by `LogoutButton.tsx`. | **Compliant.** | If `signOut()` throws, `setError` preserves `auth` so `LogoutButton` displays an inline error instead of silently pretending logout succeeded. |
| `puter.auth.getProfile()` | Retrieves extended profile details. | Not used in CareerNavigate. | **N/A** (not required by current UI). | — |
| `request_auth` option | Forces account picker/re-authentication popup even if a cached token exists. | Not implemented. | **Missing feature** for account switching. | Users signed into one Puter account cannot switch accounts from `/auth` without signing out first. |

---

## 5. Login and Registration Analysis

- **CareerNavigate vs. Puter Responsibilities (`Verified from source code` & `Confirmed by official documentation`):**
  - CareerNavigate **does not** implement user registration, password forms, email verification, or credential storage.
  - Clicking **Log In** in `app/routes/auth.tsx` triggers `puter.auth.signIn()`, which opens Puter's hosted authentication popup (`puter.com`).
  - **New User Registration & Existing User Login:** Both are handled entirely inside Puter's popup UI. Puter manages account creation, existing-account login, CAPTCHA/anti-abuse verification, and session cookies.
  - **Popup Communication:** Puter's popup communicates completion back to the Puter.js v2 SDK in the parent window (typically via `postMessage`/SDK internals), resolving or rejecting `puter.auth.signIn()`.
  - **Account Switching:** Not implemented in CareerNavigate because `signIn()` does not pass `{ request_auth: true }`.
  - **Popup Blocked / Cancelled / Rejected:**
    - If blocked by the browser or closed/cancelled by the user, `puter.auth.signIn()` rejects, `signIn()` catches it and calls `setAuthError(...)`, and `auth.tsx` renders the error alert box (`Verified from source code`).
    - Exact error strings returned by Puter.js v2 on popup block/cancel/verification challenge require live browser testing (`Unable to verify`).

---

## 6. Session Management and Application State

- **Zustand Flags (`Verified from source code`):**
  - `puterReady`: becomes `true` when `window.puter` is detected.
  - `authChecked`: starts `false`; becomes `true` after `checkAuthStatus()` or `setAuthError()`.
  - `isLoading`: starts `true`; tracks pending `checkAuthStatus`, `signIn`, `signOut`, and `refreshUser`.
  - `auth.isAuthenticated`: `true` only after `isSignedIn()` and `getUser()` succeed.
- **Initialization & Cleanup (`Verified from source code`):**
  - `init()` guards against SSR (`typeof window === "undefined"`), prevents duplicate intervals via `initActive` and `initCompleted`, and returns a cleanup function that clears `intervalId` and `timeoutId`.
- **Race Conditions (`Verified from source code`):**
  - `ProtectedRoute` waits for `authChecked && !isLoading` before redirecting, preventing premature redirects to `/auth` while `init()` is still polling.
- **Session Restoration After Refresh (`Verified from source code`):**
  - On reload, `init()` re-runs `checkAuthStatus()`, restoring `auth.user` from Puter's persistent browser session.
- **Stale State / Multi-Tab / Session Expiry (`Suspected issue`):**
  - CareerNavigate never re-polls `isSignedIn()` on window `focus` or `visibilitychange`. If a user logs out in another tab or their Puter session expires mid-session, `auth.isAuthenticated` remains `true` in Zustand until a Puter API call fails or the page reloads.
- **Browser Back After Logout (`Verified from source code` / `Unable to verify` bfcache):**
  - `LogoutButton` navigates with `{ replace: true }`, and `ProtectedRoute` returns `null` + redirects if `auth.isAuthenticated` is `false`. However, browser back-forward cache (`bfcache`) behavior was not tested live (`Unable to verify`).

---

## 7. Protected Route and Security Analysis

### Route Protection Matrix (`Verified from source code`)
| Route | File | Guarded by `<ProtectedRoute>`? | Data Fetching Blocked Until Auth? |
|---|---|---|---|
| `/` | `app/routes/home.tsx` | Yes | Yes (`HomeContent` mounts inside `<ProtectedRoute>`) |
| `/upload` | `app/routes/upload.tsx` | Yes | Yes |
| `/resume/:id` | `app/routes/resume.tsx` | Yes | Yes |
| `/compass` | `app/routes/compass.tsx` | Yes | Yes |
| `/builder` | `app/routes/builder.tsx` | Yes | Yes |
| `/wipe` | `app/routes/wipe.tsx` | Yes | Yes |
| `/auth` | `app/routes/auth.tsx` | Public (login route) | N/A |

### Redirect Validation (`Verified from source code`)
- `getSafeRedirectPath()` in `app/routes/auth.tsx` enforces that `?next=` starts with a single `/`, rejects `//`, `\`, external origins, and `/auth` self-redirects, falling back to `/`.

### Client-Side Protection vs. Server-Side Authentication (`Verified from source code`)
- **Important Security Boundary:** `<ProtectedRoute>` is **strictly client-side UI protection**. Anyone can inspect client bundles or issue direct HTTP requests to server endpoints.
- **`/api/jobs` (`app/routes/api.jobs.ts`):**
  - Does **not** verify Puter authentication, because Puter.js v2 authenticates client-side against `puter.com` and does not send a server-verifiable session cookie or JWT to CareerNavigate's Node server (`Verified from source code`, explicitly noted in `api.jobs.ts` lines 11–13).
  - Instead, `/api/jobs` mitigates abuse using:
    1. `POST`-only `action` (`loader` returns `405`).
    2. `isAllowedOrigin()` host check (`403` on cross-origin `Origin` header).
    3. Strict JSON/title/mode validation (`400`).
    4. In-memory per-IP rate limiting (`15` requests per `60s`, returning `429` with `Retry-After`).
    5. Server-only `process.env.SERPAPI_API_KEY` (never exposed to the client).

---

## 8. Error and Failure Investigation

| Reported Error / Observation | Meaning & Origin | Related to Auth? | Confirmed Root Cause / Evidence | Additional Testing Needed |
|---|---|---|---|---|
| `Authentication failed. Please try again.` | Generic auth failure message. Not present verbatim in current `app/lib/puter.ts` (`"Sign in failed"` is used). | Yes | **Unable to verify** — likely originated from Puter UI/SDK or an earlier build. | Capture exact stack trace / `puter.auth.signIn()` rejection object in browser DevTools. |
| `auth_error=1` | Puter-hosted auth/signup redirect parameter indicating Puter rejected or failed an auth/signup step (commonly anti-abuse/VPN/CAPTCHA checks per Puter community issues). | Yes | **Unable to verify** — originates from Puter (`puter.com`), not CareerNavigate code. | Inspect network response & headers on `puter.com` during signup without VPN/ad-blockers. |
| `message=unauthorized` | Puter-hosted query/API error indicating missing, expired, or rejected authorization. | Yes | **Unable to verify** — originates from Puter (`puter.com`). | Capture failing request URL & response body in DevTools Network tab. |
| `action=signup` | Puter popup query parameter indicating the user entered Puter's registration flow. | Yes (Puter UI) | **Confirmed by official/community behavior** — controlled by Puter's popup, not CareerNavigate. | Test signup flow on residential IP with popups enabled. |
| `Cross-Origin-Opener-Policy policy would block the window.closed call.` | Browser security warning when Puter's popup serves a strict `Cross-Origin-Opener-Policy` header while Puter.js polls `window.closed`. | Yes (Popup SDK) | **Confirmed by browser/OAuth specifications** — originates from Chrome + Puter response headers; typically a harmless console warning if login completes. | Verify in live browser whether login still resolves after the warning. |
| Font CORS errors from `gui-cdn.puter.com` | Browser blocked cross-origin font fetch from Puter's CDN due to missing/mismatched `Access-Control-Allow-Origin` header. | Indirectly (Puter popup/UI asset) | **Verified external origin** — `gui-cdn.puter.com` is outside CareerNavigate's codebase. | Check Network tab for font request initiator (Puter popup vs. SDK). |
| HTTP `404` and `429` responses | `404` = Not Found; `429` = Too Many Requests. `/api/jobs` returns `429` after 15 req/min per IP (`Verified from source code`); external Puter/Coursera/SerpAPI endpoints can also return `404`/`429`. | Possibly | **Unable to verify** which exact URLs returned `404`/`429` without a HAR/network log. | Inspect failing request URLs in DevTools Network tab. |

---

## 9. Confirmed Puter Authentication Limitations

1. **External Identity Dependency (`Confirmed by official documentation`):** Users must have or create a Puter.com account; CareerNavigate cannot authenticate users independently.
2. **Service Availability & Anti-Abuse Filters (`Unable to verify` live / `Confirmed by Puter docs`):** Signups/logins can be blocked by Puter's IP, VPN, or CAPTCHA checks outside CareerNavigate's control.
3. **Browser Popup Restrictions (`Confirmed by official documentation`):** `puter.auth.signIn()` relies on a popup window and fails if blocked or triggered outside a user gesture.
4. **No Server-Verifiable Session Token (`Verified from source code`):** Puter.js v2 does not provide a backend-verifiable cookie/JWT to Node routes like `/api/jobs`.
5. **Localhost vs. Production (`Suspected issue`):** Cookie, CORS, and popup behaviors on `http://localhost:5173` may differ from HTTPS production domains.

---

## 10. Potential Risks

- **Stale Multi-Tab Session (`Suspected issue`):** Logging out in one tab leaves other open tabs showing authenticated UI until refresh or a failed Puter call.
- **Opaque Error Messages (`Verified from source code`):** Non-`Error` rejections from Puter.js collapse to `"Sign in failed"`, hiding actionable details (such as `popup_blocked`).
- **No Account Switching (`Verified from source code`):** Users cannot switch Puter accounts without first logging out.
- **10-Second Init Timeout Without Retry (`Verified from source code`):** If `js.puter.com/v2/` loads slowly (>10s), `init()` gives up permanently until page reload.

---

## 11. Authentication Test Matrix

*(Note: No live browser tests were executed in this read-only audit; all runtime rows are marked `NOT TESTED`.)*

| Test | Expected Behavior | Actual Result | Status |
|---|---|---|---|
| New account registration | Clicking Log In opens Puter popup (`action=signup`), creates Puter account, updates Zustand, redirects to `safeNext`. | Not executed in live browser | **NOT TESTED** |
| Existing account login | Clicking Log In opens Puter popup, signs in, stores `user`, redirects to `safeNext`. | Not executed in live browser | **NOT TESTED** |
| Add another account | Option to open Puter account picker via `signIn({ request_auth: true })`. | Feature not implemented in `app/lib/puter.ts` / `auth.tsx` (`Verified from source code`) | **NOT IMPLEMENTED** |
| Incorrect credentials | Puter popup displays error and prevents sign-in. | Not executed in live browser | **NOT TESTED** |
| Cancel popup | Closing popup rejects `signIn()`, displays error on `/auth`, remains unauthenticated. | Error handler present in `puter.ts`; live result not tested | **NOT TESTED** |
| Block popup | Browser blocks popup; `signIn()` catches rejection and shows error on `/auth`. | Error handler present in `puter.ts`; live result not tested | **NOT TESTED** |
| Successful authentication | `auth.isAuthenticated` becomes `true`, `authChecked` is `true`, user navigates to `safeNext`. | Verified logic in `puter.ts` & `auth.tsx`; live flow not tested | **NOT TESTED** |
| Refresh after login | `init()` calls `checkAuthStatus()` and restores `auth.user` without redirecting to `/auth`. | Verified logic in `puter.ts` & `ProtectedRoute.tsx`; live flow not tested | **NOT TESTED** |
| Direct protected route | Visiting `/upload`, `/compass`, `/builder`, `/resume/:id`, `/wipe` logged out redirects to `/auth?next=...`. | `<ProtectedRoute>` verified on all 6 routes; live redirect not tested | **NOT TESTED** |
| Logout | Clicking Log Out on `/` calls `puter.auth.signOut()`, clears Zustand auth, redirects to `/auth`. | Verified in `LogoutButton.tsx` & `puter.ts`; live click not tested | **NOT TESTED** |
| Browser Back after logout | Back navigation does not expose protected data or APIs. | `ProtectedRoute` blocks render on `auth.isAuthenticated === false`; `bfcache` not tested | **NOT TESTED** |
| Multiple tabs | Session changes in Tab A sync to Tab B. | No cross-tab/focus sync listener in `puter.ts` (`Verified from source code`) | **NOT TESTED** |
| Session expiry | Expired Puter session clears UI auth state cleanly. | Only detected on reload or `refreshUser()` failure; live expiry not tested | **NOT TESTED** |

---

## 12. Recommended Improvements

### A. Critical Issues (Fix Immediately)
1. **Improve `signIn()` Error Extraction**
   - *Problem:* `err instanceof Error ? err.message : "Sign in failed"` drops useful Puter error codes/messages (like `popup_blocked`).
   - *Why it matters:* Users see vague errors and cannot tell if popups were blocked.
   - *Suggested solution:* Inspect `err?.message || err?.error || err?.msg` before falling back to `"Sign in failed"`.
   - *Files affected:* `app/lib/puter.ts`.
   - *Risk / AI & Storage impact:* Very low risk; does not affect Puter AI or storage.

### B. Important Reliability Improvements
2. **Add Window Focus / Visibility Session Re-Check**
   - *Problem:* Multi-tab sign-out or session expiry leaves Zustand state stale.
   - *Why it matters:* Prevents failed AI/KV calls on a stale tab.
   - *Suggested solution:* Listen to `visibilitychange` / `focus` in `init()` (throttled) and re-run `puter.auth.isSignedIn()` when `authChecked` is true.
   - *Files affected:* `app/lib/puter.ts`.
   - *Risk / AI & Storage impact:* Low risk if throttled and careful not to flip `isLoading: true` on background checks; no negative impact on AI/storage.
3. **Add Retry Action When Puter.js Fails to Load**
   - *Problem:* 10-second timeout permanently marks Puter unavailable until manual reload.
   - *Suggested solution:* Provide a retry button on `/auth` that resets `initCompleted` and re-runs `init()`.
   - *Files affected:* `app/lib/puter.ts`, `app/routes/auth.tsx`.
   - *Risk / AI & Storage impact:* Low risk; no impact on AI/storage.

### C. Optional Improvements for Future Development
4. **Support Account Switching (`request_auth: true`)**
   - *Problem:* Users cannot switch Puter accounts directly from `/auth`.
   - *Suggested solution:* Extend `signIn(options?: { request_auth?: boolean })` in `app/lib/puter.ts` and add a secondary "Switch Puter Account" button on `/auth`.
   - *Files affected:* `app/lib/puter.ts`, `app/routes/auth.tsx`.
   - *Risk / AI & Storage impact:* Low risk; Puter KV keys are already scoped by `userId`, so switching accounts cleanly isolates user data.

---

## 13. Priority-Wise Action Plan

1. **Priority 1 (Immediate):** Capture live DevTools Network + Console logs for `auth_error=1`, `404`, `429`, and `gui-cdn.puter.com` to confirm whether they stem from Puter's hosted popup/CDN or specific requests.
2. **Priority 2 (Short-Term):** Improve `signIn()` error parsing in `app/lib/puter.ts` and add a manual retry option on `/auth` if `js.puter.com/v2/` times out.
3. **Priority 3 (Medium-Term):** Add throttled `focus`/`visibilitychange` session synchronization and optional `{ request_auth: true }` account switching.

---

## 14. Files and Components Involved

- `app/root.tsx` – Loads `https://js.puter.com/v2/` and initializes `usePuterStore().init()`.
- `app/lib/puter.ts` – Zustand store managing `auth`, `fs`, `ai`, `kv`, `init`, `setError`, and `setAuthError`.
- `app/routes/auth.tsx` – Login UI, `?next=` sanitization (`getSafeRedirectPath`), and post-login redirect.
- `app/components/ProtectedRoute.tsx` – Client-side auth gate and loading spinner.
- `app/components/LogoutButton.tsx` – Sign-out trigger and `/auth` redirect.
- `app/components/AppHeader.tsx` – Shared header (`showLogout = false` default).
- `app/routes.ts` – Route definitions.
- `app/routes/home.tsx`, `upload.tsx`, `resume.tsx`, `compass.tsx`, `builder.tsx`, `wipe.tsx` – Protected routes.
- `app/routes/api.jobs.ts` – Server-side SerpAPI route with origin check, validation, and rate limiting.
- `types/puter.d.ts`, `vite.config.ts`, `package.json`.

---

## 15. Final Assessment

- **Working (`Verified from source code`):** SSR-safe `init()`, `authChecked` loading gate, consistent `<ProtectedRoute>` coverage across all 6 protected routes, safe `?next=` redirect sanitization, separation of `setError` vs. `setAuthError`, and `/api/jobs` origin + rate-limit protections.
- **Incomplete / Needs Improvement (`Verified from source code`):** No `{ request_auth: true }` account-switching support, generic `"Sign in failed"` fallback on non-`Error` rejections, and no multi-tab/focus session sync.
- **Unverified (`Unable to verify`):** Live Puter popup registration/login, `auth_error=1`, `message=unauthorized`, `gui-cdn.puter.com` font CORS, `404`/`429` origins, and `bfcache` behavior require live authenticated browser testing with DevTools Network/Console capture.
