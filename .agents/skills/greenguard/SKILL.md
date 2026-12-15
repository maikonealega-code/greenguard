---
name: greenguard
description: >-
  Standardized SQA, bug-fixing, UI/UX, and architecture protocol for GreenGuard
  (Buug MENRO Waste Reporting & Environmental Monitoring App built with Expo,
  React Native, TypeScript, Firebase, and an HTML/Leaflet Admin Portal).
  Use this skill whenever fixing errors, implementing features, refactoring,
  or verifying changes across mobile screens, offline sync, notifications,
  or the MENRO admin dashboard.
---

# GreenGuard Engineering & SQA Protocol

This skill provides the mandatory workflow for diagnosing errors, implementing fixes, and verifying changes in **GreenGuard** — the Expo / React Native + TypeScript + Firebase civic waste-reporting platform for the Municipality of Buug, Zamboanga Sibugay (MENRO).

For full architectural, security, localization, and domain contracts, read [sqa-standardization.md](./references/sqa-standardization.md).

---

## 1. Pre-Flight Inspection (Run Before Editing Code)

Before modifying any code in GreenGuard, perform this 4-point check:

1. **Architecture & Platform Scope:**
   - Identify which surface(s) the change touches:
     - **Routes & Screens:** `app/_layout.tsx`, `app/welcome.tsx`, `app/(tabs)/_layout.tsx`, `app/(tabs)/index.tsx`, `app/(tabs)/report.tsx`, `app/(tabs)/my-reports.tsx`, `app/(tabs)/announcements.tsx`, `app/(tabs)/dashboard.tsx`
     - **Shared Components & Hooks:** `components/` (`TutorialContent.tsx`, `TutorialModal.tsx`, `WasteScannerModal.tsx`), `src/components/`, `src/hooks/`
     - **Core Utilities & Firebase:** `utils/offlineSync.ts`, `utils/notifications.ts`, `utils/wasteScanner.ts`, `firebase.ts`
     - **Design Tokens:** `constants/colors.ts` (`COLORS`), `constants/typography.ts` (`FONTS`, `FONT_SIZE`, `LINE_HEIGHT`), `src/constants/theme.ts`
     - **MENRO Admin Portal:** `admin/index.html`, `admin/404.html`, `firebase.json`
   - Respect `AGENTS.md`: check Expo SDK version compatibility (`package.json` uses Expo `^58.0.0`, React `19.3.0`, React Native `0.88.0`, TypeScript `~6.0.3`).

2. **Offline, Timeout & Cross-Platform Check:**
   - **Web + Native Parity:** Every screen and utility must work on Android, iOS, and Web (`Platform.OS === 'web'`). Guard browser-only APIs (`window`, `navigator`, `Notification`) and native-only APIs (`expo-file-system`, `Alert.alert` fallback).
   - **Offline Resilience:** Remote calls (Firestore `setDoc`, Cloudinary upload, `uidReady`, EmailJS) must never hang when rural connectivity drops. Use `checkIsOnline()`, bounded timeouts (`Promise.race` / `AbortController`), and `enqueueOfflineReport()` in `utils/offlineSync.ts`.

3. **Design Token & Copy Check:**
   - Use `COLORS`, `FONTS`, and `FONT_SIZE` from `constants/colors.ts` and `constants/typography.ts` instead of scattering raw hex colors or arbitrary font names.
   - Preserve Bisaya/Cebuano and English citizen-facing terminology where used (e.g., `DAY_NAMES_BISAYA` and `formatCollectionAlert` in `utils/notifications.ts`).

4. **Baseline Verification Status:**
   - Run the baseline checks before starting so you know what already passes or fails:
     ```powershell
     npx tsc --noEmit
     npm run lint
     ```

---

## 2. Core Pillars & Implementation Contracts

### A. Waste Reporting & AI Waste Scanner (`app/(tabs)/report.tsx`, `utils/wasteScanner.ts`)
- **Categories:** Preserve the 4 canonical `WasteType` values: `'General' | 'Mixed' | 'Hazardous' | 'Clinical'`.
- **AI Scanner & Token Quota:** Keep Camera + Gallery intact so offline reporting is never blocked; `WasteScannerModal.tsx` (`CameraView` live scanner box -> `Captured` with Crop + Check -> `Result` meaning sheet) calls `scanWasteImage()` using Groq Vision (`qwen/qwen3.8-27b`, or `EXPO_PUBLIC_AI_PROXY_URL`), enforces `DAILY_SCAN_LIMIT` (5/day in `AsyncStorage`), checks `checkIsOnline()` before calling, uses a 25s timeout, and surfaces safety precautions for `Hazardous`/`Clinical` waste while keeping the selected category manually editable.
- **Municipal Boundary Guard:** Keep `checkBuugBoundary()` (`BUUG_CENTER`, 15 km radius, `OUTSIDE_TOWNS`) enforced before submission so out-of-jurisdiction reports are rejected clearly.
- **Media Pipeline:** Cap photos at 3 per report (`quality: 0.6`). On native, read as Base64 via `expo-file-system/legacy`; on web, fetch as `Blob` before uploading to Cloudinary (`uploadPhoto`).
- **Offline Fallback:** If offline, `uidReady` times out, or `setDoc` times out/fails due to lost connectivity, call `saveReportOffline` / `enqueueOfflineReport` with the pre-generated `reportRef.id` and `generateReportCode()` (`GG-#######`) and still show the tracking receipt.

