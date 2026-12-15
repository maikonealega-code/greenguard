# GreenGuard SQA & Standardization Reference

Software Quality Assurance (SQA), architecture standards, and engineering contracts for **GreenGuard** — Citizen Waste Reporting & MENRO Environmental Monitoring Platform for the **Municipality of Buug, Zamboanga Sibugay**.

---

## 1. Architecture & Code Organization

GreenGuard uses **Expo Router** (file-based routing), **React Native + TypeScript (strict mode)**, **Firebase (Auth + Firestore + Hosting)**, **Cloudinary** (photo storage), and a **standalone Web Admin Portal**.

### Directory Structure
- **Routes & Screens (`app/`):**
  - `app/_layout.tsx` — Root Stack, Poppins font loading (`@expo-google-fonts/poppins`), SplashScreen gate, and welcome redirect.
  - `app/welcome.tsx` — Onboarding / welcome hero screen.
  - `app/(tabs)/_layout.tsx` — 5-tab bar (`Home`, `My Reports`, elevated center `Report` FAB, `Advisories`, `Dashboard`) + foreground `syncOfflineReports()` trigger.
  - `app/(tabs)/index.tsx` — Home screen, live Firestore community pulse stats, collection reminder controls, tutorial trigger.
  - `app/(tabs)/report.tsx` — Waste report submission, 3-photo picker, GPS & reverse geocoding, 15 km Buug boundary validation, offline fallback, receipt modal, EmailJS/MailComposer dispatch.
  - `app/(tabs)/my-reports.tsx` — Citizen's reports (`userId` filtered) merged with `OFFLINE_QUEUE_KEY` outbox, soft-trash view, citizen resolution confirmation.
  - `app/(tabs)/announcements.tsx` — Active MENRO public advisories (`announcements` collection).
  - `app/(tabs)/dashboard.tsx` — Public community analytics (totals, waste-type breakdown, resolution rate, top reported locations).
- **Shared UI & Theme (`components/`, `constants/`, `src/`):**
  - `constants/colors.ts` — Canonical `COLORS` palette.
  - `constants/typography.ts` — Canonical `FONTS` (Poppins), `FONT_SIZE`, and `LINE_HEIGHT`.
  - `components/TutorialContent.tsx`, `components/TutorialModal.tsx`, `components/WasteScannerModal.tsx` — Onboarding, help modals, and 2-stage AI Waste Scanner (`Captured` -> `Result`).
  - `src/components/`, `src/constants/theme.ts`, `src/hooks/` — Expo starter/shared themed primitives and hooks.
- **Services & Persistence (`firebase.ts`, `utils/`):**
  - `firebase.ts` — Initializes Firebase app, Firestore (`db`), anonymous Auth (`auth`) with `AsyncStorage` persistence on native and default persistence on web, and `uidReady` promise with 5s retry loop.
  - `utils/offlineSync.ts` — Connectivity probe (`checkIsOnline`), Cloudinary upload (`uploadPhoto`), outbox queue (`enqueueOfflineReport`, `syncOfflineReports`), and tracking code generator (`generateReportCode`).
  - `utils/notifications.ts` — Weekly garbage truck schedule storage (`TruckSchedule`, `DEFAULT_SCHEDULE`), Bisaya alert formatting (`formatCollectionAlert`), and cross-platform test alerts (`sendInstantTestNotification`).
  - `utils/wasteScanner.ts` — Groq (`qwen/qwen3.8-27b`) multimodal waste classification (`scanWasteImage`), daily scan token quota (`getDailyScanQuota`, `DAILY_SCAN_LIMIT`), and hazardous/clinical safety precautions.
- **Admin Dashboard (`admin/`, `firebase.json`):**
  - `admin/index.html`, `admin/404.html` — MENRO Web Dashboard with Leaflet map, report status management, and advisory publishing (`greenguard-42a3b`).

### TypeScript & Linting Standards
- `tsconfig.json` enables `"strict": true`. Never bypass type errors with sloppy `any` casts unless interfacing with untyped external/RN modules with a clear comment.
- Run `npx tsc --noEmit` and `npm run lint` (`eslint .`) on changes.
- Avoid synchronous `setState` directly inside `useEffect` (enforced by `react-hooks/set-state-in-effect` in `eslint-config-expo`).
- Keep `console.log` diagnostic messages concise and informative; never log sensitive user tokens or raw credentials unnecessarily.

---

## 2. Domain & Feature Contracts

