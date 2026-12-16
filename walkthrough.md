# Security Summary

**Reviewed Files**: 14 (`server.ts`, `vite.config.ts`, `firestore.rules`, `src/firebase.ts`, `src/App.tsx`, `src/components/*`)
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Audio Proxy Redirect & Host Bypass | `server.ts` | 1829 | Upstream redirects from an allowed audio domain could follow to arbitrary internal or unapproved hosts without verifying final destination URL, MIME type, or file size. | High | Fixed | Rejected URL credentials and custom ports, enforced post-redirect hostname matching `audio-ssl.itunes.apple.com`, verified `audio/*` or `application/octet-stream` content types, capped response size at 12 MB, and added `Content-Security-Policy: default-src 'none'` + `nosniff`. |
| Unbounded API & AI Abuse | `server.ts` | 110 | API and Gemini endpoints lacked per-IP rate limiting, request payload caps, and same-origin verification on mutating POST requests. | Medium | Fixed | Added sliding-window per-IP rate limiting (`25/min` for `/api/ai/*`, `140/min` for standard endpoints), capped JSON bodies at `512kb`, and enforced same-origin verification on non-GET requests when `Origin` is sent. |
| Server Fingerprinting & Internal Error Leakage | `server.ts` | 91 | Express `X-Powered-By`, `/api/health` timestamp/runtime metadata, upstream `User-Agent`, production source maps, and raw AI configuration/exception details could aid server identification. | Medium | Fixed | Disabled `x-powered-by`, added hardening security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-DNS-Prefetch-Control`, `X-Permitted-Cross-Domain-Policies`, `COOP`, production `HSTS`), stripped `build.sourcemap`, and sanitized health/error responses. |
| Query Parameter & Video ID Injection | `server.ts` | 30 | Raw query parameters and YouTube `videoId` values were interpolated into upstream fetch requests and URLs without length bounds or character validation. | Medium | Fixed | Added `sanitizeQueryParam`, `sanitizeCountryCode`, `isValidYtVideoId` validation, and `AbortSignal.timeout` deadlines across all outbound upstream fetches. |
| Email PII Exposure in Logs | `src/firebase.ts` | 52 | `handleFirestoreError` serialized full user email addresses from `currentUser` and `providerData` into console and error strings. | Low | Fixed | Added `maskEmail` redaction before constructing `FirestoreErrorInfo` so full addresses never appear in client logs or thrown error strings. |
| Prompt Delimitation & Unbounded Cache Growth | `server.ts` | 57 | Prompt inputs in AI endpoints lacked explicit text-only delimitation, and server caches lacked capacity eviction or TTL bounds. | Low | Fixed | Bounded and sanitized prompt inputs inside explicit data delimiters and introduced bounded LRU/TTL caches (`createBoundedCache`) across suggestions, search, artist discographies, resolves, lyrics, and personalized feeds. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | `GEMINI_API_KEY` is read strictly on the server via `process.env` and never bundled into Vite client code or returned in error payloads. |
| Database Access Control & Validation | `firestore.rules` | Default-deny root rule with `isVerifiedUser()` auth checks, strict owner/collaborator role verification, field allowlists (`hasOnly`), type/size limits, server timestamps, and immutable field guards. |
| Client Rendering & XSS Defense | `src/App.tsx`, `src/components/*` | Zero `dangerouslySetInnerHTML` or raw HTML/SVG injection; all track metadata, lyrics, and search results are rendered through escaped React JSX bindings. |
| Bundle & Chunking Security | `vite.config.ts` | Source maps are disabled (`sourcemap: false`) in production builds, with separate vendor chunks (`react-vendor`, `firebase-vendor`, `ui-vendor`) for isolated long-lived browser caching. |

## PoC Verification

### 1. Redirect & Host Bypass on Audio Proxy (`/api/dsp/proxy`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Server-Side Request Forgery & Unexpected Content-Type Serving |
| Impact | High |
| Affected File | `server.ts:1829-1872` |
| Test Scenario | `GET /api/dsp/proxy?url=https://user:pass@169.254.169.254:80/latest/meta-data/` or redirect to a non-Apple host returning `text/html` |

#### How It Was Fixed
Pre-fetch validation rejects any non-HTTPS URL, non-allowlisted host, embedded credentials (`username`/`password`), or explicit port. After fetching with a 10-second timeout, `upstream.url` is re-parsed to verify no redirect exited `audio-ssl.itunes.apple.com`, `Content-Type` must match `audio/*` or `application/octet-stream`, payload size is bounded to 12 MB, and `Content-Security-Policy: default-src 'none'` prevents active content execution.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `/api/dsp/proxy` at `server.ts:1829` with `rawUrl` sanitized to 600 chars | Parsed via `new URL(rawUrl)` |
| 2 | `server.ts:1833-1841` inspects `protocol`, `hostname`, `username`, `password`, and `port` | Metadata IP / credentials / custom port rejected with HTTP 400 |
| 3 | If an allowlisted URL redirects elsewhere, `server.ts:1846-1851` re-checks `new URL(upstream.url).hostname` | Off-host redirect rejected with HTTP 403 |
| 4 | `server.ts:1852-1868` checks `content-length`, `content-type`, byte length <= 12 MB, and sets `CSP: default-src 'none'` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither internal/metadata URLs, port smuggling, nor post-redirect host or MIME swaps can escape the audio proxy allowlist.

---

### 2. Cross-Origin POST & Burst Abuse on AI Endpoints (`/api/ai/search`, `/api/ai/compose`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Rate Limiting & Cross-Origin Request Validation |
| Impact | Medium |
| Affected File | `server.ts:110-155`, `server.ts:1994-2161` |
| Test Scenario | Burst of 30 `POST /api/ai/compose` requests from a third-party `Origin: https://attacker.example` with a missing API key |

#### How It Was Fixed
The `/api` middleware enforces sliding-window per-IP quotas (`25/min` on `/api/ai/*`), checks `Origin` against the request `Host`/`X-Forwarded-Host` on non-GET requests, limits JSON payloads to `512kb`, and ensures missing key or runtime exceptions return generic Indonesian messages without revealing environment variable names or stack internals.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/ai/compose` enters middleware at `server.ts:111` | Client IP bucket evaluated |
| 2 | Request #26 within 60 seconds hits `existing.count >= 25` at `server.ts:128` | Rejected immediately with HTTP 429 and `Retry-After` |
| 3 | Earlier request with foreign `Origin` fails `originHost !== expectedHost` at `server.ts:145` | Rejected with HTTP 403 before reaching Gemini handler |
| 4 | Unconfigured API key or error hits `server.ts:2090-2094` or `2157-2160` | Generic non-identifying status returned (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Automated cross-origin spamming and internal configuration discovery via `/api/ai/*` are blocked before invoking upstream AI APIs.

---

### 3. PII Email Redaction in Client Error Telemetry

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Account PII Disclosure in Error Logs |
| Impact | Low |
| Affected File | `src/firebase.ts:52-85` |
| Test Scenario | Signed-in user `achmad.user@example.com` triggers a Firestore permission error handled by `handleFirestoreError` |

#### How It Was Fixed
`maskEmail` transforms `achmad.user@example.com` into `ac***@example.com` for both `authInfo.email` and `providerInfo[].email` before serializing `FirestoreErrorInfo`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Denied Firestore operation calls `handleFirestoreError` at `src/firebase.ts:61` | Enters error serializer |
| 2 | `maskEmail` executes on `auth.currentUser?.email` and `provider.email` at `src/firebase.ts:70,77` | Local-part characters redacted to first 2 chars + `***` |
| 3 | `console.error` and thrown `Error` contain only masked email | **Handled Safely** |

#### Conclusion
**Fix Verified** - User email addresses are masked prior to logging or exception propagation.