### B. Offline Outbox & Idempotent Sync (`utils/offlineSync.ts`)
- **Single-Flight Lock:** Keep the `syncingQueue` guard so foreground/mount triggers (`app/(tabs)/_layout.tsx` and `report.tsx`) never double-sync.
- **Idempotency:** Always write with `setDoc(doc(db, 'reports', docId), ...)` using the queued `item.id` so retries never create duplicate Firestore documents.
- **Safe Queue Removal:** Re-read `OFFLINE_QUEUE_KEY` right before removing a synced item so concurrently queued reports are never overwritten.
- **Photo Integrity:** If all photo uploads fail and `checkIsOnline()` is false, stop the sync loop rather than discarding the queued item.

### C. My Reports & Community Dashboard (`my-reports.tsx`, `dashboard.tsx`, `index.tsx`)
- **Soft Deletes:** Always exclude `data.deleted === true` from active counts, pulse stats, and dashboard breakdowns.
- **Timestamp Normalization:** Handle Firestore `Timestamp`, `{ seconds }`, ISO strings, and missing timestamps safely (e.g. `getTimestampMs()`).
- **Image Fallbacks:** Track failed remote image loads cleanly without crashing list rendering.

### D. Advisories & Collection Reminders (`announcements.tsx`, `utils/notifications.ts`)
- **Advisories Query:** Query `announcements` where `status == 'active'` ordered by `createdAt` descending, and always provide loading and error states.
- **Reminders:** Store schedule (`greenguard_truck_schedule`) and toggle (`greenguard_collection_reminder_enabled`) in `AsyncStorage`, supporting both Web `window.Notification` and native `Alert.alert`.

### E. MENRO Admin Portal (`admin/index.html`)
- **Single-File ESM Integrity:** Ensure `<script type="module">` blocks remain syntactically valid and keep status values aligned with the mobile app (`pending`, `in-progress`, `resolved`, `deleted`).

---

## 3. OSI Model Troubleshooting Guide

When diagnosing errors across Firebase, Cloudinary, EmailJS, GPS, or the Admin Portal, trace systematically:

- **Layer 7 (Application):** Firestore query/index/permission errors, Cloudinary HTTP `400`/`401`/`413`, EmailJS `4xx`/`5xx`, `Location.reverseGeocodeAsync` failures.
- **Layer 6 (Presentation):** Firestore `Timestamp` conversion errors, `JSON.parse` on corrupted `AsyncStorage` values, Web `Blob` vs Native `Base64` formatting in `FormData`, TypeScript strict-mode mismatches.
- **Layer 5 (Session):** `uidReady` anonymous auth timeout (`4s`/`5s`), `setDoc` 10s `withTimeout`, `checkIsOnline` 3.5s `AbortController` timeout, `syncingQueue` lock state.
- **Layer 4-1 (Transport / Physical):** Weak or absent cellular signal in Buug barangays. Confirm `checkIsOnline()` accurately detects offline state and routes to `AsyncStorage` outbox.

---

## 4. Post-Flight Quality Gate (Mandatory Verification)

After every bug fix, refactor, or feature change, run the applicable verification commands and report exact results:

1. **TypeScript Strict Check:**
   ```powershell
   npx tsc --noEmit
   ```
   *Must exit with code 0.*

2. **ESLint Check:**
   ```powershell
   npm run lint
   ```
   *Must introduce 0 new errors or warnings (and confirm all modified files pass cleanly).*

3. **Admin Portal Script Check** *(required whenever `admin/index.html` is modified)*:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\verify_admin.ps1
   ```
   *Must report `Script 1 VALID` and exit with code 0.*

4. **React Hooks & Expo Safety Check:**
   - Avoid synchronous `setState` directly inside `useEffect` bodies (`react-hooks/set-state-in-effect`).
   - Verify no `Platform.OS === 'web'` crashes or unguarded `window`/`document` accesses on native.
   - Verify offline submission path (`enqueueOfflineReport` -> `syncOfflineReports`) remains intact when touching reporting or auth.