1. **Jurisdiction Enforcement (Buug, Zamboanga Sibugay):**
   - `BUUG_CENTER` (`7.7333, 123.0667`), 15 km GPS radius, and `OUTSIDE_TOWNS` list in `app/(tabs)/report.tsx` must stay intact so reports outside municipal territory are blocked with a clear user notice.
2. **Waste Categories & Report Schema (`reports` collection):**
   - Allowed `wasteType`: `'General' | 'Mixed' | 'Hazardous' | 'Clinical'`.
   - Status lifecycle: `'pending'` -> `'in-progress'` -> `'resolved'`, with soft deletion via `deleted: true` and citizen verification via `citizenConfirmed`.
   - Tracking codes follow `GG-#######` (7 digits).
3. **Photo & Bandwidth Resilience:**
   - Limit to 3 photos per report, compressed at capture (`quality: 0.6`).
   - Support both Web (`fetch` -> `Blob`) and Native (`expo-file-system/legacy` Base64) uploads to Cloudinary.
4. **Offline-First Citizen Reporting:**
   - Never block a citizen in a low-signal barangay from submitting: race `uidReady` (4s) and `checkIsOnline()` (3.5s), wrap `setDoc` in a 10s timeout, and fall back seamlessly to `AsyncStorage` (`offline_reports_queue`).
   - Use deterministic/pre-generated Firestore document IDs (`doc(collection(db, 'reports')).id`) so `syncOfflineReports()` is idempotent.
5. **Bisaya / English Accessibility:**
   - Preserve Bisaya truck schedule phrasing in `utils/notifications.ts` (`DAY_NAMES_BISAYA`, `sa kaadlawon` / `sa buntag` / `sa hapon` / `sa gabii`) and clear citizen feedback across all screens.

---

## 3. UI/UX Design System

Use the single source of truth in `constants/colors.ts` and `constants/typography.ts`:

- **Color Palette (`COLORS`):**
  - **Canvas & Surfaces:** Clean Off-White `bg` (`#F4F6F4`), `bgDark` (`#EBF0EC`), Crisp White `cardBg` (`#FFFFFF`), `surfaceMuted` (`#EAF1EB`), White `tabBg` (`#FFFFFF`)
  - **Brand Header & Primary:** Sage-Forest Green `forest` (`#2E5A40`), `forestDark` (`#234732`), `forestSoft` (`#E5F0E7`), `forestBorder` (`#CFE0D3`), `accent` (`#2E5A40`)
  - **Semantic:** `mint` (`#16A34A`), `cyan` (`#0284C7`), `danger` (`#DC2626`), `warning` (`#D97706`, reserved for Hazardous/Pending/warning badges)
  - **Text:** `text` (`#141C16`), `textSecondary` (`#5A695F`), `textMuted` (`#5E6E64`), `cream` (`#FFFFFF` on dark forest headers)
- **Typography (`FONTS`, `FONT_SIZE`):**
  - Font family: `Poppins` (`Poppins_400Regular` through `Poppins_800ExtraBold`).
  - Scale: minimum `11` (`xs`) for captions/badges, `13` (`sm`) for secondary text, `15` (`base`) for body/card titles.
- **Outdoor Field Usability:**
  - Minimum **48x48 dp** touch targets for interactive buttons, chips, and FABs.
  - High-contrast text (`COLORS.text` on `COLORS.cardBg` / `COLORS.bg`, and `#FFFFFF` on `COLORS.forest` headers) for outdoor sunlight readability.
  - Prefer bundled assets (`assets/images/`) and `@expo/vector-icons` (`Ionicons`) over external CDN UI icons in the mobile app.

---

## 4. Security & Configuration Hygiene

- **Secrets:** Do not introduce new hardcoded private API secrets or admin passwords in client bundles; keep Firebase client config (`firebase.ts`) and public client keys scoped appropriately.
- **Anonymous Auth Continuity:** Keep `getReactNativePersistence(AsyncStorage)` in `firebase.ts` for native platforms so users do not lose access to their `My Reports` history across app restarts.
- **Admin Input & Rendering Safety:** When editing `admin/index.html`, sanitize/escape user-submitted report strings (`location`, `message`, `wasteType`) before inserting into DOM HTML so citizen input cannot inject markup or scripts.

---

## 5. Verification Commands

Run after code changes:

1. **TypeScript Check:**
   ```powershell
   npx tsc --noEmit
   ```
2. **ESLint Check:**
   ```powershell
   npm run lint
   ```
3. **Admin Portal Script Validation:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\verify_admin.ps1
   ```
